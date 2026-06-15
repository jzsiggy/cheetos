import { z } from 'zod';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { APIError } from 'openai';
import { router, publicProcedure, TRPCError } from '../init';
import {
  chats,
  messages,
  messageCitations,
  messageFiles,
  files,
} from '../../db/schema';
import {
  openai,
  OPENROUTER_MODEL,
  SYSTEM_PROMPT,
  CITATION_INSTRUCTIONS,
} from '../../lib/openai';
import {
  retrieveContext,
  buildContextBlocks,
  parseCitedMarkers,
  snippetOf,
} from '../../lib/retrieval';

export interface Citation {
  marker: number;
  fileId: string;
  fileName: string;
  sectionPath: string | null;
  page: number | null;
  snippet: string;
  fileDeleted: boolean;
}

export const messageRouter = router({
  listByChat: publicProcedure
    .input(z.object({ chatId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [chat] = await ctx.db
        .select({ id: chats.id })
        .from(chats)
        .where(eq(chats.id, input.chatId));

      if (!chat) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Chat not found',
        });
      }

      const chatMessages = await ctx.db
        .select()
        .from(messages)
        .where(eq(messages.chatId, input.chatId))
        .orderBy(messages.createdAt);

      // Attach each assistant message's citations. The join to `files`
      // intentionally does NOT filter out soft-deleted files: a citation on a
      // past answer must keep resolving (to file name, section, snippet) even
      // after the document is deleted — it's flagged `fileDeleted` so the UI can
      // mark it "(deleted)". Display fields are snapshotted on `messageCitations`
      // so resolution survives even if the underlying chunk is later removed.
      const messageIds = chatMessages.map((m) => m.id);
      const citationRows = messageIds.length
        ? await ctx.db
            .select({
              messageId: messageCitations.messageId,
              marker: messageCitations.marker,
              fileId: messageCitations.fileId,
              fileName: files.name,
              fileDeleted: files.deletedAt,
              sectionPath: messageCitations.sectionPath,
              page: messageCitations.page,
              snippet: messageCitations.snippet,
            })
            .from(messageCitations)
            .innerJoin(files, eq(files.id, messageCitations.fileId))
            .where(inArray(messageCitations.messageId, messageIds))
        : [];

      const byMessage = new Map<string, Citation[]>();
      for (const r of citationRows) {
        const list = byMessage.get(r.messageId) ?? [];
        list.push({
          marker: r.marker,
          fileId: r.fileId,
          fileName: r.fileName,
          sectionPath: r.sectionPath,
          page: r.page,
          snippet: r.snippet,
          fileDeleted: r.fileDeleted !== null,
        });
        byMessage.set(r.messageId, list);
      }

      return chatMessages.map((m) => ({
        ...m,
        citations: (byMessage.get(m.id) ?? []).sort((a, b) => a.marker - b.marker),
      }));
    }),

  create: publicProcedure
    .input(
      z.object({
        chatId: z.string().uuid(),
        content: z.string().min(1),
        // Documents the message forcefully references.
        fileIds: z.array(z.string().uuid()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [chat] = await ctx.db
        .select({ id: chats.id })
        .from(chats)
        .where(eq(chats.id, input.chatId));

      if (!chat) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Chat not found',
        });
      }

      // Validate the forced-reference set: only ready, non-deleted documents in
      // this chat count.
      const requestedFileIds = [...new Set(input.fileIds ?? [])];
      const forcedFileIds = requestedFileIds.length
        ? (
            await ctx.db
              .select({ id: files.id })
              .from(files)
              .where(
                and(
                  inArray(files.id, requestedFileIds),
                  eq(files.chatId, input.chatId),
                  eq(files.status, 'ready'),
                  isNull(files.deletedAt),
                ),
              )
          ).map((f) => f.id)
        : [];

      const [userMessage] = await ctx.db
        .insert(messages)
        .values({
          chatId: input.chatId,
          content: input.content,
          role: 'user',
        })
        .returning();

      if (!userMessage) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to save user message',
        });
      }

      // Record the forced-reference set against the user message.
      if (forcedFileIds.length > 0) {
        await ctx.db
          .insert(messageFiles)
          .values(
            forcedFileIds.map((fileId) => ({
              messageId: userMessage.id,
              fileId,
            })),
          );
      }

      const chatMessages = await ctx.db
        .select()
        .from(messages)
        .where(eq(messages.chatId, input.chatId))
        .orderBy(messages.createdAt);

      // Retrieval over the chat's ready documents, with forced docs guaranteed.
      const retrieved = await retrieveContext(ctx.db, ctx.embedder, {
        chatId: input.chatId,
        queryText: input.content,
        forcedFileIds,
      });

      const history = chatMessages.slice(0, -1);
      const systemPrompt =
        retrieved.length > 0
          ? `${SYSTEM_PROMPT}\n\n${CITATION_INSTRUCTIONS}`
          : SYSTEM_PROMPT;

      const promptMessages = [
        { role: 'system' as const, content: systemPrompt },
        ...history.map((msg) => ({ role: msg.role, content: msg.content })),
        ...(retrieved.length > 0
          ? [
              {
                role: 'system' as const,
                content: `Context from this chat's documents:\n\n${buildContextBlocks(retrieved)}`,
              },
            ]
          : []),
        { role: 'user' as const, content: input.content },
      ];

      let assistantContent: string;
      try {
        const response = await openai.chat.completions.create({
          model: OPENROUTER_MODEL,
          messages: promptMessages,
        });

        const content = response.choices[0]?.message?.content;
        if (!content) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Empty response from model',
          });
        }
        assistantContent = content;
      } catch (error) {
        console.log('error', error);
        if (error instanceof TRPCError) throw error;

        if (error instanceof APIError && error.status === 429) {
          throw new TRPCError({
            code: 'TOO_MANY_REQUESTS',
            message: 'AI rate limit reached, please try again shortly',
            cause: error,
          });
        }

        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to get AI response',
          cause: error,
        });
      }

      const [assistantMessage] = await ctx.db
        .insert(messages)
        .values({
          chatId: input.chatId,
          content: assistantContent,
          role: 'assistant',
        })
        .returning();

      if (!assistantMessage) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to save AI response',
        });
      }

      // Persist exactly the markers the model cited that map to retrieved
      // chunks, snapshotting display fields.
      const citedMarkers = parseCitedMarkers(assistantContent, retrieved.length);
      const citations: Citation[] = citedMarkers.map((marker) => {
        const chunk = retrieved[marker - 1];
        return {
          marker,
          fileId: chunk.fileId,
          fileName: chunk.fileName,
          sectionPath: chunk.sectionPath,
          page: chunk.page,
          snippet: snippetOf(chunk.content),
          fileDeleted: false,
        };
      });

      if (citations.length > 0) {
        await ctx.db.insert(messageCitations).values(
          citations.map((c) => ({
            messageId: assistantMessage.id,
            fileId: c.fileId,
            chunkId: retrieved[c.marker - 1].chunkId,
            marker: c.marker,
            snippet: c.snippet,
            sectionPath: c.sectionPath,
            page: c.page,
          })),
        );
      }

      return { userMessage, assistantMessage, citations };
    }),
});

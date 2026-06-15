import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { APIError } from 'openai';
import { router, publicProcedure, TRPCError } from '../init';
import { chats, messages } from '../../db/schema';
import { openai, OPENROUTER_MODEL, SYSTEM_PROMPT } from '../../lib/openai';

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

      return ctx.db
        .select()
        .from(messages)
        .where(eq(messages.chatId, input.chatId))
        .orderBy(messages.createdAt);
    }),

  create: publicProcedure
    .input(
      z.object({
        chatId: z.string().uuid(),
        content: z.string().min(1),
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

      const chatMessages = await ctx.db
        .select()
        .from(messages)
        .where(eq(messages.chatId, input.chatId))
        .orderBy(messages.createdAt);

      let assistantContent: string;
      try {
        const response = await openai.chat.completions.create({
          model: OPENROUTER_MODEL,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            ...chatMessages.map((msg) => ({
              role: msg.role,
              content: msg.content,
            })),
          ],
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

      return { userMessage, assistantMessage };
    }),
});

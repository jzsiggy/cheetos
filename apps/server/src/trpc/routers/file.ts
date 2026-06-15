import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { router, publicProcedure, TRPCError, type Context } from "../init";
import { chats, files } from "../../db/schema";

// Upload constraints. Kept here as the authoritative server-side guard; the
// client mirrors the extension list only to pre-filter the file picker.
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EXTENSIONS = ["pdf", "docx", "txt", "md"] as const;

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

function assertSupported(name: string) {
  const ext = extensionOf(name);
  if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Unsupported file type ".${ext}". Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
    });
  }
}

async function assertChatExists(ctx: Context, chatId: string) {
  const [chat] = await ctx.db
    .select({ id: chats.id })
    .from(chats)
    .where(eq(chats.id, chatId));
  if (!chat) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found" });
  }
}

export const fileRouter = router({
  // Step 1 of upload: validate, reserve a row in `uploading`, and hand back a
  // presigned PUT URL the browser uploads to directly.
  createUploadUrl: publicProcedure
    .input(
      z.object({
        chatId: z.string().uuid(),
        name: z.string().min(1).max(255),
        mimeType: z.string().max(255).optional(),
        size: z.number().int().positive().max(MAX_UPLOAD_BYTES),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertChatExists(ctx, input.chatId);
      assertSupported(input.name);

      const key = `${input.chatId}/${randomUUID()}/${input.name}`;

      const [file] = await ctx.db
        .insert(files)
        .values({
          chatId: input.chatId,
          fileProviderItemId: key,
          name: input.name,
          mimeType: input.mimeType ?? null,
          size: input.size,
          status: "uploading",
        })
        .returning();

      if (!file) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create file record",
        });
      }

      const uploadUrl = await ctx.storage.createPresignedUploadUrl(key);

      return { fileId: file.id, uploadUrl, key };
    }),

  // Step 2 of upload: confirm the bytes landed in the store, then mark the
  // file ready. Processing is stubbed in this slice — a later slice replaces
  // this direct `ready` flip with a `processing` state and a background job.
  confirmUpload: publicProcedure
    .input(z.object({ fileId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [file] = await ctx.db
        .select()
        .from(files)
        .where(eq(files.id, input.fileId));

      if (!file || file.deletedAt) {
        throw new TRPCError({ code: "NOT_FOUND", message: "File not found" });
      }

      const exists = await ctx.storage.objectExists(file.fileProviderItemId);
      if (!exists) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Upload not found in storage; the file may not have finished uploading",
        });
      }

      const [updated] = await ctx.db
        .update(files)
        .set({ status: "ready", error: null })
        .where(eq(files.id, input.fileId))
        .returning();

      return updated;
    }),

  // Soft-delete a document: mark it deleted so it leaves the chat's context
  // and document list, but never destroy the row or its stored object.
  // Idempotent — deleting an already-deleted document succeeds without
  // overwriting the original deletion time.
  delete: publicProcedure
    .input(z.object({ fileId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [file] = await ctx.db
        .select({ id: files.id, deletedAt: files.deletedAt })
        .from(files)
        .where(eq(files.id, input.fileId));

      if (!file) {
        throw new TRPCError({ code: "NOT_FOUND", message: "File not found" });
      }

      if (!file.deletedAt) {
        await ctx.db
          .update(files)
          .set({ deletedAt: new Date() })
          .where(and(eq(files.id, input.fileId), isNull(files.deletedAt)));
      }

      return { success: true };
    }),

  // All non-deleted documents available in a chat's context.
  listByChat: publicProcedure
    .input(z.object({ chatId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await assertChatExists(ctx, input.chatId);
      return ctx.db
        .select({
          id: files.id,
          name: files.name,
          mimeType: files.mimeType,
          size: files.size,
          status: files.status,
          error: files.error,
          createdAt: files.createdAt,
        })
        .from(files)
        .where(and(eq(files.chatId, input.chatId), isNull(files.deletedAt)))
        .orderBy(files.createdAt);
    }),
});

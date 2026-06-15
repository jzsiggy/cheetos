import { z } from "zod";
import { eq } from "drizzle-orm";
import { router, publicProcedure, TRPCError } from "../init";
import { chats } from "../../db/schema";

export const chatRouter = router({
  list: publicProcedure.query(async ({ ctx }) => {
    return ctx.db.select().from(chats).orderBy(chats.createdAt);
  }),

  create: publicProcedure
    .input(z.object({ title: z.string().min(1).max(255) }))
    .mutation(async ({ ctx, input }) => {
      const [chat] = await ctx.db.insert(chats).values(input).returning();

      if (!chat) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create chat",
        });
      }

      return chat;
    }),

  delete: publicProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [deleted] = await ctx.db
        .delete(chats)
        .where(eq(chats.id, input.id))
        .returning({ id: chats.id });

      if (!deleted) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Chat not found",
        });
      }

      return { success: true };
    }),
});

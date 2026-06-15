import { initTRPC, TRPCError } from "@trpc/server";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { db } from "../db/index";
import { storage } from "../lib/storage";
import { embedder } from "../lib/embedder";

export function createContext(_opts: CreateExpressContextOptions) {
  return { db, storage, embedder };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

const t = initTRPC.context<Context>().create();

export const router = t.router;
export const publicProcedure = t.procedure;
export { TRPCError };

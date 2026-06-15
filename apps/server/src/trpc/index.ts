import { router, createContext } from "./init";
import { chatRouter } from "./routers/chat";
import { messageRouter } from "./routers/message";
import { fileRouter } from "./routers/file";

export { createContext } from "./init";
export type { MessageRole, FileStatus } from "../db/schema";
export type { Citation } from "./routers/message";
// Re-exported so the inferred router/context types stay portable for clients.
export type { Storage } from "../lib/storage";
export type { Embedder } from "../lib/embedder";

export const appRouter = router({
  chat: chatRouter,
  message: messageRouter,
  file: fileRouter,
});

export type AppRouter = typeof appRouter;

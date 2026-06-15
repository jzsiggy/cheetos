import { router, createContext } from "./init";
import { chatRouter } from "./routers/chat";
import { messageRouter } from "./routers/message";

export { createContext } from "./init";
export type { MessageRole } from "../db/schema";

export const appRouter = router({
  chat: chatRouter,
  message: messageRouter,
});

export type AppRouter = typeof appRouter;

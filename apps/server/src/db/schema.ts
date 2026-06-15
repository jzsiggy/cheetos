import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  primaryKey,
} from "drizzle-orm/pg-core";

export const MESSAGE_ROLES = ["user", "assistant"] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

// Lifecycle of an uploaded file as it moves from upload through background
// processing. `uploading` -> `processing` -> `ready` | `failed`.
export const FILE_STATUSES = [
  "uploading",
  "processing",
  "ready",
  "failed",
] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

export const fileStatus = pgEnum("file_status", FILE_STATUSES);

export const chats = pgTable("chats", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: varchar("title", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id")
    .references(() => chats.id, { onDelete: "cascade" })
    .notNull(),
  content: text("content").notNull(),
  role: varchar("role", { length: 50 }).$type<MessageRole>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// A file is uploaded to a chat and becomes open context for any future
// messages in that chat.
export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id")
    .references(() => chats.id, { onDelete: "cascade" })
    .notNull(),
  // Identifier of the stored item in the file provider (e.g. blob/object store).
  fileProviderItemId: text("file_provider_item_id").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 255 }),
  size: integer("size"),
  status: fileStatus("status").notNull().default("uploading"),
  // Human-readable reason a file ended up in the `failed` status.
  error: text("error"),
  // Soft-delete marker. Non-null means the file is excluded from the chat's
  // context and document list, but its row/object are retained.
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Join table: a message can reference many files, and a file can be
// referenced by many messages.
export const messageFiles = pgTable(
  "message_files",
  {
    messageId: uuid("message_id")
      .references(() => messages.id, { onDelete: "cascade" })
      .notNull(),
    fileId: uuid("file_id")
      .references(() => files.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.fileId] })],
);

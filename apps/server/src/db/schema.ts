import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  primaryKey,
  index,
  vector,
} from "drizzle-orm/pg-core";

// Dimension of the embedding vectors. Tied to the embedding model
// (voyage-law-2 -> 1024). Changing the model means re-embedding all chunks.
export const EMBEDDING_DIMENSIONS = 1024;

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

// A chunk of an uploaded document with its embedding. Chunks carry locating
// metadata (section path, page, char offsets) so retrieved context can cite
// exactly where it came from. A chunk never crosses a page boundary.
export const documentChunks = pgTable(
  "document_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fileId: uuid("file_id")
      .references(() => files.id, { onDelete: "cascade" })
      .notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    // Heading/section path within the document (e.g. "4.2 Termination"); null
    // when no structure was detectable and the boundary-aware fallback applied.
    sectionPath: text("section_path"),
    // 1-based page number for paged formats (PDF); null otherwise.
    page: integer("page"),
    // Character offsets into the full extracted document text.
    charStart: integer("char_start").notNull(),
    charEnd: integer("char_end").notNull(),
    content: text("content").notNull(),
    tokenCount: integer("token_count").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("document_chunks_embedding_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
    index("document_chunks_file_idx").on(table.fileId),
  ],
);

// A citation on an assistant message pointing at the chunk that supported a
// claim. Display fields (snippet, section, page) are snapshotted so the
// citation still renders even if the chunk is later re-processed away.
export const messageCitations = pgTable("message_citations", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id")
    .references(() => messages.id, { onDelete: "cascade" })
    .notNull(),
  fileId: uuid("file_id")
    .references(() => files.id, { onDelete: "cascade" })
    .notNull(),
  // Linkage to the originating chunk; nulled if that chunk is later removed.
  chunkId: uuid("chunk_id").references(() => documentChunks.id, {
    onDelete: "set null",
  }),
  // The bracketed number the model cited inline (e.g. 1 for "[1]").
  marker: integer("marker").notNull(),
  snippet: text("snippet").notNull(),
  sectionPath: text("section_path"),
  page: integer("page"),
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

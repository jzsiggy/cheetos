import { eq } from "drizzle-orm";
import { db } from "../db";
import { files, documentChunks } from "../db/schema";
import type { Storage } from "./storage";
import type { Embedder } from "./embedder";
import { parseDocument } from "./parser";
import { chunkDocument } from "./chunker";

export interface FileProcessingJob {
  fileId: string;
}

// Dependencies the processor needs, injected so the handler stays independent
// of how it's invoked (BullMQ in production, a direct call in verification).
export interface ProcessFileDeps {
  db: typeof db;
  storage: Storage;
  embedder: Embedder;
}

// Process a confirmed upload end-to-end: download -> parse -> chunk -> embed ->
// persist vectors, then transition the file to `ready`. Throwing causes BullMQ
// to retry; once attempts are exhausted the worker marks the file `failed`.
export async function processFile(
  job: FileProcessingJob,
  deps: ProcessFileDeps,
): Promise<void> {
  const [file] = await deps.db
    .select()
    .from(files)
    .where(eq(files.id, job.fileId));

  if (!file) {
    throw new Error(`File ${job.fileId} not found`);
  }

  // The document may have been soft-deleted while the job sat in the queue.
  if (file.deletedAt) {
    return;
  }

  const bytes = await deps.storage.getBytes(file.fileProviderItemId);
  const pages = await parseDocument(file.name, file.mimeType, bytes);
  const chunks = chunkDocument(pages);

  if (chunks.length === 0) {
    throw new Error("No extractable text found in document");
  }

  const vectors = await deps.embedder.embedDocuments(
    chunks.map((c) => c.content),
  );
  if (vectors.length !== chunks.length) {
    throw new Error("Embedding count does not match chunk count");
  }

  // Replace any existing chunks so a retry/reprocess doesn't duplicate them.
  await deps.db.delete(documentChunks).where(eq(documentChunks.fileId, file.id));
  await deps.db.insert(documentChunks).values(
    chunks.map((c, i) => ({
      fileId: file.id,
      chunkIndex: c.chunkIndex,
      sectionPath: c.sectionPath,
      page: c.page,
      charStart: c.charStart,
      charEnd: c.charEnd,
      content: c.content,
      tokenCount: c.tokenCount,
      embedding: vectors[i],
    })),
  );

  await deps.db
    .update(files)
    .set({ status: "ready", error: null })
    .where(eq(files.id, file.id));
}

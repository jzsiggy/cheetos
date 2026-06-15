import { eq } from "drizzle-orm";
import { db } from "../db";
import { files } from "../db/schema";
import type { Storage } from "./storage";

export interface FileProcessingJob {
  fileId: string;
}

// Dependencies the processor needs, injected so the handler stays independent
// of how it's invoked (BullMQ in production, a direct call in verification).
export interface ProcessFileDeps {
  db: typeof db;
  storage: Storage;
}

// No-op placeholder processor for this slice: it simply transitions a confirmed
// upload to `ready`. A later slice replaces the body with the real pipeline
// (download from storage -> parse -> chunk -> embed -> persist vectors).
//
// Throwing here causes BullMQ to retry; once attempts are exhausted the worker
// marks the file `failed`.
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

  await deps.db
    .update(files)
    .set({ status: "ready", error: null })
    .where(eq(files.id, job.fileId));
}

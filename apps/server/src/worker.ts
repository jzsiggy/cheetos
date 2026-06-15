import "./env";
import { Worker } from "bullmq";
import { eq } from "drizzle-orm";
import { FILE_PROCESSING_QUEUE, redisConnection } from "./lib/queue";
import { processFile, type FileProcessingJob } from "./lib/process-file";
import { db, pool } from "./db";
import { storage } from "./lib/storage";
import { embedder, usingRealEmbeddings, EMBEDDING_MODEL } from "./lib/embedder";
import { files } from "./db/schema";

const worker = new Worker<FileProcessingJob>(
  FILE_PROCESSING_QUEUE,
  async (job) => {
    await processFile(job.data, { db, storage, embedder });
  },
  { connection: redisConnection, concurrency: 5 },
);

worker.on("completed", (job) => {
  console.log(`[worker] processed file ${job.data.fileId}`);
});

worker.on("failed", async (job, err) => {
  if (!job) return;
  const attempts = job.opts.attempts ?? 1;
  console.error(
    `[worker] job ${job.id} failed (attempt ${job.attemptsMade}/${attempts}):`,
    err.message,
  );
  // Only mark the file failed once retries are exhausted; until then it stays
  // `processing` while BullMQ backs off and retries.
  if (job.attemptsMade >= attempts) {
    await db
      .update(files)
      .set({ status: "failed", error: err.message })
      .where(eq(files.id, job.data.fileId));
  }
});

worker.on("error", (err) => {
  console.error("[worker] error:", err);
});

console.log(`[worker] listening on "${FILE_PROCESSING_QUEUE}"`);
console.log(
  usingRealEmbeddings
    ? `[worker] embeddings: Voyage (${EMBEDDING_MODEL})`
    : "[worker] embeddings: LOCAL FAKE (set VOYAGE_API_KEY for real voyage-law-2)",
);

async function shutdown() {
  console.log("[worker] shutting down...");
  await worker.close();
  await pool.end();
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

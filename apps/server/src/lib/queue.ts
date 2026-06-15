import { Queue } from "bullmq";
import { env } from "../env";
import type { FileProcessingJob } from "./process-file";

export const FILE_PROCESSING_QUEUE = "file-processing";

// Connection options (not a shared client) so BullMQ manages its own
// connections for the queue and the worker with the settings each requires.
const url = new URL(env.REDIS_URL);
export const redisConnection = {
  host: url.hostname,
  port: url.port ? Number(url.port) : 6379,
};

const queue = new Queue<FileProcessingJob>(FILE_PROCESSING_QUEUE, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

// Thin wrapper so call sites depend on enqueue(), not on BullMQ directly.
export async function enqueueFileProcessing(job: FileProcessingJob): Promise<void> {
  await queue.add("process", job);
}

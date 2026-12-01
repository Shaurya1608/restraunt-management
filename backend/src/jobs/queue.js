import { Queue, Worker } from "bullmq";
import { env } from "../config/environment.js";
import { createRedisConnection } from "../config/redis.js";

const localHandlers = new Map();
const bullQueues = new Map();

export function registerJobWorker(queueName, processor) {
  localHandlers.set(queueName, processor);

  if (env.hasRedis) {
    const connection = createRedisConnection();
    if (connection) {
      const worker = new Worker(queueName, async (job) => processor(job.data), { connection });
      worker.on("error", (err) => {
        console.warn(`[Jobs:${queueName}] Worker warning:`, err.message);
      });
    }
  }
}

export async function enqueueJob(queueName, jobName, payload) {
  if (env.hasRedis) {
    let q = bullQueues.get(queueName);
    if (!q) {
      q = new Queue(queueName, { connection: createRedisConnection() });
      q.on("error", (err) => {
        console.warn(`[Jobs:${queueName}] Queue warning:`, err.message);
      });
      bullQueues.set(queueName, q);
    }
    return q.add(jobName, payload);
  }

  // Graceful in-process async execution when Redis is not configured
  const handler = localHandlers.get(queueName);
  if (handler) {
    setImmediate(() => {
      Promise.resolve(handler({ name: jobName, ...payload })).catch((err) => {
        if (!env.isTest) {
          console.warn(`[Jobs:${queueName}] Handler warning:`, err.message);
        }
      });
    });
  }
  return { id: `local-${Date.now()}`, name: jobName };
}

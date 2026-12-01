import Redis from "ioredis";
import { env } from "./environment.js";

let redisClient = null;

export function createRedisConnection() {
  if (!env.hasRedis) {
    return null;
  }
  const useTls = env.redisUrl.startsWith("rediss://") || env.redisUrl.includes("upstash.io");
  const client = new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...(useTls ? { tls: {} } : {})
  });
  client.on("error", (err) => {
    console.warn("[Redis] Connection warning:", err.message);
  });
  return client;
}

export function getRedisClient() {
  if (!env.hasRedis) {
    return null;
  }
  if (!redisClient) {
    redisClient = createRedisConnection();
  }
  return redisClient;
}

export async function closeRedis() {
  if (redisClient) {
    await redisClient.quit().catch(() => {});
    redisClient = null;
  }
}

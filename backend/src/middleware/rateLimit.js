import { getRedisClient } from "../config/redis.js";
import { env } from "../config/environment.js";
import { AppError } from "../utils/AppError.js";

const memoryBuckets = new Map();

export function rateLimit({
  keyPrefix = "rl",
  windowMs = 15 * 60 * 1000,
  max = 20,
  keyGenerator = (req) => req.ip || "unknown"
} = {}) {
  return async (req, res, next) => {
    if (env.isTest) {
      return next();
    }

    const key = `${keyPrefix}:${keyGenerator(req)}`;
    const now = Date.now();
    const redis = getRedisClient();

    try {
      if (redis) {
        const count = await redis.incr(key);
        if (count === 1) {
          await redis.pexpire(key, windowMs);
        }
        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - count)));
        if (count > max) {
          return next(
            new AppError(
              "Too many attempts. Please wait a few minutes before trying again.",
              429,
              "RATE_LIMITED"
            )
          );
        }
        return next();
      }
    } catch {
      // Fall through to in-memory limiter if Redis momentarily fails
    }

    let bucket = memoryBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      memoryBuckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - bucket.count)));

    if (bucket.count > max) {
      return next(
        new AppError(
          "Too many attempts. Please wait a few minutes before trying again.",
          429,
          "RATE_LIMITED"
        )
      );
    }

    return next();
  };
}

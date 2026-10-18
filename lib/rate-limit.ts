import { NextRequest } from "next/server";
import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",");
    if (parts.length > 0 && parts[0].trim()) {
      return parts[0].trim();
    }
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  return "127.0.0.1";
}

/**
 * Checks whether an incoming request exceeds the permitted rate limit.
 * Uses Upstash Redis increment with expiration.
 */
export async function checkRateLimit(
  req: NextRequest,
  options: {
    prefix: string;
    limit: number;
    windowSeconds: number;
  }
): Promise<{ allowed: boolean; remaining: number }> {
  const ip = getClientIp(req);
  const key = `ratelimit:${options.prefix}:${ip}`;

  try {
    const current = await redis.incr(key);
    if (current === 1) {
      await redis.expire(key, options.windowSeconds);
    }

    if (current > options.limit) {
      return { allowed: false, remaining: 0 };
    }

    return { allowed: true, remaining: Math.max(0, options.limit - current) };
  } catch (err) {
    console.warn(`[RATE-LIMIT] Redis error for ${key}, fail-open:`, err);
    return { allowed: true, remaining: options.limit };
  }
}

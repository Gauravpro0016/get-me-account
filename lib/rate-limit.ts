import { NextRequest } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";

export function getClientIp(req: NextRequest): string {
  // When behind Cloudflare proxy, cf-connecting-ip is set by Cloudflare edge and cannot be spoofed
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",");
    if (parts.length > 0 && parts[0].trim()) {
      return parts[0].trim();
    }
  }
  return "127.0.0.1";
}

/**
 * Checks whether an incoming request exceeds the permitted rate limit.
 * Uses MongoDB atomic increment with TTL expiration.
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
    const current = await mongoStore.incr(key);
    if (current === 1) {
      await mongoStore.expire(key, options.windowSeconds);
    }

    if (current > options.limit) {
      return { allowed: false, remaining: 0 };
    }

    return { allowed: true, remaining: Math.max(0, options.limit - current) };
  } catch (err) {
    console.warn(`[RATE-LIMIT] MongoDB error for ${key}, fail-open:`, err);
    return { allowed: true, remaining: options.limit };
  }
}

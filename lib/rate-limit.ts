import { NextRequest } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";
import { detectInjectionInPayload, stripDangerousKeys } from "@/lib/sanitize";

declare global {
  var _inMemRateBuckets: Map<string, { count: number; expiresAt: number }> | undefined;
  var _inMemIpBans: Map<string, number> | undefined;
}

const BAD_BOT_UA_PATTERNS: RegExp[] = [
  /sqlmap/i,
  /nikto/i,
  /nessus/i,
  /nuclei/i,
  /masscan/i,
  /zgrab/i,
  /dirbuster/i,
  /gobuster/i,
  /wfuzz/i,
  /havij/i,
  /acunetix/i,
  /arachni/i,
  /netsparker/i,
  /wpscan/i,
  /metasploit/i,
  /hydra/i,
];

function getInMemoryBucketMap() {
  if (!global._inMemRateBuckets) {
    global._inMemRateBuckets = new Map();
  }
  // Bound map size to prevent memory bloat under DDoS
  if (global._inMemRateBuckets.size > 5000) {
    const now = Date.now();
    for (const [k, v] of global._inMemRateBuckets.entries()) {
      if (v.expiresAt <= now) global._inMemRateBuckets.delete(k);
    }
    if (global._inMemRateBuckets.size > 5000) {
      global._inMemRateBuckets.clear();
    }
  }
  return global._inMemRateBuckets;
}

function getInMemoryBanMap() {
  if (!global._inMemIpBans) {
    global._inMemIpBans = new Map();
  }
  return global._inMemIpBans;
}

function checkInMemoryRateLimit(key: string, limit: number, windowSeconds: number): {
  allowed: boolean;
  remaining: number;
} {
  const buckets = getInMemoryBucketMap();
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.expiresAt <= now) {
    buckets.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: Math.max(0, limit - 1) };
  }

  existing.count += 1;
  if (existing.count > limit) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: Math.max(0, limit - existing.count) };
}

export function getClientIp(req: NextRequest): string {
  // Prefer trusted proxy/edge headers
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 64);
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim().slice(0, 64);
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",");
    if (parts.length > 0 && parts[0].trim()) {
      return parts[0].trim().slice(0, 64);
    }
  }
  return "127.0.0.1";
}

export function isSuspiciousBotUserAgent(req: NextRequest): boolean {
  const ua = req.headers.get("user-agent") || "";
  return BAD_BOT_UA_PATTERNS.some((pattern) => pattern.test(ua));
}

export async function isIpBanned(req: NextRequest): Promise<boolean> {
  const ip = getClientIp(req);
  const bans = getInMemoryBanMap();
  const memUntil = bans.get(ip);
  if (memUntil && memUntil > Date.now()) {
    return true;
  }
  if (memUntil && memUntil <= Date.now()) {
    bans.delete(ip);
  }

  try {
    const dbBan = await mongoStore.get<{ reason?: string; until?: number }>(`ratelimit:ban:${ip}`);
    if (dbBan && (!dbBan.until || dbBan.until > Date.now())) {
      bans.set(ip, dbBan.until || Date.now() + 600_000);
      return true;
    }
  } catch {
    // Rely on in-memory ban state if MongoDB is unavailable
  }
  return false;
}

export async function banIp(
  req: NextRequest,
  reason: string,
  durationSeconds: number = 900
): Promise<void> {
  const ip = getClientIp(req);
  const until = Date.now() + durationSeconds * 1000;
  getInMemoryBanMap().set(ip, until);
  console.warn(`[BOT-DEFENSE] Temporarily banned IP ${ip} for ${durationSeconds}s (${reason})`);
  try {
    await mongoStore.set(
      `ratelimit:ban:${ip}`,
      { reason, until, ip },
      { ex: durationSeconds }
    );
  } catch {}
}

/**
 * Checks whether an incoming request exceeds the permitted rate limit.
 * Uses MongoDB atomic increment with an in-memory fallback (never fails open under attack).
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

  // Always enforce fast local memory guard first
  const mem = checkInMemoryRateLimit(key, options.limit, options.windowSeconds);
  if (!mem.allowed) {
    return mem;
  }

  try {
    const current = await mongoStore.incr(key, options.windowSeconds);
    if (current > options.limit) {
      // Escalate to temporary ban if someone keeps hammering well past the cap
      if (current >= options.limit * 3) {
        void banIp(req, `Repeated rate limit abuse on ${options.prefix}`, 600);
      }
      return { allowed: false, remaining: 0 };
    }
    return { allowed: true, remaining: Math.max(0, options.limit - current) };
  } catch (err) {
    console.warn(`[RATE-LIMIT] MongoDB fallback to in-memory limiter for ${key}:`, err);
    return mem;
  }
}

/**
 * Comprehensive server-side anti-bot + SQLi/NoSQLi guard for public mutation routes.
 * Checks automated exploit User-Agents, IP bans, rate limit, honeypot trap fields, and deep payload injection.
 */
export async function guardPublicMutationRequest<T extends Record<string, unknown>>(
  req: NextRequest,
  rawBody: unknown,
  options: {
    prefix: string;
    limit: number;
    windowSeconds: number;
  }
): Promise<
  | { ok: true; body: T; ip: string }
  | { ok: false; status: number; error: string }
> {
  const ip = getClientIp(req);

  if (isSuspiciousBotUserAgent(req)) {
    await banIp(req, "Malicious scanner User-Agent", 3600);
    return { ok: false, status: 403, error: "Automated security scanners are blocked." };
  }

  if (await isIpBanned(req)) {
    return {
      ok: false,
      status: 429,
      error: "Your IP has been temporarily blocked due to suspicious activity. Please wait 10-15 minutes.",
    };
  }

  const rate = await checkRateLimit(req, options);
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many requests from your IP. Please slow down and try again shortly.",
    };
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return { ok: false, status: 400, error: "Invalid request payload." };
  }

  const record = rawBody as Record<string, unknown>;

  // Silent honeypot traps — real users never fill these; bots auto-fill hidden fields
  const honeypotFields = ["hp_field", "_honey", "website_url", "company_website"];
  for (const hp of honeypotFields) {
    const val = record[hp];
    if (typeof val === "string" && val.trim().length > 0) {
      await banIp(req, `Triggered bot honeypot field (${hp})`, 900);
      return { ok: false, status: 400, error: "Automated submission rejected." };
    }
  }

  const injection = detectInjectionInPayload(record);
  if (injection.unsafe) {
    const strikes = await mongoStore.incr(`ratelimit:strikes:${ip}`, 900).catch(() => 1);
    if (strikes >= 3) {
      await banIp(req, injection.reason || "Repeated injection attack", 1800);
    }
    return {
      ok: false,
      status: 400,
      error: injection.reason || "Invalid or unsafe characters detected in request.",
    };
  }

  return {
    ok: true,
    body: stripDangerousKeys(record) as T,
    ip,
  };
}

import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Redis } from "@upstash/redis";
import { getClientIp } from "@/lib/rate-limit";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export const ADMIN_SESSIONS_SET = "admin_active_sessions";
export const ADMIN_SESSION_PREFIX = "admin_session:";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AdminSession {
  id: string; // Token
  ip: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

/**
 * Creates a new secure admin session in Redis and returns the token and session object.
 */
export async function createAdminSession(req: NextRequest): Promise<AdminSession> {
  const token = crypto.randomBytes(32).toString("hex");
  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || "Unknown Device";
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  const session: AdminSession = {
    id: token,
    ip,
    userAgent,
    createdAt: now.toISOString(),
    lastActiveAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  };

  try {
    await redis.set(`${ADMIN_SESSION_PREFIX}${token}`, session, { ex: SESSION_TTL_SECONDS });
    await redis.sadd(ADMIN_SESSIONS_SET, token);
  } catch (err) {
    console.error("[ADMIN SESSIONS] Failed to write session to Redis:", err);
  }

  return session;
}

/**
 * Validates admin authentication on incoming requests:
 * 1. Checks for active session token in cookie or headers (x-admin-session or Bearer)
 * 2. Falls back to direct x-admin-password (for backward compatibility)
 */
export async function verifyAdminAuth(req: NextRequest): Promise<{
  authenticated: boolean;
  session?: AdminSession;
  ip: string;
}> {
  const ip = getClientIp(req);
  const adminPassword = (process.env.ADMIN_PASSWORD || "").trim().replace(/^["']|["']$/g, "");

  // 1. Check for session token in cookies or headers
  const cookieToken = req.cookies.get("admin_session_token")?.value;
  const headerToken = req.headers.get("x-admin-session");
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7).trim() : undefined;

  const candidateToken = (cookieToken || headerToken || bearerToken || "").trim();

  if (candidateToken && candidateToken.length >= 32) {
    try {
      const session = await redis.get<AdminSession>(`${ADMIN_SESSION_PREFIX}${candidateToken}`);
      if (session && session.id) {
        // Touch lastActiveAt asynchronously
        const nowIso = new Date().toISOString();
        session.lastActiveAt = nowIso;
        redis.set(`${ADMIN_SESSION_PREFIX}${candidateToken}`, session, { ex: SESSION_TTL_SECONDS }).catch(() => {});
        return { authenticated: true, session, ip };
      }
    } catch (err) {
      console.warn("[ADMIN AUTH] Redis session lookup error:", err);
    }
  }

  // 2. Fallback check for raw admin password (for external scripts / legacy endpoints)
  const providedPassword = (
    req.headers.get("x-admin-password") ||
    (candidateToken === adminPassword ? candidateToken : "") ||
    ""
  ).trim().replace(/^["']|["']$/g, "");

  if (adminPassword && providedPassword === adminPassword) {
    return { authenticated: true, ip };
  }

  return { authenticated: false, ip };
}

/**
 * Destroys a session in Redis and removes it from the active sessions set.
 */
export async function destroyAdminSession(token: string): Promise<boolean> {
  if (!token) return false;
  try {
    await redis.del(`${ADMIN_SESSION_PREFIX}${token}`);
    await redis.srem(ADMIN_SESSIONS_SET, token);
    return true;
  } catch (err) {
    console.warn("[ADMIN SESSIONS] Failed to destroy session:", err);
    return false;
  }
}

/**
 * Retrieves all active admin sessions from Redis.
 */
export async function getAllAdminSessions(): Promise<AdminSession[]> {
  try {
    const tokens = await redis.smembers<string[]>(ADMIN_SESSIONS_SET);
    if (!tokens || tokens.length === 0) return [];

    const sessions: AdminSession[] = [];
    const deadTokens: string[] = [];

    for (const token of tokens) {
      if (!token) continue;
      const s = await redis.get<AdminSession>(`${ADMIN_SESSION_PREFIX}${token}`);
      if (s) {
        sessions.push(s);
      } else {
        deadTokens.push(token);
      }
    }

    // Clean up expired tokens from set
    if (deadTokens.length > 0) {
      for (const dt of deadTokens) {
        await redis.srem(ADMIN_SESSIONS_SET, dt).catch(() => {});
      }
    }

    // Sort newest active sessions first
    return sessions.sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime());
  } catch (err) {
    console.error("[ADMIN SESSIONS] Failed to list sessions:", err);
    return [];
  }
}

/**
 * Revokes all sessions except the current session token.
 */
export async function revokeAllOtherAdminSessions(currentToken: string): Promise<number> {
  try {
    const all = await getAllAdminSessions();
    let revoked = 0;
    for (const s of all) {
      if (s.id !== currentToken) {
        await destroyAdminSession(s.id);
        revoked++;
      }
    }
    return revoked;
  } catch {
    return 0;
  }
}

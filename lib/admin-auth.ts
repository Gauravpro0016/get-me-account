import { NextRequest } from "next/server";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { mongoStore } from "@/lib/mongodb-store";
import { getClientIp } from "@/lib/rate-limit";

export const ADMIN_SESSIONS_SET = "admin_active_sessions";
export const ADMIN_SESSION_PREFIX = "admin_session:";
export const ADMIN_PASSWORD_CONFIG_KEY = "trinitymart_admin_auth_config";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AdminSession {
  id: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

interface StoredPasswordOverride {
  salt: string;
  hash: string;
  updatedAt: string;
}

declare global {
  var _adminSessionCache: Map<string, { session: AdminSession; cachedAt: number }> | undefined;
  var _adminPasswordCache: { value: string; checkedAt: number } | undefined;
  var _adminDbPasswordCache: { data: StoredPasswordOverride | null; checkedAt: number } | undefined;
}

function getSessionCache() {
  if (!global._adminSessionCache) {
    global._adminSessionCache = new Map();
  }
  return global._adminSessionCache;
}

/**
 * Resolves ADMIN_PASSWORD from process.env or local .env.local fallback.
 */
export function getConfiguredAdminPassword(): string {
  const fromEnv = (process.env.ADMIN_PASSWORD || "").trim().replace(/^["']|["']$/g, "");
  if (fromEnv) return fromEnv;

  const now = Date.now();
  if (global._adminPasswordCache && now - global._adminPasswordCache.checkedAt < 5000) {
    return global._adminPasswordCache.value;
  }

  let fromDisk = "";
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#")) {
          const idx = trimmed.indexOf("=");
          if (idx !== -1 && trimmed.substring(0, idx).trim() === "ADMIN_PASSWORD") {
            fromDisk = trimmed.substring(idx + 1).trim().replace(/^["']|["']$/g, "");
            break;
          }
        }
      }
    }
  } catch {}

  global._adminPasswordCache = { value: fromDisk, checkedAt: now };
  return fromDisk;
}

function derivePasswordHash(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export async function getStoredAdminPasswordOverride(): Promise<StoredPasswordOverride | null> {
  const now = Date.now();
  if (global._adminDbPasswordCache && now - global._adminDbPasswordCache.checkedAt < 10_000) {
    return global._adminDbPasswordCache.data;
  }
  try {
    const doc = await mongoStore.get<StoredPasswordOverride>(ADMIN_PASSWORD_CONFIG_KEY);
    const valid = doc && doc.salt && doc.hash ? doc : null;
    global._adminDbPasswordCache = { data: valid, checkedAt: now };
    return valid;
  } catch {
    return null;
  }
}

export async function hasConfiguredAdminPassword(): Promise<boolean> {
  const dbOverride = await getStoredAdminPasswordOverride();
  if (dbOverride) return true;
  return Boolean(getConfiguredAdminPassword());
}

export async function verifyAdminPassword(candidate: string): Promise<boolean> {
  const clean = (candidate || "").trim().replace(/^["']|["']$/g, "");
  if (!clean) return false;

  const dbOverride = await getStoredAdminPasswordOverride();
  if (dbOverride) {
    try {
      const derived = Buffer.from(derivePasswordHash(clean, dbOverride.salt), "hex");
      const stored = Buffer.from(dbOverride.hash, "hex");
      return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
    } catch {
      return false;
    }
  }

  const configured = getConfiguredAdminPassword();
  return Boolean(configured && clean === configured);
}

export async function setAdminPasswordOverride(newPassword: string): Promise<{ updatedAt: string }> {
  const clean = newPassword.trim();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = derivePasswordHash(clean, salt);
  const record: StoredPasswordOverride = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  await mongoStore.set(ADMIN_PASSWORD_CONFIG_KEY, record);
  global._adminDbPasswordCache = { data: record, checkedAt: Date.now() };
  return { updatedAt: record.updatedAt };
}

/**
 * Creates a new secure admin session in MongoDB and caches it locally for low-latency bursts.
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

  getSessionCache().set(token, { session, cachedAt: Date.now() });

  try {
    await Promise.all([
      mongoStore.set(`${ADMIN_SESSION_PREFIX}${token}`, session, { ex: SESSION_TTL_SECONDS }),
      mongoStore.sadd(ADMIN_SESSIONS_SET, token),
    ]);
  } catch (err) {
    console.error("[ADMIN SESSIONS] Failed to write session to MongoDB:", err);
  }

  return session;
}

/**
 * Validates admin authentication on incoming requests:
 * 1. Checks fast L1 session cache + MongoDB session token in cookie or headers
 * 2. Falls back to direct x-admin-password (for backward compatibility)
 */
export async function verifyAdminAuth(req: NextRequest): Promise<{
  authenticated: boolean;
  session?: AdminSession;
  ip: string;
}> {
  const ip = getClientIp(req);
  const adminPassword = getConfiguredAdminPassword();

  const cookieToken = req.cookies.get("admin_session_token")?.value;
  const headerToken = req.headers.get("x-admin-session");
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7).trim() : undefined;

  const candidateToken = (cookieToken || headerToken || bearerToken || "").trim();

  if (candidateToken && candidateToken.length >= 32) {
    const cache = getSessionCache();
    const cached = cache.get(candidateToken);
    if (cached && Date.now() - cached.cachedAt < 20000) {
      return { authenticated: true, session: cached.session, ip };
    }

    try {
      const session = await mongoStore.get<AdminSession>(`${ADMIN_SESSION_PREFIX}${candidateToken}`);
      if (session && session.id) {
        const lastActiveMs = new Date(session.lastActiveAt).getTime();
        session.lastActiveAt = new Date().toISOString();
        cache.set(candidateToken, { session, cachedAt: Date.now() });
        // Update activity asynchronously at most once per minute
        if (!lastActiveMs || Date.now() - lastActiveMs > 60000) {
          mongoStore.set(`${ADMIN_SESSION_PREFIX}${candidateToken}`, session, { ex: SESSION_TTL_SECONDS }).catch(() => {});
        }
        return { authenticated: true, session, ip };
      }
    } catch (err) {
      console.warn("[ADMIN AUTH] MongoDB session lookup error:", err);
    }
  }

  const providedPassword = (
    req.headers.get("x-admin-password") ||
    (candidateToken && candidateToken.length < 32 ? candidateToken : "") ||
    ""
  )
    .trim()
    .replace(/^["']|["']$/g, "");

  if (providedPassword && (await verifyAdminPassword(providedPassword))) {
    return { authenticated: true, ip };
  }

  return { authenticated: false, ip };
}

/**
 * Destroys a session in MongoDB and evicts it from L1 cache.
 */
export async function destroyAdminSession(token: string): Promise<boolean> {
  if (!token) return false;
  getSessionCache().delete(token);
  try {
    await Promise.all([
      mongoStore.del(`${ADMIN_SESSION_PREFIX}${token}`),
      mongoStore.srem(ADMIN_SESSIONS_SET, token),
    ]);
    return true;
  } catch (err) {
    console.warn("[ADMIN SESSIONS] Failed to destroy session:", err);
    return false;
  }
}

/**
 * Retrieves all active admin sessions from MongoDB in one batched fetch.
 */
export async function getAllAdminSessions(): Promise<AdminSession[]> {
  try {
    const tokens = await mongoStore.smembers<string[]>(ADMIN_SESSIONS_SET);
    if (!tokens || tokens.length === 0) return [];

    const validTokens = tokens.filter(Boolean);
    const docs = await mongoStore.mget<AdminSession>(
      validTokens.map((t) => `${ADMIN_SESSION_PREFIX}${t}`)
    );

    const sessions: AdminSession[] = [];
    const deadTokens: string[] = [];

    docs.forEach((s, idx) => {
      if (s) sessions.push(s);
      else deadTokens.push(validTokens[idx]);
    });

    if (deadTokens.length > 0) {
      mongoStore.srem(ADMIN_SESSIONS_SET, deadTokens).catch(() => {});
    }

    return sessions.sort(
      (a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
    );
  } catch (err) {
    console.error("[ADMIN SESSIONS] Failed to list sessions:", err);
    return [];
  }
}

export async function revokeAllOtherAdminSessions(currentToken: string): Promise<number> {
  try {
    const all = await getAllAdminSessions();
    const toRevoke = all.filter((s) => s.id !== currentToken);
    if (toRevoke.length === 0) return 0;
    await Promise.all(toRevoke.map((s) => destroyAdminSession(s.id)));
    return toRevoke.length;
  } catch {
    return 0;
  }
}

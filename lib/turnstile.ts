import fs from "fs";
import path from "path";

function readEnvLocalKey(keys: string[]): string | undefined {
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (!fs.existsSync(envPath)) return undefined;
    const content = fs.readFileSync(envPath, "utf-8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx === -1) continue;
      const k = trimmed.slice(0, idx).trim();
      if (keys.includes(k)) {
        return trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {}
  return undefined;
}

export function getTurnstileSecretKey(): string | undefined {
  const fromEnv = (
    process.env.TURNSTILE_SECRET_KEY ||
    process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY
  )
    ?.trim()
    .replace(/^["']|["']$/g, "");
  const fromDisk = readEnvLocalKey([
    "TURNSTILE_SECRET_KEY",
    "CLOUDFLARE_TURNSTILE_SECRET_KEY",
  ]);
  return fromDisk || fromEnv || undefined;
}

export function getTurnstileSiteKey(): string | undefined {
  const fromEnv = (
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    process.env.TURNSTILE_SITE_KEY ||
    process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY ||
    process.env.CLOUDFLARE_TURNSTILE_SITE_KEY
  )
    ?.trim()
    .replace(/^["']|["']$/g, "");
  const fromDisk = readEnvLocalKey([
    "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    "TURNSTILE_SITE_KEY",
    "NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY",
    "CLOUDFLARE_TURNSTILE_SITE_KEY",
  ]);
  return fromDisk || fromEnv || undefined;
}

export function isTurnstileFlagDisabled(): boolean {
  const fromDisk = readEnvLocalKey([
    "TURNSTILE_ENABLED",
    "NEXT_PUBLIC_TURNSTILE_ENABLED",
  ]);
  const raw = (
    fromDisk ||
    process.env.TURNSTILE_ENABLED ||
    process.env.NEXT_PUBLIC_TURNSTILE_ENABLED ||
    ""
  )
    .trim()
    .toLowerCase();

  return raw === "false" || raw === "0" || raw === "off" || raw === "no";
}

export function isTurnstileServerEnabled(): boolean {
  if (isTurnstileFlagDisabled()) return false;
  return Boolean(getTurnstileSecretKey() && getTurnstileSiteKey());
}

/**
 * Verifies a Cloudflare Turnstile response token against Cloudflare's siteverify API.
 */
export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp?: string
): Promise<{ success: boolean; error?: string }> {
  if (!isTurnstileServerEnabled()) {
    return { success: true };
  }

  const secret = getTurnstileSecretKey();
  const siteKey = getTurnstileSiteKey();

  if (!secret || !siteKey) {
    return { success: true };
  }

  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) {
    return {
      success: false,
      error: "Please complete the Cloudflare security check first.",
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.set("secret", secret);
    formData.set("response", cleanToken);
    if (remoteIp && remoteIp !== "127.0.0.1" && remoteIp !== "::1") {
      formData.set("remoteip", remoteIp);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      return {
        success: false,
        error: "Unable to verify security check with Cloudflare. Please try again.",
      };
    }

    const data: { success?: boolean; "error-codes"?: string[] } = await res.json();
    if (!data.success) {
      const codes = Array.isArray(data["error-codes"])
        ? data["error-codes"].join(", ")
        : "unknown";
      console.warn(`[TURNSTILE] Verification rejected (${codes}) for IP ${remoteIp || "unknown"}`);
      return {
        success: false,
        error: "Security verification expired or failed. Please check the box again.",
      };
    }

    return { success: true };
  } catch (err: any) {
    console.error("[TURNSTILE] siteverify request error:", err?.message || err);
    return {
      success: false,
      error: "Security verification timed out. Please retry.",
    };
  }
}

import { NextRequest, NextResponse } from "next/server";
import { createAdminSession, getConfiguredAdminPassword } from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSuspiciousPayload } from "@/lib/sanitize";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const body = await req.json().catch(() => ({}));
    const password = typeof body.password === "string" ? body.password.trim() : "";

    if (isSuspiciousPayload(password)) {
      return NextResponse.json(
        { error: "Invalid password format." },
        { status: 400 }
      );
    }

    const adminPassword = getConfiguredAdminPassword();
    if (!adminPassword) {
      console.error("[ADMIN AUTH] ADMIN_PASSWORD environment variable is not configured.");
      return NextResponse.json(
        { error: "Server authentication is not configured. Please contact site owner." },
        { status: 500 }
      );
    }

    // Run distributed rate limit & Cloudflare Turnstile verification in parallel
    const [rateCheck, captchaCheck] = await Promise.all([
      checkRateLimit(req, {
        prefix: "admin-login",
        limit: 10,
        windowSeconds: 600,
      }),
      verifyTurnstileToken(body.turnstileToken, ip),
    ]);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Your IP has been temporarily rate-limited for security. Please wait 10 minutes." },
        { status: 429 }
      );
    }

    if (!captchaCheck.success) {
      return NextResponse.json(
        { error: captchaCheck.error || "Please complete the Cloudflare verification." },
        { status: 400 }
      );
    }

    if (password !== adminPassword) {
      console.warn(`[SECURITY] Failed admin login attempt from IP ${ip}`);
      return NextResponse.json(
        { error: "Invalid admin password. Login attempt has been logged." },
        { status: 401 }
      );
    }

    const session = await createAdminSession(req);
    console.log(`[SECURITY] Admin successfully logged in from IP ${ip} (Session ID: ${session.id.slice(0, 8)}...)`);

    const response = NextResponse.json({
      success: true,
      message: "Admin authenticated successfully",
      token: session.id,
      session: {
        id: session.id,
        ip: session.ip,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
      },
    });

    response.cookies.set("admin_session_token", session.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });

    return response;
  } catch (err: any) {
    console.error("[ADMIN LOGIN ERROR]:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error during login" },
      { status: 500 }
    );
  }
}

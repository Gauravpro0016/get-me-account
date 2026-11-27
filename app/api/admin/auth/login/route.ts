import { NextRequest, NextResponse } from "next/server";
import { createAdminSession } from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSuspiciousPayload } from "@/lib/sanitize";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);

    // Rate limiting: Max 5 failed logins per 10 minutes per IP
    const rateCheck = await checkRateLimit(req, {
      prefix: "admin-login",
      limit: 10,
      windowSeconds: 600,
    });

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Your IP has been temporarily rate-limited for security. Please wait 10 minutes." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const captchaCheck = await verifyTurnstileToken(body.turnstileToken, ip);
    if (!captchaCheck.success) {
      return NextResponse.json(
        { error: captchaCheck.error || "Please complete the Cloudflare verification." },
        { status: 400 }
      );
    }

    const password = typeof body.password === "string" ? body.password.trim() : "";

    if (isSuspiciousPayload(password)) {
      return NextResponse.json(
        { error: "Invalid password format." },
        { status: 400 }
      );
    }

    const adminPassword = (process.env.ADMIN_PASSWORD || "").trim().replace(/^["']|["']$/g, "");
    if (!adminPassword) {
      console.error("[ADMIN AUTH] ADMIN_PASSWORD environment variable is not configured.");
      return NextResponse.json(
        { error: "Server authentication is not configured. Please contact site owner." },
        { status: 500 }
      );
    }

    if (password !== adminPassword) {
      console.warn(`[SECURITY] Failed admin login attempt from IP ${ip}`);
      return NextResponse.json(
        { error: "Invalid admin password. Login attempt has been logged." },
        { status: 401 }
      );
    }

    // Password is valid: generate secure 256-bit session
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

    // Set secure HttpOnly cookie
    response.cookies.set("admin_session_token", session.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: "/",
    });

    return response;
  } catch (err: any) {
    console.error("[ADMIN LOGIN ERROR]:", err);
    return NextResponse.json(
      { error: "Internal server error during login" },
      { status: 500 }
    );
  }
}

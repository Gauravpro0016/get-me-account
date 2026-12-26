import { NextRequest, NextResponse } from "next/server";
import {
  createAdminSession,
  hasConfiguredAdminPassword,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { checkRateLimit, guardPublicMutationRequest } from "@/lib/rate-limit";
import { safeString } from "@/lib/sanitize";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const guard = await guardPublicMutationRequest<Record<string, unknown>>(req, rawBody, {
      prefix: "admin-login",
      limit: 10,
      windowSeconds: 600,
    });

    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const ip = guard.ip;
    const body = guard.body;
    const password = safeString(body.password, 128);

    const hasPasswordConfigured = await hasConfiguredAdminPassword();
    if (!hasPasswordConfigured) {
      console.error("[ADMIN AUTH] ADMIN_PASSWORD environment variable is not configured.");
      return NextResponse.json(
        { error: "Server authentication is not configured. Please contact site owner." },
        { status: 500 }
      );
    }

    const captchaCheck = await verifyTurnstileToken(safeString(body.turnstileToken, 4096), ip);

    if (!captchaCheck.success) {
      return NextResponse.json(
        { error: captchaCheck.error || "Please complete the Cloudflare verification." },
        { status: 400 }
      );
    }

    if (!(await verifyAdminPassword(password))) {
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

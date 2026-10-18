import { NextRequest, NextResponse } from "next/server";
import { destroyAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const cookieToken = req.cookies.get("admin_session_token")?.value;
    const headerToken = req.headers.get("x-admin-session");
    const body = await req.json().catch(() => ({}));
    const token = (body.token || cookieToken || headerToken || "").trim();

    if (token) {
      await destroyAdminSession(token);
    }

    const response = NextResponse.json({
      success: true,
      message: "Admin session destroyed. Successfully logged out.",
    });

    // Clear cookie
    response.cookies.set("admin_session_token", "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 0,
      path: "/",
    });

    return response;
  } catch (err: any) {
    console.error("[ADMIN LOGOUT ERROR]:", err);
    return NextResponse.json({ success: true });
  }
}

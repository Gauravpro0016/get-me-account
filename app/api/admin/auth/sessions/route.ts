import { NextRequest, NextResponse } from "next/server";
import {
  verifyAdminAuth,
  getAllAdminSessions,
  destroyAdminSession,
  revokeAllOtherAdminSessions,
} from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sessions = await getAllAdminSessions();
    const currentToken = auth.session?.id || "";

    const formattedSessions = sessions.map((s) => ({
      id: s.id.slice(0, 8) + "...",
      fullId: s.id,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      isCurrent: s.id === currentToken,
    }));

    return NextResponse.json({
      success: true,
      currentIp: auth.ip,
      currentSession: auth.session
        ? {
            id: auth.session.id.slice(0, 8) + "...",
            ip: auth.session.ip,
            userAgent: auth.session.userAgent,
            createdAt: auth.session.createdAt,
            lastActiveAt: auth.session.lastActiveAt,
          }
        : null,
      sessions: formattedSessions,
      count: formattedSessions.length,
    });
  } catch (err: any) {
    console.error("[SESSIONS GET ERROR]:", err);
    return NextResponse.json(
      { error: "Failed to fetch admin sessions" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const targetToken = searchParams.get("token");
    const revokeOthers = searchParams.get("revokeOthers") === "true";
    const currentToken = auth.session?.id || "";

    if (revokeOthers && currentToken) {
      const revokedCount = await revokeAllOtherAdminSessions(currentToken);
      return NextResponse.json({
        success: true,
        message: `Revoked ${revokedCount} other session(s). Your current session remains active.`,
      });
    }

    if (targetToken) {
      await destroyAdminSession(targetToken);
      return NextResponse.json({
        success: true,
        message: "Session successfully revoked.",
      });
    }

    return NextResponse.json({ error: "Missing token parameter or revokeOthers flag" }, { status: 400 });
  } catch (err: any) {
    console.error("[SESSIONS DELETE ERROR]:", err);
    return NextResponse.json(
      { error: "Failed to revoke session" },
      { status: 500 }
    );
  }
}

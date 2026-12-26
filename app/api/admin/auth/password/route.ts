import { NextRequest, NextResponse } from "next/server";
import {
  getStoredAdminPasswordOverride,
  revokeAllOtherAdminSessions,
  setAdminPasswordOverride,
  verifyAdminAuth,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { isSuspiciousPayload } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const stored = await getStoredAdminPasswordOverride();
  return NextResponse.json({
    success: true,
    hasDbOverride: Boolean(stored),
    updatedAt: stored?.updatedAt || null,
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword.trim() : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword.trim() : "";
    const revokeOthers = Boolean(body.revokeOthers ?? true);

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required." },
        { status: 400 }
      );
    }

    if (isSuspiciousPayload(newPassword)) {
      return NextResponse.json({ error: "Invalid password characters." }, { status: 400 });
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return NextResponse.json(
        { error: "New password must be between 6 and 128 characters." },
        { status: 400 }
      );
    }

    const currentValid = await verifyAdminPassword(currentPassword);
    if (!currentValid) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 403 }
      );
    }

    const { updatedAt } = await setAdminPasswordOverride(newPassword);

    let revokedCount = 0;
    if (revokeOthers && auth.session?.id) {
      revokedCount = await revokeAllOtherAdminSessions(auth.session.id);
    }

    return NextResponse.json({
      success: true,
      updatedAt,
      revokedCount,
      message: "Admin password updated securely in database.",
    });
  } catch (err: any) {
    console.error("[ADMIN PASSWORD CHANGE ERROR]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to update admin password" },
      { status: 500 }
    );
  }
}

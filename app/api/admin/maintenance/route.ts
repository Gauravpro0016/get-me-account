import { NextRequest, NextResponse } from "next/server";
import { getMaintenanceConfig, setMaintenanceConfig } from "@/lib/maintenance";
import { verifyAdminAuth } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const config = await getMaintenanceConfig();
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to fetch maintenance status" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const enabled = Boolean(body.enabled);
    const reason = typeof body.reason === "string" ? body.reason : undefined;

    const config = await setMaintenanceConfig(enabled, reason);

    console.log(`[MAINTENANCE] Site offline status changed to: ${enabled ? "OFFLINE (MAINTENANCE)" : "ONLINE"}`);

    return NextResponse.json({
      success: true,
      message: enabled
        ? "🚨 Website turned OFF. Storefront is in Maintenance Mode. Order creation is blocked."
        : "🟢 Website turned ON. Storefront is live and accepting orders.",
      config,
    });
  } catch (err: any) {
    console.error("[MAINTENANCE] Failed to update maintenance mode:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update maintenance mode" },
      { status: 500 }
    );
  }
}

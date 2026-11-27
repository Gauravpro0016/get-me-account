import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { mongoStore } from "@/lib/mongodb-store";
import { ATLOS_CONFIG_STORAGE_KEY, getAtlosCredentials } from "@/lib/atlos";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const creds = await getAtlosCredentials();
  return NextResponse.json({
    merchantId: creds.merchantId,
    hasApiSecret: Boolean(creds.apiSecret),
    secretSource: creds.source,
    maskedSecret: creds.apiSecret
      ? `${creds.apiSecret.slice(0, 4)}••••••••${creds.apiSecret.slice(-4)}`
      : "",
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const merchantId =
      typeof body.merchantId === "string" ? body.merchantId.trim() : "";
    const apiSecret =
      typeof body.apiSecret === "string" ? body.apiSecret.trim() : "";

    const existing =
      (await mongoStore.get<{ merchantId?: string; apiSecret?: string }>(
        ATLOS_CONFIG_STORAGE_KEY
      )) || {};

    const updated = {
      merchantId: merchantId || existing.merchantId || process.env.ATLOS_MERCHANT_ID || "ADK7QABYR0",
      apiSecret: apiSecret || existing.apiSecret || "",
      updatedAt: new Date().toISOString(),
    };

    await mongoStore.set(ATLOS_CONFIG_STORAGE_KEY, updated);

    return NextResponse.json({
      success: true,
      merchantId: updated.merchantId,
      hasApiSecret: Boolean(updated.apiSecret),
      message: "Atlos Crypto Gateway credentials saved securely in database.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save gateway config" },
      { status: 500 }
    );
  }
}

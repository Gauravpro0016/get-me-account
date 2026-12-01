import { NextRequest, NextResponse } from "next/server";
import {
  getAllOrders,
  reconcilePendingOrders,
  syncFulfilledOrdersInHistory,
} from "@/lib/fulfillment";
import { verifyAdminAuth } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

declare global {
  var _lastAdminOrderReconcileAt: number | undefined;
}

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const forceSync = searchParams.get("sync") === "1";

  try {
    // Always repair any laggy fulfilled/emailed orders immediately
    await syncFulfilledOrdersInHistory().catch(() => 0);

    // Run bounded live gateway sweep on initial load / manual refresh (throttled to 15s)
    const now = Date.now();
    const shouldReconcile =
      forceSync || !global._lastAdminOrderReconcileAt || now - global._lastAdminOrderReconcileAt > 15_000;

    let synced = false;
    if (shouldReconcile) {
      global._lastAdminOrderReconcileAt = now;
      await Promise.race([
        reconcilePendingOrders({
          maxAgeMs: 365 * 24 * 60 * 60 * 1000,
          includeExpiredAndFailed: true,
        }),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]).catch((err) => {
        console.warn("[ADMIN ORDERS] Reconcile error:", err);
      });
      synced = true;
    }

    const orders = await getAllOrders();
    return NextResponse.json(
      { orders, count: orders.length, synced },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    console.error("Failed to fetch orders:", err);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}

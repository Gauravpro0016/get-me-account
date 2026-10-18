import { NextRequest, NextResponse } from "next/server";
import { getAllOrders, reconcilePendingOrders } from "@/lib/fulfillment";
import { verifyAdminAuth } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Non-blocking auto-reconciliation sweep of any orphaned pending orders
  reconcilePendingOrders().catch((err) => {
    console.warn("[ADMIN ORDERS] Reconcile error:", err);
  });

  try {
    const orders = await getAllOrders();
    return NextResponse.json({ orders, count: orders.length });
  } catch (err) {
    console.error("Failed to fetch orders:", err);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}

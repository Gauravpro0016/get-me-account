import { NextRequest, NextResponse } from "next/server";
import { reconcilePendingOrders } from "@/lib/fulfillment";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyAdminAuth } from "@/lib/admin-auth";

export const maxDuration = 60;

/**
 * GET /api/cron/reconcile-orders
 * Automated Cron Job:
 * Sweeps pending orders from the last 2 hours and checks if any were completed
 * while the customer's browser window was closed or cut.
 * If paid, fulfills the order and automatically emails the credentials.
 */
export async function GET(req: NextRequest) {
  // Rate Limit: Max 6 executions per 5 minutes
  const rateCheck = await checkRateLimit(req, {
    prefix: "cron-reconcile",
    limit: 6,
    windowSeconds: 300,
  });
  if (!rateCheck.allowed) {
    return NextResponse.json({ error: "Too many cron invocations" }, { status: 429 });
  }

  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";

  if (cronSecret) {
    if (authHeader !== `Bearer ${cronSecret}` && !isVercelCron) {
      return NextResponse.json({ error: "Unauthorized cron request" }, { status: 401 });
    }
  } else if (!isVercelCron) {
    // If no CRON_SECRET configured and not Vercel internal cron, require admin auth
    const auth = await verifyAdminAuth(req);
    if (!auth.authenticated) {
      return NextResponse.json(
        { error: "Unauthorized. Configure CRON_SECRET or log in as admin." },
        { status: 401 }
      );
    }
  }

  try {
    const result = await reconcilePendingOrders();
    console.log(`[CRON] Reconciled pending orders: checked ${result.checked}, fulfilled ${result.fulfilled}`);
    return NextResponse.json({
      status: "success",
      checked: result.checked,
      fulfilled: result.fulfilled,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("[CRON] Reconcile error:", err);
    return NextResponse.json(
      { error: "Cron execution failed", message: err?.message },
      { status: 500 }
    );
  }
}

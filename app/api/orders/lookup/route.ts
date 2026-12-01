import { NextRequest, NextResponse } from "next/server";
import {
  getOrderById,
  getOrdersByEmail,
  reconcileSingleOrderLive,
  getAllOrders,
} from "@/lib/fulfillment";
import { fetchAtlosOrderMatchMap, verifyWithAtlosGateway } from "@/lib/atlos";
import { APP_CONFIG } from "@/lib/config";
import { checkRateLimit } from "@/lib/rate-limit";
import { isSuspiciousPayload } from "@/lib/sanitize";
import { describeMongoError } from "@/lib/mongodb-client";

export const dynamic = "force-dynamic";

function isCryptoCandidateOrder(o: any): boolean {
  return (
    o.paymentMethod === "crypto" ||
    o.paymentMethod === "crypto_atlos" ||
    o.orderId?.startsWith("ORD-CR-") ||
    o.orderId?.startsWith("crypto_") ||
    o.productId === "crypto" ||
    Boolean(o.utr && (o.utr.startsWith("CRYPTO:") || o.utr.startsWith("0x")))
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = (
    searchParams.get("query") ||
    searchParams.get("orderId") ||
    searchParams.get("order_id") ||
    searchParams.get("email") ||
    ""
  ).trim();

  if (!query) {
    return NextResponse.json(
      { error: "Please enter an Order ID or Email address to search." },
      { status: 400 }
    );
  }

  if (isSuspiciousPayload(query) || query.length > 255) {
    return NextResponse.json({ error: "Invalid search query." }, { status: 400 });
  }

  const isEmailQuery = query.includes("@");

  try {
    const [rate, lookupResult] = await Promise.all([
      checkRateLimit(req, { prefix: "order-lookup", limit: 40, windowSeconds: 60 }),
      isEmailQuery ? getOrdersByEmail(query) : reconcileSingleOrderLive(query).then((o) => o || getOrderById(query)),
    ]);

    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many search requests. Please wait a minute." },
        { status: 429 }
      );
    }

    if (isEmailQuery) {
      let orders = Array.isArray(lookupResult) ? lookupResult : [];

      // Live-sync unresolved orders (including older pending/expired/failed crypto & UPI orders)
      const unresolved = orders.filter(
        (o) =>
          o.status === "pending" ||
          o.status === "underpaid" ||
          o.status === "expired" ||
          o.status === "failed" ||
          (o.status === "confirmed" && (!o.emailSentAt || o.emailStatus === "failed"))
      );

      if (unresolved.length > 0) {
        const hasCrypto = unresolved.some(isCryptoCandidateOrder);
        const atlosMap = hasCrypto
          ? await fetchAtlosOrderMatchMap().catch(() => undefined)
          : undefined;
        // Reconcile all crypto orders (shares 1 Atlos call) + up to 5 most recent non-crypto orders
        const toReconcile = unresolved
          .filter((o, idx) => isCryptoCandidateOrder(o) || idx < 5)
          .slice(0, 15);
        await Promise.allSettled(
          toReconcile.map((o) => reconcileSingleOrderLive(o.orderId, atlosMap))
        );
        orders = await getOrdersByEmail(query);
      }

      return NextResponse.json(
        {
          type: "email",
          query,
          count: orders.length,
          orders: orders.map((o) => sanitizeOrderForCustomer(o, true)),
        },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      );
    }

    let order = !Array.isArray(lookupResult) ? lookupResult : null;

    // Fallback 1: check Atlos directly if an old Order ID or Blockchain TxHash isn't in local DB
    if (!order) {
      const cleanRef = query.replace(/^CRYPTO:/i, "").trim();
      const looksLikeHash =
        /^0x[a-fA-F0-9]{64}$/.test(cleanRef) ||
        /^[a-fA-F0-9]{64}$/.test(cleanRef) ||
        /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(cleanRef);

      if (looksLikeHash || query.toUpperCase().startsWith("ORD-CR-") || query.toLowerCase().startsWith("crypto_")) {
        const atlosDirect = await verifyWithAtlosGateway({
          orderId: looksLikeHash ? undefined : query,
          txHash: looksLikeHash ? cleanRef : undefined,
        }).catch(() => null);

        if (atlosDirect && (atlosDirect.state === "confirmed" || atlosDirect.state === "mempool")) {
          // If Atlos returned an OrderId that exists in our history/DB, reconcile that order cleanly
          if (atlosDirect.orderId) {
            const matchedLocal = await reconcileSingleOrderLive(atlosDirect.orderId).catch(() => null);
            if (matchedLocal) {
              order = matchedLocal;
            }
          }

          if (!order) {
            const inrRate = APP_CONFIG.inrToUsdRate || 0.0118;
            const usd = atlosDirect.amount || 0;
            const approxInr = usd > 0 ? Math.max(1, Math.round(usd / inrRate)) : 0;
            const gatewayOrder = {
              orderId: atlosDirect.orderId || query,
              email: "Verified on Atlos Gateway",
              amount: approxInr,
              expectedAmount: approxInr,
              paidAmount: atlosDirect.state === "confirmed" ? approxInr : 0,
              remainingAmount: 0,
              expectedUsd: usd,
              paidUsd: atlosDirect.state === "confirmed" ? usd : 0,
              remainingUsd: 0,
              quantity: 1,
              productName: "Crypto Order (Atlos Matched)",
              status: atlosDirect.state === "confirmed" ? "confirmed" : "pending",
              createdAt: atlosDirect.timeSent || new Date().toISOString(),
              confirmedAt: atlosDirect.state === "confirmed" ? atlosDirect.timeSent : undefined,
              utr: atlosDirect.txid ? `CRYPTO:${atlosDirect.txid}` : undefined,
              paymentMethod: "crypto",
              emailStatus: "pending",
              gatewayVerifiedOnly: true,
            };

            return NextResponse.json(
              {
                type: "order",
                query,
                order: sanitizeOrderForCustomer(gatewayOrder, false),
              },
              { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
            );
          }
        }
      } else {
        // Also search history by UTR substring / exact match
        const all = await getAllOrders();
        const byRef = all.find(
          (o) =>
            o.utr &&
            (o.utr.toLowerCase() === query.toLowerCase() ||
              o.utr.replace(/^CRYPTO:/i, "").toLowerCase() === cleanRef.toLowerCase())
        );
        if (byRef) {
          order = (await reconcileSingleOrderLive(byRef.orderId)) || byRef;
        }
      }
    }

    if (!order) {
      return NextResponse.json(
        {
          error: `No order found with ID "${query}". Please check your order ID or try searching by email.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        type: "order",
        query,
        order: sanitizeOrderForCustomer(order, false),
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    const detailed = describeMongoError(err);
    console.error("[ORDER LOOKUP ERROR]:", detailed);
    const isDbError =
      detailed.includes("SSL") ||
      detailed.includes("Mongo") ||
      detailed.includes("ECONNREFUSED") ||
      detailed.includes("MONGODB_URI");
    return NextResponse.json(
      {
        error: isDbError
          ? "Database connection failed in production. Please check MongoDB Atlas Network Access (0.0.0.0/0) and MONGODB_URI."
          : "Failed to look up order. Please try again shortly.",
      },
      { status: isDbError ? 503 : 500 }
    );
  }
}

function sanitizeOrderForCustomer(order: any, isEmailLookup: boolean = false) {
  return {
    orderId: order.orderId,
    email: order.email,
    amount: order.amount,
    expectedAmount: order.expectedAmount ?? order.amount,
    paidAmount: order.paidAmount ?? (order.status === "confirmed" ? order.amount : 0),
    remainingAmount: order.remainingAmount ?? 0,
    expectedUsd: order.expectedUsd,
    paidUsd: order.paidUsd,
    remainingUsd: order.remainingUsd,
    parentOrderId: order.parentOrderId,
    quantity: order.quantity || 1,
    productId: order.productId,
    productName: order.productName,
    cartItems: order.cartItems,
    status: order.status,
    createdAt: order.createdAt,
    confirmedAt: order.confirmedAt,
    utr: order.utr,
    paymentMethod: order.paymentMethod,
    isEmailLookup,
    gatewayVerifiedOnly: Boolean(order.gatewayVerifiedOnly),
    deliveredCredentials:
      !isEmailLookup && order.status === "confirmed"
        ? order.deliveredCredentials || (order.deliveredCredential ? [order.deliveredCredential] : [])
        : [],
    emailStatus: order.emailStatus,
    emailSentAt: order.emailSentAt,
    emailOpened: order.emailOpened,
  };
}

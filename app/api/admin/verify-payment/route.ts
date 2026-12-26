import { NextRequest, NextResponse } from "next/server";
import {
  checkFamGatewayOrderStatus,
  EMAIL_TRACK_KEY,
  FULFILLED_KEY,
  getAllOrders,
  getFulfilledCredentials,
  getOrder,
  isAlreadySent,
  mongoStore,
  ORDER_KEY,
  reconcileSingleOrderLive,
  SENT_KEY,
  settleOrderPayment,
} from "@/lib/fulfillment";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { verifyWithAtlosGateway } from "@/lib/atlos";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const query = typeof body.query === "string" ? body.query.trim() : "";
    const requestedGateway = typeof body.gateway === "string" ? body.gateway.trim().toLowerCase() : "auto";
    const autoFulfill = Boolean(body.fulfill);
    const emailOverride = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!query) {
      return NextResponse.json(
        { error: "Please enter an Order ID, Blockchain TxID (Hash), or UPI UTR." },
        { status: 400 }
      );
    }

    const cleanQuery = query.replace(/^CRYPTO:/i, "").trim();

    // 1. Search MongoDB database across orders_history + individual order/meta/email/fulfilled keys
    const history = await getAllOrders();
    let matchedOrder = history.find(
      (o) =>
        o.orderId.toLowerCase() === cleanQuery.toLowerCase() ||
        (o.utr && o.utr.toLowerCase() === query.toLowerCase()) ||
        (o.utr && o.utr.replace(/^CRYPTO:/i, "").toLowerCase() === cleanQuery.toLowerCase())
    );

    const lookupId = matchedOrder?.orderId || cleanQuery;
    const [orderData, orderMeta, emailTrack, sentFlag, fulfilledRaw] = await Promise.all([
      getOrder(lookupId),
      mongoStore.hgetall<Record<string, string>>(`order_meta:${lookupId}`).catch(() => null),
      mongoStore.hgetall<Record<string, string>>(EMAIL_TRACK_KEY(lookupId)).catch(() => null),
      mongoStore.get(SENT_KEY(lookupId)).catch(() => null),
      mongoStore.get(FULFILLED_KEY(lookupId)).catch(() => null),
    ]);

    const looksLikeHash =
      /^0x[a-fA-F0-9]{64}$/.test(cleanQuery) ||
      /^[a-fA-F0-9]{64}$/.test(cleanQuery) ||
      /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(cleanQuery);

    const isCrypto =
      requestedGateway === "crypto" ||
      (requestedGateway !== "upi" &&
        (looksLikeHash ||
          lookupId.startsWith("ORD-CR-") ||
          lookupId.startsWith("crypto_") ||
          matchedOrder?.paymentMethod === "crypto" ||
          matchedOrder?.productId === "crypto" ||
          Boolean(matchedOrder?.utr && matchedOrder.utr.startsWith("CRYPTO:"))));

    let isPaid = false;
    let paymentStatus: "confirmed" | "pending" | "mempool_detected" | "underpaid" | "not_found" =
      matchedOrder?.status === "confirmed"
        ? "confirmed"
        : matchedOrder?.status === "underpaid"
          ? "underpaid"
          : "pending";
    let detectedTxid: string | undefined = matchedOrder?.utr?.startsWith("CRYPTO:")
      ? matchedOrder.utr.replace(/^CRYPTO:/i, "")
      : undefined;
    let detectedUtr: string | undefined =
      matchedOrder?.utr && !matchedOrder.utr.startsWith("CRYPTO:") ? matchedOrder.utr : undefined;
    let detectedAmount: number | undefined = matchedOrder?.paidAmount ?? matchedOrder?.amount;
    let gatewayDetails: any = null;

    // 2. Check live gateway (Atlos or FamGateway)
    if (isCrypto) {
      const potentialHash = looksLikeHash
        ? cleanQuery
        : matchedOrder?.utr?.replace(/^CRYPTO:/i, "");

      const atlosCheck = await verifyWithAtlosGateway({
        orderId: matchedOrder ? matchedOrder.orderId : potentialHash ? undefined : lookupId,
        txHash: potentialHash || undefined,
      });

      if (atlosCheck.state === "confirmed") {
        isPaid = true;
        paymentStatus = "confirmed";
        detectedTxid = atlosCheck.txid || potentialHash;
        detectedAmount = atlosCheck.amount;
        gatewayDetails = { checkType: "atlos_verified", ...atlosCheck };

        // If matched via TxID on Atlos and not matched locally yet, resolve local order by Atlos OrderId
        if (!matchedOrder && atlosCheck.orderId) {
          const byAtlosId = history.find(
            (o) => o.orderId.toLowerCase() === atlosCheck.orderId!.toLowerCase()
          );
          if (byAtlosId) {
            matchedOrder = byAtlosId;
          } else {
            const ordFromKey = await mongoStore.get(ORDER_KEY(atlosCheck.orderId)).catch(() => null);
            if (ordFromKey) {
              await reconcileSingleOrderLive(atlosCheck.orderId).catch(() => null);
            }
          }
        }
      } else if (atlosCheck.state === "mempool") {
        paymentStatus = "mempool_detected";
        gatewayDetails = { checkType: "atlos_mempool", ...atlosCheck };
      } else {
        gatewayDetails = { checkType: "atlos_not_found", ...atlosCheck };
      }
    } else {
      const fgCheck = await checkFamGatewayOrderStatus(lookupId);
      if (fgCheck.status === "success") {
        isPaid = true;
        paymentStatus = "confirmed";
        detectedUtr = fgCheck.utr;
        detectedAmount = fgCheck.amount;
        gatewayDetails = { checkType: "famgateway", ...fgCheck };
      } else {
        if (!matchedOrder && !orderData) {
          paymentStatus = "not_found";
        } else if (fgCheck.status === "expired" && matchedOrder?.status !== "confirmed") {
          paymentStatus = "not_found";
        }
        gatewayDetails = { checkType: "famgateway", ...fgCheck };
      }
    }

    const effectiveOrderId = matchedOrder?.orderId || gatewayDetails?.orderId || lookupId;
    const alreadyFulfilled =
      matchedOrder?.status === "confirmed" ||
      Boolean(sentFlag) ||
      Boolean(fulfilledRaw) ||
      (await isAlreadySent(effectiveOrderId));

    const existingCredentials = alreadyFulfilled
      ? await getFulfilledCredentials(effectiveOrderId)
      : matchedOrder?.deliveredCredentials || null;

    if (alreadyFulfilled && matchedOrder?.status !== "confirmed") {
      await reconcileSingleOrderLive(effectiveOrderId).catch(() => null);
    }

    // Optional 1-click fulfillment or settlement
    let fulfillmentResult = null;
    if (autoFulfill && isPaid && !alreadyFulfilled) {
      const targetEmail =
        emailOverride ||
        matchedOrder?.email ||
        orderData?.email ||
        orderMeta?.email ||
        "";

      if (targetEmail) {
        fulfillmentResult = await settleOrderPayment({
          orderId: effectiveOrderId,
          email: targetEmail,
          method: isCrypto ? "crypto" : "upi",
          paidInr: !isCrypto ? detectedAmount : undefined,
          paidUsd: isCrypto ? detectedAmount : undefined,
          utr: detectedTxid ? `CRYPTO:${detectedTxid}` : detectedUtr || matchedOrder?.utr,
          senderName: matchedOrder?.senderName,
        });
      }
    }

    return NextResponse.json({
      success: true,
      query,
      resolvedOrderId: effectiveOrderId,
      gateway: isCrypto ? "crypto" : "upi",
      status: paymentStatus,
      isPaid: isPaid || matchedOrder?.status === "confirmed" || alreadyFulfilled,
      alreadyFulfilled,
      existingCredentials,
      fulfillmentResult,
      detectedTxid,
      detectedUtr,
      detectedAmount,
      databaseFound: Boolean(matchedOrder || orderData || orderMeta || fulfilledRaw),
      matchedOrder: matchedOrder || null,
      orderData: orderData || null,
      orderMeta: orderMeta || null,
      emailTrack: emailTrack || null,
      gatewayDetails,
    });
  } catch (err: any) {
    console.error("Admin verify-payment error:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error during payment verification." },
      { status: 500 }
    );
  }
}

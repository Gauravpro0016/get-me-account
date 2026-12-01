import { NextRequest, NextResponse } from "next/server";
import {
  fulfillOrder,
  getFulfilledCredentials,
  getOrder,
  isAlreadySent,
  checkFamGatewayOrderStatus,
  checkAtlosOrderStatus,
  settleOrderPayment,
} from "@/lib/fulfillment";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { releaseStockLock, triggerBackgroundStockScan } from "@/lib/stock-locks";

export const maxDuration = 45;

async function handleOrderConfirmation(orderId: string, emailParam?: string, methodParam?: string) {
  try {
    if (await isStorefrontOffline()) {
      return NextResponse.json(
        { error: "Storefront is currently offline for maintenance. Please check back shortly." },
        { status: 503 }
      );
    }

    if (isSuspiciousPayload(orderId) || isSuspiciousPayload(emailParam)) {
      return NextResponse.json(
        { error: "Invalid parameters. HTML and script characters are forbidden." },
        { status: 400 }
      );
    }

    const cleanOrderId = sanitizeText(orderId, 80);
    const providedEmail = emailParam ? sanitizeText(emailParam.trim().toLowerCase(), 120) : "";
    const orderData = await getOrder(cleanOrderId);
    const orderEmail = orderData?.email ? orderData.email.trim().toLowerCase() : "";

    // Check if already fulfilled (including auto-healing missing email if needed)
    const alreadySent = await isAlreadySent(cleanOrderId);
    if (alreadySent) {
      if (orderEmail && (!providedEmail || orderEmail !== providedEmail)) {
        return NextResponse.json({
          status: "confirmed",
          already_sent: true,
          message: "Order is confirmed and credentials have been dispatched to the registered customer email.",
        });
      }

      const fulfillRes = await fulfillOrder({
        orderId: cleanOrderId,
        email: orderEmail || providedEmail,
        amount: orderData?.amount,
        quantity: orderData?.quantity,
        productId: orderData?.productId,
        productName: orderData?.productName,
        cartItems: orderData?.cartItems,
      });

      const credentialsList = fulfillRes.credentials || (await getFulfilledCredentials(cleanOrderId));
      if (credentialsList && credentialsList.length > 0) {
        return NextResponse.json({
          status: "confirmed",
          already_sent: true,
          credential: credentialsList[0] || undefined,
          credentials: credentialsList,
        });
      }
    }

    const email = orderEmail || providedEmail;
    const isCrypto =
      methodParam === "crypto" ||
      cleanOrderId.startsWith("ORD-CR-") ||
      cleanOrderId.startsWith("crypto_");

    if (isCrypto) {
      const atlosStatus = await checkAtlosOrderStatus(cleanOrderId);

      if (atlosStatus.status === "success") {
        if (!email && !orderData?.parentOrderId) {
          return NextResponse.json(
            { error: "Crypto payment confirmed, but no delivery email is linked to this order." },
            { status: 400 }
          );
        }

        const settlement = await settleOrderPayment({
          orderId: cleanOrderId,
          email,
          method: "crypto",
          paidUsd: atlosStatus.amount,
          utr: atlosStatus.txid ? `CRYPTO:${atlosStatus.txid}` : undefined,
        });

        if (settlement.outcome === "underpaid") {
          return NextResponse.json({
            status: "underpaid",
            underpaid: true,
            orderId: settlement.orderId,
            expectedAmount: settlement.expectedAmount,
            paidAmount: settlement.paidAmount,
            remainingAmount: settlement.remainingAmount,
            expectedUsd: settlement.expectedUsd,
            paidUsd: settlement.paidUsd,
            remainingUsd: settlement.remainingUsd,
            message: settlement.error,
          });
        }

        if (settlement.outcome === "error") {
          return NextResponse.json(
            { error: "Payment received, but credentials are currently out of stock. Support notified." },
            { status: 503 }
          );
        }

        return NextResponse.json({
          status: "confirmed",
          orderId: settlement.orderId,
          credential: settlement.credential || undefined,
          credentials: settlement.credentials || [],
          utr: atlosStatus.txid,
        });
      }

      if (atlosStatus.status === "mempool_detected") {
        return NextResponse.json({
          status: "mempool_detected",
          message: "Transaction detected in mempool! Confirming on blockchain...",
        });
      }

      return NextResponse.json({ status: "pending" });
    }

    // UPI Order Check with FamGateway
    const fgStatus = await checkFamGatewayOrderStatus(cleanOrderId);

    if (fgStatus.status === "success") {
      if (!email && !orderData?.parentOrderId) {
        return NextResponse.json(
          { error: "Payment confirmed on FamGateway, but no email is linked to this order." },
          { status: 400 }
        );
      }

      const settlement = await settleOrderPayment({
        orderId: cleanOrderId,
        email,
        method: "upi",
        paidInr: fgStatus.amount,
        utr: fgStatus.utr,
        senderName: fgStatus.senderName,
      });

      if (settlement.outcome === "underpaid") {
        return NextResponse.json({
          status: "underpaid",
          underpaid: true,
          orderId: settlement.orderId,
          expectedAmount: settlement.expectedAmount,
          paidAmount: settlement.paidAmount,
          remainingAmount: settlement.remainingAmount,
          expectedUsd: settlement.expectedUsd,
          paidUsd: settlement.paidUsd,
          remainingUsd: settlement.remainingUsd,
          message: settlement.error,
        });
      }

      if (settlement.outcome === "error") {
        return NextResponse.json(
          { error: "Payment received, but credentials are currently out of stock. Support notified." },
          { status: 503 }
        );
      }

      return NextResponse.json({
        status: "confirmed",
        orderId: settlement.orderId,
        credential: settlement.credential || undefined,
        credentials: settlement.credentials || [],
        utr: fgStatus.utr,
      });
    }

    if (fgStatus.status === "expired") {
      await releaseStockLock(cleanOrderId);
      return NextResponse.json({
        status: "failed",
        reason: "UPI payment window expired (5 minutes). If you already paid, check Track Order to sync your status.",
      });
    }

    triggerBackgroundStockScan();
    return NextResponse.json({ status: "pending" });
  } catch (err: any) {
    console.error("handleOrderConfirmation error:", err);
    return NextResponse.json({ error: "Internal server error during payment verification" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const orderId = ((body.orderId || body.order_id) as string)?.trim();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : undefined;
    const method = typeof body.method === "string" ? body.method.trim().toLowerCase() : undefined;

    if (!orderId) {
      return NextResponse.json({ error: "orderId is required" }, { status: 400 });
    }

    return handleOrderConfirmation(orderId, email, method);
  } catch (err) {
    console.error("POST /api/confirm-payment error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const orderId = (url.searchParams.get("orderId") || url.searchParams.get("order_id"))?.trim();
    const email = url.searchParams.get("email")?.trim().toLowerCase();
    const method = url.searchParams.get("method")?.trim().toLowerCase();

    if (!orderId) {
      return NextResponse.json({ error: "orderId is required" }, { status: 400 });
    }

    return handleOrderConfirmation(orderId, email, method);
  } catch (err: any) {
    console.error("GET /api/confirm-payment error:", err);
    return NextResponse.json({ error: "Internal server error during payment verification" }, { status: 500 });
  }
}

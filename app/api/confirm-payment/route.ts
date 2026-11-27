import { NextRequest, NextResponse } from "next/server";
import {
  fulfillOrder,
  getFulfilledCredential,
  getFulfilledCredentials,
  getOrder,
  isAlreadySent,
  checkFamGatewayOrderStatus,
  checkAtlosOrderStatus,
} from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { releaseStockLock, triggerBackgroundStockScan } from "@/lib/stock-locks";

export const maxDuration = 45;

/**
 * Shared order confirmation pipeline for both GET and POST requests.
 */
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

    // 1. Check if already fulfilled (e.g. processed via Webhook earlier)
    const alreadySent = await isAlreadySent(cleanOrderId);
    if (alreadySent) {
      // Security check: If order has an email on file, strictly verify providedEmail matches
      if (orderEmail && (!providedEmail || orderEmail !== providedEmail)) {
        return NextResponse.json({
          status: "confirmed",
          already_sent: true,
          message: "Order is confirmed and credentials have been dispatched to the registered customer email.",
        });
      }

      const credentialsList = await getFulfilledCredentials(cleanOrderId);
      if (credentialsList && credentialsList.length > 0) {
        const credential = credentialsList[0] || null;
        return NextResponse.json({
          status: "confirmed",
          already_sent: true,
          credential: credential || undefined,
          credentials: credentialsList,
        });
      }
    }

    let email = orderEmail || providedEmail;

    const isCrypto =
      methodParam === "crypto" ||
      cleanOrderId.startsWith("ORD-CR-") ||
      cleanOrderId.startsWith("crypto_");

    // 2. Crypto Order Check with Atlos Gateway
    if (isCrypto) {
      const atlosStatus = await checkAtlosOrderStatus(cleanOrderId);

      if (atlosStatus.status === "success") {
        if (!email) {
          return NextResponse.json(
            { error: "Crypto payment confirmed, but no delivery email is linked to this order." },
            { status: 400 }
          );
        }

        const inrRate = APP_CONFIG.inrToUsdRate || 0.0118;
        const convertedInr = atlosStatus.amount ? Number((atlosStatus.amount / inrRate).toFixed(0)) : APP_CONFIG.price;

        const result = await fulfillOrder({
          orderId: cleanOrderId,
          email,
          utr: atlosStatus.txid ? `CRYPTO:${atlosStatus.txid}` : undefined,
          amount: orderData?.amount || convertedInr,
          quantity: orderData?.quantity || 1,
          productId: orderData?.productId,
          productName: orderData?.productName,
          cartItems: orderData?.cartItems,
        });

        if (!result.success && result.error) {
          return NextResponse.json(
            { error: "Payment received, but credentials are currently out of stock. Support notified." },
            { status: 503 }
          );
        }

        return NextResponse.json({
          status: "confirmed",
          credential: result.credential || undefined,
          credentials: result.credentials || (result.credential ? [result.credential] : []),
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

    // 3. UPI Order Check with FamGateway
    const fgStatus = await checkFamGatewayOrderStatus(cleanOrderId);

    if (fgStatus.status === "success") {
      if (!email) {
        return NextResponse.json(
          { error: "Payment confirmed on FamGateway, but no email is linked to this order." },
          { status: 400 }
        );
      }

      // Fulfill order, claim credentials, send email
      const result = await fulfillOrder({
        orderId: cleanOrderId,
        email,
        utr: fgStatus.utr,
        senderName: fgStatus.senderName,
        amount: orderData?.amount || fgStatus.amount || APP_CONFIG.price,
        quantity: orderData?.quantity || 1,
        productId: orderData?.productId,
        productName: orderData?.productName,
        cartItems: orderData?.cartItems,
      });

      if (!result.success && result.error) {
        return NextResponse.json(
          { error: "Payment received, but credentials are currently out of stock. Support notified." },
          { status: 503 }
        );
      }

      return NextResponse.json({
        status: "confirmed",
        credential: result.credential || undefined,
        credentials: result.credentials || (result.credential ? [result.credential] : []),
        utr: fgStatus.utr,
      });
    }

    if (fgStatus.status === "expired") {
      await releaseStockLock(cleanOrderId);
      return NextResponse.json({
        status: "failed",
        reason: "UPI payment window expired (5 minutes). Please start a new payment.",
      });
    }

    // Trigger non-blocking background scan to clear any stale locks across the store
    triggerBackgroundStockScan();

    // Still pending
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

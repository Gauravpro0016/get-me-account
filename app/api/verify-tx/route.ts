import { NextRequest, NextResponse } from "next/server";
import {
  settleOrderPayment,
  getFulfilledCredentials,
  getOrder,
  isAlreadySent,
  checkFamGatewayOrderStatus,
  checkAtlosOrderStatus,
  mongoStore,
  ORDERS_HISTORY_KEY,
  StoredOrder,
} from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyWithAtlosGateway } from "@/lib/atlos";

export const maxDuration = 45;

export async function POST(req: NextRequest) {
  try {
    // 0. Maintenance Mode Check
    if (await isStorefrontOffline()) {
      return NextResponse.json(
        { error: "Storefront is currently offline for maintenance. Please check back shortly." },
        { status: 503 }
      );
    }

    // Rate Limiting: Max 10 attempts per minute per IP
    const rateCheck = await checkRateLimit(req, {
      prefix: "verify-tx",
      limit: 10,
      windowSeconds: 60,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many verification requests. Please wait a minute before retrying." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));

    // Security check: Reject malicious XSS payloads
    if (
      isSuspiciousPayload(body.email) ||
      isSuspiciousPayload(body.txHash) ||
      isSuspiciousPayload(body.orderId)
    ) {
      return NextResponse.json(
        { error: "Invalid parameters. HTML and script characters are prohibited." },
        { status: 400 }
      );
    }

    const email =
      typeof body.email === "string" ? sanitizeText(body.email.trim().toLowerCase(), 120) : "";
    const queryId =
      typeof body.txHash === "string"
        ? sanitizeText(body.txHash.trim(), 120)
        : typeof body.orderId === "string"
        ? sanitizeText(body.orderId.trim(), 80)
        : "";

    console.log("POST /api/verify-tx received:", { email, queryId });

    if (!email || !queryId) {
      return NextResponse.json(
        { error: "Both email and Order ID / UPI UTR are required" },
        { status: 400 }
      );
    }

    // 1. Check if queryId matches directly as fulfilled orderId
    if (await isAlreadySent(queryId)) {
      const orderData = await getOrder(queryId);
      // Ensure email matches to prevent unauthorized credential snooping
      if (orderData?.email && email && orderData.email.toLowerCase() !== email.toLowerCase()) {
        return NextResponse.json(
          { error: "Email does not match this Order ID." },
          { status: 403 }
        );
      }

      const creds = await getFulfilledCredentials(queryId);
      return NextResponse.json({
        status: "confirmed",
        already_sent: true,
        credential: creds[0] || undefined,
        credentials: creds,
      });
    }

    // 2. Check if queryId is a 12-digit UTR in orders history
    const history = (await mongoStore.get<StoredOrder[]>(ORDERS_HISTORY_KEY)) ?? [];
    const matchedByUtr = history.find(
      (o) => (o.utr && o.utr.trim() === queryId) || o.orderId === queryId
    );

    if (matchedByUtr && matchedByUtr.status === "confirmed") {
      if (matchedByUtr.email && email && matchedByUtr.email.toLowerCase() !== email.toLowerCase()) {
        return NextResponse.json(
          { error: "Email does not match this Order ID / Transaction Reference." },
          { status: 403 }
        );
      }

      const creds = matchedByUtr.deliveredCredentials || (matchedByUtr.deliveredCredential ? [matchedByUtr.deliveredCredential] : []);
      if (creds.length > 0) {
        return NextResponse.json({
          status: "confirmed",
          already_sent: true,
          credential: creds[0],
          credentials: creds,
          utr: matchedByUtr.utr,
        });
      }
    }

    const targetOrderId = matchedByUtr?.orderId || queryId;
    const isCrypto =
      targetOrderId.startsWith("ORD-CR-") ||
      targetOrderId.startsWith("crypto_") ||
      queryId.startsWith("0x") ||
      queryId.startsWith("CRYPTO:") ||
      matchedByUtr?.paymentMethod === "crypto" ||
      matchedByUtr?.productId === "crypto";

    // 3. Check Crypto Gateway (Atlos) if crypto order or blockchain hash
    if (isCrypto) {
      const hasHash = queryId.startsWith("0x") || queryId.length >= 64;
      const cleanHash = hasHash ? queryId.replace(/^CRYPTO:/i, "").trim() : undefined;
      const cryptoCheck = await verifyWithAtlosGateway({
        orderId: targetOrderId,
        txHash: cleanHash,
      });
      const isCryptoPaid = cryptoCheck.state === "confirmed";
      const cryptoTxid = cryptoCheck.txid || cleanHash;

      if (isCryptoPaid) {
        const finalUtr = cryptoTxid ? `CRYPTO:${cryptoTxid}` : matchedByUtr?.utr || `CRYPTO:${queryId}`;

        const settlement = await settleOrderPayment({
          orderId: targetOrderId,
          email,
          method: "crypto",
          paidUsd: cryptoCheck.amount,
          utr: finalUtr,
          senderName: "Crypto Customer",
        });

        if (settlement.outcome === "underpaid") {
          return NextResponse.json({
            status: "underpaid",
            underpaid: true,
            gateway: "crypto",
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

        const creds = settlement.credentials || (settlement.credential ? [settlement.credential] : []);

        return NextResponse.json({
          status: "confirmed",
          gateway: "crypto",
          credential: creds[0] || undefined,
          credentials: creds,
          utr: finalUtr,
        });
      }

      return NextResponse.json({
        status: "pending",
        gateway: "crypto",
        message:
          "Cryptocurrency payment not yet confirmed on blockchain/Atlos. Please allow 1-2 minutes for network block confirmation.",
      });
    }

    // 4. Check FamGateway UPI status
    const fgStatus = await checkFamGatewayOrderStatus(targetOrderId);

    if (fgStatus.status === "success") {
      const finalUtr = fgStatus.utr || (matchedByUtr?.utr) || (/^\d{12}$/.test(queryId) ? queryId : undefined);

      const settlement = await settleOrderPayment({
        orderId: targetOrderId,
        email,
        method: "upi",
        paidInr: fgStatus.amount,
        utr: finalUtr,
        senderName: fgStatus.senderName || matchedByUtr?.senderName,
      });

      if (settlement.outcome === "underpaid") {
        return NextResponse.json({
          status: "underpaid",
          underpaid: true,
          gateway: "upi",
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

      const creds = settlement.credentials || (settlement.credential ? [settlement.credential] : []);

      return NextResponse.json({
        status: "confirmed",
        gateway: "upi",
        credential: creds[0] || undefined,
        credentials: creds,
        utr: finalUtr,
      });
    }

    return NextResponse.json({
      status: "pending",
      gateway: "upi",
      message:
        "Payment not yet confirmed on FamGateway. Please allow 1-2 minutes for bank receipt detection or check your Order ID.",
    });
  } catch (err) {
    console.error("verify-tx error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

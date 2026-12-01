import { NextRequest, NextResponse } from "next/server";
import {
  recordNewOrder,
  mongoStore,
  sendOrderInitiatedEmail,
  calculateAuthoritativeAmount,
  getOrderById,
} from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getAtlosCredentials } from "@/lib/atlos";
import { acquireStockLock, extendStockLock, normalizeLockItems } from "@/lib/stock-locks";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    if (await isStorefrontOffline()) {
      return NextResponse.json(
        { error: "Storefront is currently offline for maintenance. Please check back shortly." },
        { status: 503 }
      );
    }

    const rateCheck = await checkRateLimit(req, {
      prefix: "create-order-crypto",
      limit: 12,
      windowSeconds: 60,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many orders initiated. Please wait a minute before creating a new order." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));

    const captchaCheck = await verifyTurnstileToken(body.turnstileToken, getClientIp(req));
    if (!captchaCheck.success) {
      return NextResponse.json(
        { error: captchaCheck.error || "Please complete the Cloudflare security check." },
        { status: 400 }
      );
    }

    if (
      isSuspiciousPayload(body.email) ||
      isSuspiciousPayload(body.couponCode) ||
      isSuspiciousPayload(body.productId) ||
      isSuspiciousPayload(body.productName)
    ) {
      console.warn("[SECURITY] Blocked suspicious XSS payload in crypto create-order:", body);
      return NextResponse.json(
        { error: "Invalid input. Script tags and HTML characters are prohibited." },
        { status: 400 }
      );
    }

    const email = typeof body.email === "string" ? sanitizeText(body.email.trim().toLowerCase(), 120) : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "A valid email address is required to receive your crypto order receipt & keys." },
        { status: 400 }
      );
    }

    const rawQty = Number(body.quantity);
    const quantity = Math.max(1, Math.min(100, Number.isInteger(rawQty) && rawQty > 0 ? rawQty : 1));

    const productId = typeof body.productId === "string" ? sanitizeText(body.productId.trim(), 80) : undefined;
    const productName = typeof body.productName === "string" ? sanitizeText(body.productName.trim(), 120) : undefined;
    const cartItems = Array.isArray(body.cartItems) ? body.cartItems : undefined;
    const couponCode = typeof body.couponCode === "string" ? sanitizeText(body.couponCode.trim().toUpperCase(), 30) : undefined;
    const parentOrderId =
      typeof body.parentOrderId === "string" ? sanitizeText(body.parentOrderId.trim(), 80) : undefined;

    const orderId = `ORD-CR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    let amountInr = 0;
    let discountAmount = 0;
    let appliedCoupon: string | undefined = couponCode;
    let resolvedProductName = productName;

    if (parentOrderId) {
      const parentOrd = await getOrderById(parentOrderId);
      if (!parentOrd || parentOrd.status !== "underpaid") {
        return NextResponse.json(
          { error: "Parent order is not awaiting a balance top-up payment." },
          { status: 400 }
        );
      }
      const expected = parentOrd.expectedAmount || parentOrd.amount;
      const paid = parentOrd.paidAmount || 0;
      amountInr = Math.max(1, parentOrd.remainingAmount || Math.round(expected - paid));
      resolvedProductName = `Remaining Balance for Order #${parentOrderId}`;
      await extendStockLock(parentOrderId, 600);
    } else {
      // Lock stock atomically for this checkout session (prevents concurrent overselling)
      const lockItems = normalizeLockItems({ productId, quantity, cartItems });
      const lockRes = await acquireStockLock({
        orderId,
        email,
        paymentMethod: "crypto",
        items: lockItems,
      });
      if (!lockRes.ok) {
        return NextResponse.json(
          { error: lockRes.error || "Selected product stock is currently reserved in another checkout." },
          { status: 409 }
        );
      }

      const priceCalc = await calculateAuthoritativeAmount({
        productId,
        quantity,
        cartItems,
        couponCode,
        clientAmount: Number(body.amount),
      });
      amountInr = priceCalc.finalAmount;
      discountAmount = priceCalc.discountAmount;
      appliedCoupon = priceCalc.appliedCouponCode || couponCode;
    }

    const rate = APP_CONFIG.inrToUsdRate || 0.0118;
    const rawUsd = amountInr * rate;
    const amountUsd = Math.max(0.01, Number(rawUsd.toFixed(2)));

    await recordNewOrder({
      orderId,
      email,
      amount: amountInr,
      quantity,
      productId,
      productName: resolvedProductName,
      cartItems,
      couponCode: appliedCoupon,
      discountAmount,
      paymentMethod: "crypto",
      parentOrderId,
    });

    await Promise.allSettled([
      mongoStore.hset(`order_meta:${orderId}`, {
        paymentMethod: "crypto_atlos",
        productId: productId || "",
        productName: resolvedProductName || "Trinitymart Digital Asset",
        cartItems: JSON.stringify(cartItems || []),
        createdAt: new Date().toISOString(),
        quantity: String(quantity),
        amountInr: String(amountInr),
        amountUsd: String(amountUsd),
        parentOrderId: parentOrderId || "",
        status: "pending",
      }),
      sendOrderInitiatedEmail({
        orderId,
        email,
        amount: amountInr,
        quantity,
        productName: resolvedProductName || APP_CONFIG.productName,
        cartItems,
        paymentMethod: "crypto",
      }).catch((e) => console.warn("[CRYPTO INITIATED EMAIL ERROR]:", e)),
    ]);

    const atlosCreds = await getAtlosCredentials();

    return NextResponse.json({
      status: "success",
      data: {
        order_id: orderId,
        amount_inr: amountInr,
        amount_usd: amountUsd,
        quantity,
        merchant_id: atlosCreds.merchantId,
        email,
        productName: productName || APP_CONFIG.productName,
      },
    });
  } catch (err) {
    console.error("Crypto create-order error:", err);
    return NextResponse.json(
      { error: "Internal server error while initializing crypto payment session." },
      { status: 500 }
    );
  }
}

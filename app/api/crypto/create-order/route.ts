import { NextRequest, NextResponse } from "next/server";
import {
  recordNewOrder,
  mongoStore,
  sendOrderInitiatedEmail,
  calculateAuthoritativeAmount,
  getOrderById,
  sanitizeAndResolveCartItems,
} from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { safeString } from "@/lib/sanitize";
import { guardPublicMutationRequest } from "@/lib/rate-limit";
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

    const rawBody = await req.json().catch(() => null);
    const guard = await guardPublicMutationRequest<Record<string, unknown>>(req, rawBody, {
      prefix: "create-order-crypto",
      limit: 12,
      windowSeconds: 60,
    });
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }
    const body = guard.body;

    const captchaCheck = await verifyTurnstileToken(safeString(body.turnstileToken, 4096), guard.ip);
    if (!captchaCheck.success) {
      return NextResponse.json(
        { error: captchaCheck.error || "Please complete the security check." },
        { status: 400 }
      );
    }

    const email = safeString(body.email, 120).toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "A valid email address is required to receive your crypto order receipt & keys." },
        { status: 400 }
      );
    }

    const rawQty = Number(body.quantity);
    const inputQty = Math.max(1, Math.min(100, Number.isInteger(rawQty) && rawQty > 0 ? rawQty : 1));
    const inputProductId = safeString(body.productId, 80) || undefined;
    const inputProductName = safeString(body.productName, 120) || undefined;
    const couponCode = safeString(body.couponCode, 30).toUpperCase() || undefined;
    const parentOrderId = safeString(body.parentOrderId, 80) || undefined;

    const orderId = `ORD-CR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    let amountInr = 0;
    let discountAmount = 0;
    let appliedCoupon: string | undefined = couponCode;
    let resolvedProductId = inputProductId;
    let resolvedProductName = inputProductName || APP_CONFIG.productName;
    let quantity = inputQty;
    let cartItems = undefined;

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
      quantity = 1;
      await extendStockLock(parentOrderId, 600);
    } else {
      const cartResolution = await sanitizeAndResolveCartItems({
        rawCartItems: body.cartItems,
        productId: inputProductId,
        productName: inputProductName,
        quantity: inputQty,
      });
      if (!cartResolution.ok) {
        return NextResponse.json(
          { error: cartResolution.error || "Invalid items in checkout request." },
          { status: 400 }
        );
      }

      cartItems = cartResolution.cartItems;
      quantity = cartResolution.totalQuantity;
      resolvedProductId = cartResolution.resolvedProductId;
      resolvedProductName = cartResolution.resolvedProductName;

      // Lock stock atomically across all items in the order
      const lockItems = normalizeLockItems({ productId: resolvedProductId, quantity, cartItems });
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
        productId: resolvedProductId,
        quantity,
        cartItems,
        couponCode,
        clientAmount: Number(body.amount),
      });
      amountInr = priceCalc.finalAmount;
      discountAmount = priceCalc.discountAmount;
      appliedCoupon = priceCalc.appliedCouponCode || couponCode;
    }

    const rate = APP_CONFIG.inrToUsdRate || 0.01;
    const rawUsd = amountInr * rate;
    const amountUsd = Math.max(0.01, Number(rawUsd.toFixed(2)));

    await recordNewOrder({
      orderId,
      email,
      amount: amountInr,
      quantity,
      productId: resolvedProductId,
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
        productId: resolvedProductId || "",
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
        itemsCount: cartItems ? cartItems.length : 1,
        merchant_id: atlosCreds.merchantId,
        email,
        productName: resolvedProductName || APP_CONFIG.productName,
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

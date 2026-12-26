import { NextRequest, NextResponse } from "next/server";
import {
  recordNewOrder,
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
import {
  acquireStockLock,
  checkAvailableStock,
  extendStockLock,
  normalizeLockItems,
} from "@/lib/stock-locks";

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
      prefix: "create-order-famgateway",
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
        { error: "A valid email address is required" },
        { status: 400 }
      );
    }

    const apiKey = process.env.FAMGATEWAY_API_KEY;
    if (!apiKey) {
      console.error("FAMGATEWAY_API_KEY is not configured in environment variables.");
      return NextResponse.json(
        { error: "Payment gateway is not properly configured. Please contact support." },
        { status: 500 }
      );
    }

    const rawQty = Number(body.quantity);
    const inputQty = Math.max(1, Math.min(100, Number.isInteger(rawQty) && rawQty > 0 ? rawQty : 1));
    const inputProductId = safeString(body.productId, 80) || undefined;
    const inputProductName = safeString(body.productName, 120) || undefined;
    const couponCode = safeString(body.couponCode, 30).toUpperCase() || undefined;
    const parentOrderId = safeString(body.parentOrderId, 80) || undefined;

    let amount = 0;
    let discountAmount = 0;
    let appliedCoupon: string | undefined = couponCode;
    let resolvedProductId = inputProductId;
    let resolvedProductName = inputProductName || APP_CONFIG.productName;
    let quantity = inputQty;
    let cartItems = undefined;
    let lockItems = normalizeLockItems({ productId: resolvedProductId, quantity });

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
      amount = Math.max(1, parentOrd.remainingAmount || Math.round(expected - paid));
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
      lockItems = normalizeLockItems({ productId: resolvedProductId, quantity, cartItems });

      // Pre-check available unlocked stock across all items before calling FamGateway
      const stockCheck = await checkAvailableStock(lockItems);
      if (!stockCheck.ok) {
        return NextResponse.json(
          { error: stockCheck.error || "Selected item is currently reserved or out of stock." },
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
      amount = priceCalc.finalAmount;
      discountAmount = priceCalc.discountAmount;
      appliedCoupon = priceCalc.appliedCouponCode || couponCode;
    }

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
    const appUrl = (
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")
    )?.replace(/\/$/, "");
    const baseUrl = appUrl || (host ? `${proto}://${host}` : req.nextUrl.origin);

    const webhookUrl = `${baseUrl}/api/webhook`;
    const redirectUrl = `${baseUrl}/orders/lookup?payment_success=1`;
    const cleanUsername = email.split("@")[0].slice(0, 30);

    const res = await fetch("https://famgateway.in/api/create-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": apiKey,
        Accept: "application/json",
      },
      body: JSON.stringify({
        api_key: apiKey,
        amount: amount,
        customer_email: email,
        customer_name: cleanUsername,
        redirect_url: redirectUrl,
        webhook_url: webhookUrl,
      }),
    });

    const data = await res.json().catch(() => null);

    if (!res.ok || !data || data.status !== "success" || !data.data?.order_id) {
      console.error("FamGateway order creation error response:", data);
      return NextResponse.json(
        {
          error:
            data?.message ||
            data?.error ||
            "Failed to generate UPI payment session with FamGateway.",
        },
        { status: 502 }
      );
    }

    const orderDetails = data.data;
    const orderId = orderDetails.order_id;

    if (!parentOrderId) {
      const lockRes = await acquireStockLock({
        orderId,
        email,
        paymentMethod: "upi",
        items: lockItems,
      });
      if (!lockRes.ok) {
        return NextResponse.json(
          { error: lockRes.error || "Selected item was reserved by another buyer just now." },
          { status: 409 }
        );
      }
    }

    await Promise.allSettled([
      recordNewOrder({
        orderId,
        email,
        amount,
        quantity,
        productId: resolvedProductId,
        productName: resolvedProductName,
        cartItems,
        couponCode: appliedCoupon,
        discountAmount,
        paymentMethod: "upi",
        parentOrderId,
      }),
      sendOrderInitiatedEmail({
        orderId,
        email,
        amount,
        quantity,
        productName: resolvedProductName || APP_CONFIG.productName,
        cartItems,
        paymentMethod: "upi",
      }).catch((e) => console.warn("[FAMGATEWAY INITIATED EMAIL ERROR]:", e)),
    ]);

    return NextResponse.json({
      status: "success",
      data: {
        order_id: orderDetails.order_id,
        amount: orderDetails.amount || amount,
        payable_amount: orderDetails.payable_amount || amount,
        quantity,
        itemsCount: cartItems ? cartItems.length : 1,
        upi_id: orderDetails.upi_id,
        qr_url: orderDetails.qr_url,
        checkout_url: orderDetails.checkout_url,
        upi_intent: orderDetails.upi_intent,
        expires_at_ist: orderDetails.expires_at_ist,
      },
    });
  } catch (err) {
    console.error("famgateway create-order error:", err);
    return NextResponse.json(
      { error: "Internal server error while initializing payment." },
      { status: 500 }
    );
  }
}

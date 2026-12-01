import { NextRequest, NextResponse } from "next/server";
import { recordNewOrder, sendOrderInitiatedEmail, calculateAuthoritativeAmount, getOrderById } from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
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

    const rateCheck = await checkRateLimit(req, {
      prefix: "create-order-famgateway",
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
      console.warn("[SECURITY] Blocked suspicious XSS payload in famgateway create-order:", body);
      return NextResponse.json(
        { error: "Invalid input. Script tags and HTML characters are prohibited." },
        { status: 400 }
      );
    }

    const email = typeof body.email === "string" ? sanitizeText(body.email.trim().toLowerCase(), 120) : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "A valid email address is required" },
        { status: 400 }
      );
    }

    const rawQty = Number(body.quantity);
    const quantity = Math.max(1, Math.min(100, Number.isInteger(rawQty) && rawQty > 0 ? rawQty : 1));

    const apiKey = process.env.FAMGATEWAY_API_KEY;
    if (!apiKey) {
      console.error("FAMGATEWAY_API_KEY is not configured in environment variables.");
      return NextResponse.json(
        { error: "Payment gateway is not properly configured. Please contact support." },
        { status: 500 }
      );
    }

    const productId = typeof body.productId === "string" ? sanitizeText(body.productId.trim(), 80) : undefined;
    const productName = typeof body.productName === "string" ? sanitizeText(body.productName.trim(), 120) : undefined;
    const cartItems = Array.isArray(body.cartItems) ? body.cartItems : undefined;
    const couponCode = typeof body.couponCode === "string" ? sanitizeText(body.couponCode.trim().toUpperCase(), 30) : undefined;
    const parentOrderId =
      typeof body.parentOrderId === "string" ? sanitizeText(body.parentOrderId.trim(), 80) : undefined;

    let amount = 0;
    let discountAmount = 0;
    let appliedCoupon: string | undefined = couponCode;
    let resolvedProductName = productName;
    const lockItems = normalizeLockItems({ productId, quantity, cartItems });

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
      await extendStockLock(parentOrderId, 600);
    } else {
      // Pre-check available unlocked stock before calling FamGateway
      const stockCheck = await checkAvailableStock(lockItems);
      if (!stockCheck.ok) {
        return NextResponse.json(
          { error: stockCheck.error || "Selected item is currently reserved or out of stock." },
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
      // Acquire stock lock for this order so another buyer cannot claim the same unit during checkout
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
        productId,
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

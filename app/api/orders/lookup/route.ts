import { NextRequest, NextResponse } from "next/server";
import { getOrderById, getOrdersByEmail } from "@/lib/fulfillment";
import { checkRateLimit } from "@/lib/rate-limit";
import { isSuspiciousPayload } from "@/lib/sanitize";

export async function GET(req: NextRequest) {
  const rate = await checkRateLimit(req, { prefix: "order-lookup", limit: 30, windowSeconds: 60 });
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many search requests. Please wait a minute." }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("query") || searchParams.get("orderId") || searchParams.get("order_id") || searchParams.get("email") || "").trim();

  if (!query) {
    return NextResponse.json(
      { error: "Please enter an Order ID or Email address to search." },
      { status: 400 }
    );
  }

  if (isSuspiciousPayload(query) || query.length > 255) {
    return NextResponse.json(
      { error: "Invalid search query." },
      { status: 400 }
    );
  }

  try {
    // 1. If query contains "@", search by email
    if (query.includes("@")) {
      const orders = await getOrdersByEmail(query);
      return NextResponse.json({
        type: "email",
        query,
        count: orders.length,
        orders: orders.map((o) => sanitizeOrderForCustomer(o, true)),
      });
    }

    // 2. Otherwise search by Order ID
    const order = await getOrderById(query);
    if (!order) {
      return NextResponse.json(
        { error: `No order found with ID "${query}". Please check your order ID or try searching by email.` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      type: "order",
      query,
      order: sanitizeOrderForCustomer(order, false),
    });
  } catch (err: any) {
    console.error("[ORDER LOOKUP ERROR]:", err);
    return NextResponse.json(
      { error: "Failed to look up order. Please try again shortly." },
      { status: 500 }
    );
  }
}

/**
 * Sanitizes order object for customer view:
 * Keeps delivery credentials if confirmed AND accessed via specific Order ID.
 * When searched by email alone, credentials are kept secure and can be resent to the verified mailbox.
 */
function sanitizeOrderForCustomer(order: any, isEmailLookup: boolean = false) {
  return {
    orderId: order.orderId,
    email: order.email,
    amount: order.amount,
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
    // Delivered credentials (only visible if confirmed and accessed with capability orderId)
    deliveredCredentials:
      !isEmailLookup && order.status === "confirmed"
        ? order.deliveredCredentials || (order.deliveredCredential ? [order.deliveredCredential] : [])
        : [],
    // Email delivery receipt status
    emailStatus: order.emailStatus,
    emailSentAt: order.emailSentAt,
    emailOpened: order.emailOpened,
  };
}

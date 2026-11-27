import { NextRequest, NextResponse } from "next/server";
import { getOrderById, getOrdersByEmail } from "@/lib/fulfillment";
import { checkRateLimit } from "@/lib/rate-limit";
import { isSuspiciousPayload } from "@/lib/sanitize";
import { describeMongoError } from "@/lib/mongodb-client";

export const dynamic = "force-dynamic";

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
    return NextResponse.json(
      { error: "Invalid search query." },
      { status: 400 }
    );
  }

  const isEmailQuery = query.includes("@");

  try {
    // Run rate limiting & order lookup in parallel for minimal latency
    const [rate, lookupResult] = await Promise.all([
      checkRateLimit(req, { prefix: "order-lookup", limit: 30, windowSeconds: 60 }),
      isEmailQuery ? getOrdersByEmail(query) : getOrderById(query),
    ]);

    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many search requests. Please wait a minute." },
        { status: 429 }
      );
    }

    if (isEmailQuery) {
      const orders = Array.isArray(lookupResult) ? lookupResult : [];
      return NextResponse.json({
        type: "email",
        query,
        count: orders.length,
        orders: orders.map((o) => sanitizeOrderForCustomer(o, true)),
      });
    }

    const order = !Array.isArray(lookupResult) ? lookupResult : null;
    if (!order) {
      return NextResponse.json(
        {
          error: `No order found with ID "${query}". Please check your order ID or try searching by email.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      type: "order",
      query,
      order: sanitizeOrderForCustomer(order, false),
    });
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
    deliveredCredentials:
      !isEmailLookup && order.status === "confirmed"
        ? order.deliveredCredentials || (order.deliveredCredential ? [order.deliveredCredential] : [])
        : [],
    emailStatus: order.emailStatus,
    emailSentAt: order.emailSentAt,
    emailOpened: order.emailOpened,
  };
}

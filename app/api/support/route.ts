/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { getMongoDb } from "@/lib/mongodb-client";
import { checkRateLimit, guardPublicMutationRequest } from "@/lib/rate-limit";
import { isSuspiciousPayload, safeString, sanitizeText } from "@/lib/sanitize";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export interface SupportReply {
  id: string;
  sender: "customer" | "support";
  senderName: string;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  ticketId: string;
  name: string;
  email: string;
  orderId?: string;
  category: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  replies: SupportReply[];
  createdAt: string;
  updatedAt: string;
}

let supportIndexReady = false;

async function getSupportCollection() {
  const db = await getMongoDb();
  const col = db.collection<SupportTicket>("support_tickets");
  if (!supportIndexReady) {
    try {
      await col.createIndex({ ticketId: 1 }, { unique: true, background: true });
      await col.createIndex({ email: 1, createdAt: -1 }, { background: true });
      supportIndexReady = true;
    } catch {
      supportIndexReady = true;
    }
  }
  return col;
}

function sanitizeTicketForCustomer(doc: any): SupportTicket {
  return {
    ticketId: doc.ticketId,
    name: doc.name,
    email: doc.email,
    orderId: doc.orderId || "",
    category: doc.category,
    subject: doc.subject,
    message: doc.message,
    status: doc.status || "open",
    replies: Array.isArray(doc.replies) ? doc.replies : [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function GET(req: NextRequest) {
  const rate = await checkRateLimit(req, {
    prefix: "support-lookup",
    limit: 30,
    windowSeconds: 60,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a minute." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const email = safeString(searchParams.get("email"), 120).toLowerCase();
  const ticketId = safeString(searchParams.get("ticketId"), 60).toUpperCase();

  if (isSuspiciousPayload(searchParams.get("email")) || isSuspiciousPayload(searchParams.get("ticketId"))) {
    return NextResponse.json({ error: "Invalid search parameters." }, { status: 400 });
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Please enter the email address used for your ticket." },
      { status: 400 }
    );
  }

  try {
    const col = await getSupportCollection();
    const filter: any = { email };
    if (ticketId) {
      filter.ticketId = ticketId;
    }

    const docs = await col
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();

    return NextResponse.json({
      success: true,
      tickets: docs.map(sanitizeTicketForCustomer),
    });
  } catch (err: any) {
    console.error("[SUPPORT GET] MongoDB error:", err);
    return NextResponse.json(
      { error: "Unable to load support tickets right now." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const guard = await guardPublicMutationRequest<Record<string, unknown>>(req, rawBody, {
      prefix: "support-create",
      limit: 6,
      windowSeconds: 120,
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

    const name = safeString(body.name, 60);
    const email = safeString(body.email, 120).toLowerCase();
    const orderId = safeString(body.orderId, 60);
    const category = safeString(body.category, 50) || "General Support";
    const subject = safeString(body.subject, 120);
    const message = safeString(body.message, 1500);

    if (!name || !subject || !message) {
      return NextResponse.json(
        { error: "Name, subject, and message are required." },
        { status: 400 }
      );
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please provide a valid email address so we can reply." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const ticketId = `TKT-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .substring(2, 5)
      .toUpperCase()}`;

    const ticket: SupportTicket = {
      ticketId,
      name,
      email,
      orderId,
      category,
      subject,
      message,
      status: "open",
      replies: [],
      createdAt: now,
      updatedAt: now,
    };

    const col = await getSupportCollection();
    await col.insertOne(ticket as any);

    return NextResponse.json({
      success: true,
      message: "Your support ticket has been created!",
      ticket: sanitizeTicketForCustomer(ticket),
    });
  } catch (err: any) {
    console.error("[SUPPORT POST] MongoDB error:", err);
    return NextResponse.json(
      { error: "Could not save your support ticket. Please try again." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const guard = await guardPublicMutationRequest<Record<string, unknown>>(req, rawBody, {
      prefix: "support-reply",
      limit: 12,
      windowSeconds: 60,
    });
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }
    const body = guard.body;

    const ticketId = safeString(body.ticketId, 60).toUpperCase();
    const email = safeString(body.email, 120).toLowerCase();
    const message = safeString(body.message, 1200);

    if (!ticketId || !email || !message) {
      return NextResponse.json(
        { error: "Ticket ID, email, and reply message are required." },
        { status: 400 }
      );
    }

    const col = await getSupportCollection();
    const existing = await col.findOne({ ticketId, email });
    if (!existing) {
      return NextResponse.json(
        { error: "No matching support ticket found for this email." },
        { status: 404 }
      );
    }

    const reply: SupportReply = {
      id: `rep-${Date.now().toString(36)}`,
      sender: "customer",
      senderName: existing.name || "Customer",
      message,
      createdAt: new Date().toISOString(),
    };

    await col.updateOne(
      { ticketId, email },
      {
        $push: { replies: reply },
        $set: {
          status: existing.status === "resolved" ? "open" : existing.status,
          updatedAt: new Date().toISOString(),
        },
      }
    );

    const updated = await col.findOne({ ticketId, email });
    return NextResponse.json({
      success: true,
      ticket: sanitizeTicketForCustomer(updated),
    });
  } catch (err: any) {
    console.error("[SUPPORT PATCH] MongoDB error:", err);
    return NextResponse.json(
      { error: "Failed to post follow-up reply." },
      { status: 500 }
    );
  }
}

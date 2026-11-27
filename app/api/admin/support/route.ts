/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { getMongoDb } from "@/lib/mongodb-client";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { sanitizeText } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getMongoDb();
    const col = db.collection("support_tickets");
    const status = new URL(req.url).searchParams.get("status");
    const filter: any = {};
    if (status && status !== "all") {
      filter.status = status;
    }

    const tickets = await col.find(filter).sort({ createdAt: -1 }).limit(200).toArray();
    return NextResponse.json({ success: true, tickets });
  } catch (err: any) {
    console.error("[ADMIN SUPPORT GET] Error:", err);
    return NextResponse.json({ error: err.message || "Failed to load tickets" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const ticketId = sanitizeText(body.ticketId, 60).toUpperCase();
    const status = body.status as "open" | "in_progress" | "resolved" | undefined;
    const replyMessage = typeof body.replyMessage === "string" ? sanitizeText(body.replyMessage, 1500) : "";

    if (!ticketId) {
      return NextResponse.json({ error: "Ticket ID is required." }, { status: 400 });
    }

    const db = await getMongoDb();
    const col = db.collection("support_tickets");
    const existing = await col.findOne({ ticketId });
    if (!existing) {
      return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    }

    const updateOps: any = {
      $set: {
        updatedAt: new Date().toISOString(),
        ...(status ? { status } : {}),
      },
    };

    if (replyMessage) {
      updateOps.$push = {
        replies: {
          id: `rep-${Date.now().toString(36)}`,
          sender: "support",
          senderName: "Trinitymart Support",
          message: replyMessage,
          createdAt: new Date().toISOString(),
        },
      };
      if (!status) {
        updateOps.$set.status = "in_progress";
      }
    }

    await col.updateOne({ ticketId }, updateOps);
    const updated = await col.findOne({ ticketId });

    return NextResponse.json({ success: true, ticket: updated });
  } catch (err: any) {
    console.error("[ADMIN SUPPORT PATCH] Error:", err);
    return NextResponse.json({ error: err.message || "Failed to update ticket" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const ticketId = new URL(req.url).searchParams.get("ticketId")?.trim().toUpperCase();
    if (!ticketId) {
      return NextResponse.json({ error: "Ticket ID is required." }, { status: 400 });
    }

    const db = await getMongoDb();
    await db.collection("support_tickets").deleteOne({ ticketId });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to delete ticket" }, { status: 500 });
  }
}

"use client";

import React, { useState, useEffect, useCallback } from "react";
import { RefreshCw, Send, CheckCircle2, Trash2 } from "lucide-react";

interface SupportReply {
  id: string;
  sender: "customer" | "support";
  senderName: string;
  message: string;
  createdAt: string;
}

interface SupportTicket {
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

export function AdminSupportManager({ adminPassword }: { adminPassword: string }) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/support?status=${statusFilter}`, {
        headers: { "x-admin-password": adminPassword },
        cache: "no-store",
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.tickets)) {
        setTickets(data.tickets);
      }
    } catch (e) {
      console.error("Failed to fetch support tickets:", e);
    } finally {
      setLoading(false);
    }
  }, [adminPassword, statusFilter]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleUpdateTicket = async (
    ticketId: string,
    status?: "open" | "in_progress" | "resolved",
    includeReply = false
  ) => {
    const msg = includeReply ? (replyText[ticketId] || "").trim() : "";
    if (includeReply && !msg) return;

    setSavingId(ticketId);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        body: JSON.stringify({
          ticketId,
          ...(status ? { status } : {}),
          ...(msg ? { replyMessage: msg } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ticket) {
        setTickets((prev) =>
          prev.map((t) => (t.ticketId === ticketId ? data.ticket : t))
        );
        if (msg) setReplyText((prev) => ({ ...prev, [ticketId]: "" }));
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    setSavingId(ticketId);
    try {
      const res = await fetch(`/api/admin/support?ticketId=${encodeURIComponent(ticketId)}`, {
        method: "DELETE",
        headers: { "x-admin-password": adminPassword },
      });
      if (res.ok) {
        setTickets((prev) => prev.filter((t) => t.ticketId !== ticketId));
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 rounded-2xl p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            MongoDB Support Tickets ({tickets.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Reply to customer inquiries and update ticket status directly in MongoDB.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>

          <button
            type="button"
            onClick={fetchTickets}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {tickets.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400 shadow-xs">
          {loading ? "Loading support tickets..." : "No support tickets found."}
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((t) => (
            <div
              key={t.ticketId}
              className="p-5 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">#{t.ticketId}</span>
                    <span className="text-slate-500 dark:text-slate-400">• {t.category}</span>
                    {t.orderId && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                        Order: {t.orderId}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.subject}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    From {t.name} ({t.email}) • {new Date(t.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={t.status}
                    disabled={savingId === t.ticketId}
                    onChange={(e) =>
                      handleUpdateTicket(
                        t.ticketId,
                        e.target.value as "open" | "in_progress" | "resolved"
                      )
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => handleUpdateTicket(t.ticketId, "resolved")}
                    disabled={savingId === t.ticketId || t.status === "resolved"}
                    className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer"
                    title="Mark Resolved"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteTicket(t.ticketId)}
                    disabled={savingId === t.ticketId}
                    className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/25 cursor-pointer"
                    title="Delete Ticket"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#08100c] p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
                {t.message}
              </p>

              {t.replies && t.replies.length > 0 && (
                <div className="space-y-2 pl-3 border-l-2 border-emerald-200 dark:border-emerald-500/40">
                  {t.replies.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={
                            r.sender === "support"
                              ? "text-emerald-700 dark:text-emerald-400 font-bold"
                              : "text-emerald-600 dark:text-emerald-400 font-bold"
                          }
                        >
                          {r.senderName}
                        </span>
                        <span className="text-slate-400">
                          {new Date(r.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200">{r.message}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyText[t.ticketId] || ""}
                  onChange={(e) =>
                    setReplyText((prev) => ({ ...prev, [t.ticketId]: e.target.value }))
                  }
                  placeholder="Write an official support reply..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={savingId === t.ticketId || !(replyText[t.ticketId] || "").trim()}
                  onClick={() => handleUpdateTicket(t.ticketId, undefined, true)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Reply</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

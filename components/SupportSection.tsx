"use client";

import React, { useState } from "react";
import {
  Headset,
  ExternalLink,
  ShieldCheck,
  HelpCircle,
  ChevronDown,
  Clock,
  CheckCircle2,
  Send,
  Search,
  Copy,
  Check,
  MessageSquare,
  AlertCircle,
} from "lucide-react";
import { APP_CONFIG } from "@/lib/config";
import { ScrollReveal } from "./ScrollReveal";
import { TurnstileWidget } from "./TurnstileWidget";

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

const FAQS = [
  {
    q: "How fast is automated delivery after payment?",
    a: "As soon as your UPI or Crypto payment is confirmed, your credentials appear immediately on screen and a backup copy is sent to your email within 5–15 seconds.",
  },
  {
    q: "What if a key or account has an issue?",
    a: "Every purchase includes a 100% replacement warranty. Submit a support ticket right here with your Order ID, and our support team will verify and send a replacement promptly.",
  },
  {
    q: "Can I check my ticket status anytime?",
    a: "Yes! All support tickets are stored securely in our MongoDB support desk. Use the 'Track My Tickets' tab above with your email address to view replies and post follow-ups.",
  },
  {
    q: "What payment methods are accepted?",
    a: "We accept Google Pay, PhonePe, Paytm, BHIM UPI, and major cryptocurrencies (USDT, USDC, BTC, ETH, SOL, LTC) with zero hidden fees.",
  },
];

const TICKET_TOPICS = [
  "Order Delivery Issue",
  "Key / Account Replacement",
  "Payment Verification",
  "Pre-Sale Question",
  "Other",
];

export function SupportSection() {
  const [activeMode, setActiveMode] = useState<"create" | "track">("create");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Create Ticket State
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [orderId, setOrderId] = useState("");
  const [category, setCategory] = useState(TICKET_TOPICS[0]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [createdTicket, setCreatedTicket] = useState<SupportTicket | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);

  // Track Ticket State
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupTicketId, setLookupTicketId] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);

  const discordUrl = APP_CONFIG.discordLink || "/discord";

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (turnstileReady && !turnstileToken) {
      setSubmitError("Please complete the Cloudflare verification check before submitting.");
      return;
    }
    setSubmitting(true);
    setSubmitError("");

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          orderId,
          category,
          subject,
          message,
          turnstileToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSubmitError(data.error || "Could not submit your ticket. Please check your details.");
        setTurnstileReset((n) => n + 1);
      } else {
        setCreatedTicket(data.ticket);
        setLookupEmail(email);
        setSubject("");
        setMessage("");
        setOrderId("");
        setTurnstileReset((n) => n + 1);
      }
    } catch {
      setSubmitError("Network error while submitting ticket. Please try again.");
      setTurnstileReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupTickets = async (e?: React.FormEvent, overrideEmail?: string) => {
    if (e) e.preventDefault();
    const targetEmail = (overrideEmail || lookupEmail).trim();
    if (!targetEmail) {
      setLookupError("Please enter your email address.");
      return;
    }

    setLookupLoading(true);
    setLookupError("");
    setHasSearched(true);

    try {
      const params = new URLSearchParams({ email: targetEmail });
      if (lookupTicketId.trim()) params.set("ticketId", lookupTicketId.trim());
      const res = await fetch(`/api/support?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setLookupError(data.error || "Unable to fetch tickets.");
        setTickets([]);
      } else {
        setTickets(data.tickets || []);
      }
    } catch {
      setLookupError("Network error while loading your support tickets.");
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSendFollowUp = async (ticket: SupportTicket) => {
    const replyMsg = (replyInputs[ticket.ticketId] || "").trim();
    if (!replyMsg) return;

    setSendingReplyId(ticket.ticketId);
    try {
      const res = await fetch("/api/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: ticket.ticketId,
          email: ticket.email,
          message: replyMsg,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.ticket) {
        setTickets((prev) =>
          prev.map((t) => (t.ticketId === ticket.ticketId ? data.ticket : t))
        );
        setReplyInputs((prev) => ({ ...prev, [ticket.ticketId]: "" }));
      }
    } finally {
      setSendingReplyId(null);
    }
  };

  const copyTicketId = (id: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  return (
    <section id="support" className="py-4 space-y-14">
      {/* Interactive MongoDB Support Portal */}
      <ScrollReveal>
        <div className="bg-white dark:bg-[#0c1410] rounded-3xl border border-slate-200 dark:border-white/10 shadow-sm overflow-hidden">
          {/* Top Mode Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveMode("create")}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeMode === "create"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-white dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Submit Support Ticket
              </button>
              <button
                type="button"
                onClick={() => setActiveMode("track")}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  activeMode === "track"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-white dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Track My Tickets
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Connected to MongoDB Support Desk • Avg reply &lt; 15 mins</span>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {activeMode === "create" ? (
              createdTicket ? (
                <div className="max-w-lg mx-auto text-center py-6 space-y-5">
                  <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                      Support Ticket Created!
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Your request has been saved securely. Save your Ticket ID below to check staff replies anytime.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                    <div className="text-left">
                      <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                        Ticket ID
                      </span>
                      <span className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400">
                        {createdTicket.ticketId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyTicketId(createdTicket.ticketId)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/15 flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMode("track");
                        handleLookupTickets(undefined, createdTicket.email);
                      }}
                      className="px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      View Ticket Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatedTicket(null)}
                      className="px-5 py-2.5 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Submit Another Request
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitTicket} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {submitError && (
                    <div className="md:col-span-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="your-email@gmail.com"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Order ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={orderId}
                      onChange={(e) => setOrderId(e.target.value)}
                      placeholder="e.g. ORD-..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Help Topic
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    >
                      {TICKET_TOPICS.map((t) => (
                        <option key={t} value={t} className="bg-white dark:bg-[#0c1410]">
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Subject *
                    </label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Brief summary of how we can help"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Message *
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe your question or issue clearly..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 resize-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <TurnstileWidget
                      onVerify={(token) => {
                        setTurnstileToken(token);
                        if (token && submitError.includes("Cloudflare")) setSubmitError("");
                      }}
                      onReadyChange={setTurnstileReady}
                      resetTrigger={turnstileReset}
                    />
                  </div>

                  <div className="md:col-span-2 flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Your details are encrypted and protected under buyer privacy.</span>
                    </p>
                    <button
                      type="submit"
                      disabled={submitting || (turnstileReady && !turnstileToken)}
                      className="w-full sm:w-auto px-7 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{submitting ? "Submitting..." : "Submit Support Ticket"}</span>
                    </button>
                  </div>
                </form>
              )
            ) : (
              <div className="space-y-6">
                <form onSubmit={(e) => handleLookupTickets(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <input
                      type="email"
                      required
                      value={lookupEmail}
                      onChange={(e) => setLookupEmail(e.target.value)}
                      placeholder="Enter your ticket email address *"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      value={lookupTicketId}
                      onChange={(e) => setLookupTicketId(e.target.value)}
                      placeholder="Ticket ID (optional)"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={lookupLoading}
                      className="w-full h-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>{lookupLoading ? "Finding..." : "Find"}</span>
                    </button>
                  </div>
                </form>

                {lookupError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {lookupError}
                  </div>
                )}

                {hasSearched && !lookupLoading && tickets.length === 0 && !lookupError && (
                  <div className="text-center py-10 bg-slate-50 dark:bg-[#08100c] rounded-2xl border border-slate-200 dark:border-white/10 space-y-2">
                    <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200">No support tickets found</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Double-check your email address or submit a new support ticket.
                    </p>
                  </div>
                )}

                {tickets.length > 0 && (
                  <div className="space-y-4">
                    {tickets.map((t) => (
                      <div
                        key={t.ticketId}
                        className="p-5 rounded-2xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                #{t.ticketId}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400">• {t.category}</span>
                            </div>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                              {t.subject}
                            </h4>
                          </div>
                          <span
                            className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase ${
                              t.status === "resolved"
                                ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
                                : t.status === "in_progress"
                                ? "bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-emerald-300"
                                : "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300"
                            }`}
                          >
                            {t.status.replace("_", " ")}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0c1410] p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
                          {t.message}
                        </p>

                        {t.replies && t.replies.length > 0 && (
                          <div className="space-y-2 pl-3 border-l-2 border-emerald-200 dark:border-emerald-500/40">
                            {t.replies.map((r) => (
                              <div
                                key={r.id}
                                className={`p-3 rounded-xl text-xs ${
                                  r.sender === "support"
                                    ? "bg-emerald-50 dark:bg-blue-500/15 border border-emerald-200 dark:border-emerald-500/30 text-slate-800 dark:text-slate-100"
                                    : "bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
                                }`}
                              >
                                <div className="flex items-center justify-between font-bold mb-1">
                                  <span className={r.sender === "support" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-900 dark:text-white"}>
                                    {r.senderName}
                                  </span>
                                  <span className="text-[10px] text-slate-400 font-normal">
                                    {new Date(r.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <p>{r.message}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Follow-up box */}
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={replyInputs[t.ticketId] || ""}
                            onChange={(e) =>
                              setReplyInputs((prev) => ({
                                ...prev,
                                [t.ticketId]: e.target.value,
                              }))
                            }
                            placeholder="Write a follow-up message..."
                            className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            disabled={sendingReplyId === t.ticketId || !(replyInputs[t.ticketId] || "").trim()}
                            onClick={() => handleSendFollowUp(t)}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            {sendingReplyId === t.ticketId ? "Sending..." : "Reply"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </ScrollReveal>

      {/* Discord Live Community Banner */}
      <ScrollReveal>
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-blue-600 via-indigo-600 to-emerald-600 p-8 sm:p-10 text-white shadow-xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
                <span>24/7 DISCORD COMMUNITY DESK</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
                Prefer Live Chat on Discord?
              </h2>
              <p className="text-sm text-white/90 max-w-xl">
                Join our verified Discord server for instant staff chat, restock alerts, and warranty replacements around the clock.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href={discordUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-white text-emerald-700 hover:bg-emerald-50 font-bold text-sm shadow-lg transition-all"
                >
                  <Headset className="w-4 h-4" />
                  <span>Join Trinitymart Discord</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-3">
              <div className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-200">
                  <Clock className="w-4 h-4" />
                  <span>&lt; 5 Mins Response</span>
                </div>
                <p className="text-xs text-white/85 mt-1">Fast human verification &amp; replacements.</p>
              </div>
              <div className="p-4 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-100">
                  <ShieldCheck className="w-4 h-4" />
                  <span>99.9% Resolution Rate</span>
                </div>
                <p className="text-xs text-white/85 mt-1">Backed by full buyer protection.</p>
              </div>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* Frequently Asked Questions */}
      <ScrollReveal>
        <div className="space-y-4">
          <div className="text-center max-w-xl mx-auto mb-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-blue-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-xs font-semibold mb-2">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Quick Answers</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Frequently Asked Questions
            </h3>
          </div>

          <div className="max-w-3xl mx-auto space-y-3">
            {FAQS.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={index}
                  className="rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 overflow-hidden transition-all shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    className="w-full flex items-center justify-between p-5 text-left font-bold text-sm sm:text-base text-slate-900 dark:text-white cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-emerald-600 shrink-0 transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}

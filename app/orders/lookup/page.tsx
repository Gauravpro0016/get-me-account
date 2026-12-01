"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  Download,
  Mail,
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  Eye,
  EyeOff,
  LifeBuoy,
} from "lucide-react";
import { APP_CONFIG } from "@/lib/config";
import { TurnstileWidget } from "@/components/TurnstileWidget";

type OrderItem = {
  orderId: string;
  email: string;
  amount: number;
  expectedAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  expectedUsd?: number;
  paidUsd?: number;
  remainingUsd?: number;
  parentOrderId?: string;
  quantity?: number;
  productId?: string;
  productName?: string;
  cartItems?: Array<{ productId: string; productName?: string; quantity: number; price?: number }>;
  status: "pending" | "underpaid" | "confirmed" | "failed" | "expired";
  createdAt: string;
  confirmedAt?: string;
  utr?: string;
  paymentMethod?: string;
  isEmailLookup?: boolean;
  gatewayVerifiedOnly?: boolean;
  deliveredCredentials?: Array<{
    email: string;
    emailPassword?: string;
    discordPassword?: string;
    password?: string;
    token?: string;
    domain?: string;
    twoFactorKey?: string;
    keyweb?: string;
  }>;
  emailStatus?: "pending" | "sent" | "opened" | "failed";
  emailSentAt?: string;
  emailOpened?: boolean;
};

function OrderLookupContent() {
  const searchParams = useSearchParams();
  const initialQuery =
    searchParams.get("query") ||
    searchParams.get("orderId") ||
    searchParams.get("order_id") ||
    searchParams.get("email") ||
    "";

  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [order, setOrder] = useState<OrderItem | null>(null);
  const [ordersList, setOrdersList] = useState<OrderItem[]>([]);
  const [copiedKey, setCopiedKey] = useState("");
  const [revealedPasswords, setRevealedPasswords] = useState<Set<string>>(new Set());
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [topupMethod, setTopupMethod] = useState<"upi" | "crypto">("upi");
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupError, setTopupError] = useState("");
  const [topupTurnstileToken, setTopupTurnstileToken] = useState("");
  const [topupTurnstileReady, setTopupTurnstileReady] = useState(false);
  const [topupTurnstileReset, setTopupTurnstileReset] = useState(0);
  const [topupSession, setTopupSession] = useState<{
    order_id: string;
    qr_url?: string;
    upi_intent?: string;
    checkout_url?: string;
    amount_inr: number;
    amount_usd?: number;
    method: "upi" | "crypto";
  } | null>(null);

  const performSearch = async (queryToSearch: string, silent: boolean = false) => {
    const q = queryToSearch.trim();
    if (!q) {
      setErrorMsg("Please enter an Order ID or Email address.");
      return;
    }

    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setErrorMsg("");
      setOrder(null);
      setOrdersList([]);
      setResendFeedback(null);
      setTopupSession(null);
      setTopupError("");
    }

    try {
      const res = await fetch(`/api/orders/lookup?query=${encodeURIComponent(q)}`, {
        cache: "no-store",
      });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};

      if (!res.ok) {
        if (!silent) {
          setErrorMsg(data.error || "Order not found. Please verify the ID or email entered.");
        }
        return;
      }

      if (data.type === "email") {
        if (data.orders.length === 0) {
          if (!silent) setErrorMsg(`No orders found associated with ${q}.`);
        } else if (data.orders.length === 1) {
          setOrder(data.orders[0]);
        } else {
          setOrdersList(data.orders);
        }
      } else if (data.type === "order") {
        setOrder(data.order);
        if (data.order?.status === "confirmed") {
          setTopupSession(null);
        }
      }
    } catch {
      if (!silent) {
        setErrorMsg("Network error while looking up order. Please check your connection.");
      }
    } finally {
      if (silent) setRefreshing(false);
      else setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      performSearch(initialQuery);
    }
  }, [initialQuery]);

  // Auto-sync pending / underpaid / expired orders live every 6s on Track Order
  useEffect(() => {
    if (!order) return;
    const shouldPoll =
      order.status === "pending" ||
      order.status === "underpaid" ||
      Boolean(topupSession);
    if (!shouldPoll) return;

    const timer = setInterval(() => {
      performSearch(order.orderId, true);
    }, 6000);
    return () => clearInterval(timer);
  }, [order?.orderId, order?.status, topupSession]);

  const handlePayRemainingBalance = async () => {
    if (!order) return;
    if (topupTurnstileReady && !topupTurnstileToken) {
      setTopupError("Please complete the Cloudflare security check first.");
      return;
    }

    setTopupLoading(true);
    setTopupError("");

    try {
      const endpoint =
        topupMethod === "crypto"
          ? "/api/crypto/create-order"
          : "/api/famgateway/create-order";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: order.email,
          parentOrderId: order.orderId,
          amount: order.remainingAmount || order.amount,
          quantity: 1,
          turnstileToken: topupTurnstileToken,
        }),
      });
      const raw = await res.text();
      const json = raw ? JSON.parse(raw) : {};
      if (!res.ok || json.error || !json.data) {
        setTopupError(json.error || "Could not create balance payment session.");
        setTopupTurnstileReset((n) => n + 1);
        return;
      }

      setTopupTurnstileReset((n) => n + 1);
      setTopupSession({
        order_id: json.data.order_id,
        qr_url: json.data.qr_url,
        upi_intent: json.data.upi_intent,
        checkout_url: json.data.checkout_url,
        amount_inr: json.data.amount_inr || json.data.amount || order.remainingAmount || 1,
        amount_usd: json.data.amount_usd,
        method: topupMethod,
      });

      if (topupMethod === "crypto" && typeof window !== "undefined") {
        const launchAtlos = () => {
          if ((window as any).atlos) {
            (window as any).atlos.Pay({
              merchantId: json.data.merchant_id || APP_CONFIG.atlosMerchantId || "ADK7QABYR0",
              orderId: json.data.order_id,
              orderAmount: json.data.amount_usd,
              orderCurrency: "USD",
              userEmail: order.email,
              theme: "light",
              onCompleted: () => performSearch(order.orderId, true),
            });
          }
        };
        if ((window as any).atlos) {
          launchAtlos();
        } else {
          const s = document.createElement("script");
          s.src = "https://atlos.io/packages/app/atlos.js";
          s.async = true;
          s.onload = launchAtlos;
          document.body.appendChild(s);
        }
      }
    } catch {
      setTopupError("Network error while launching balance payment.");
    } finally {
      setTopupLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performSearch(inputQuery);
  };

  const copyText = (text: string, key: string) => {
    if (!text) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2000);
    }
  };

  const togglePasswordVisibility = (key: string) => {
    setRevealedPasswords((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDownloadCredentials = (ord: OrderItem) => {
    const creds = ord.deliveredCredentials || [];
    if (creds.length === 0) return;

    let content = `=========================================\n`;
    content += `TRINITYMART ORDER #${ord.orderId}\n`;
    content += `Product: ${ord.productName || "Digital Asset"}\n`;
    content += `Date: ${new Date(ord.createdAt).toLocaleString()}\n`;
    content += `Amount: ₹${ord.amount}\n`;
    content += `Customer: ${ord.email}\n`;
    content += `=========================================\n\n`;

    creds.forEach((c, idx) => {
      content += `--- ACCOUNT #${idx + 1} ---\n`;
      content += `Email / Username: ${c.email}\n`;
      const pass = c.password || c.emailPassword || c.discordPassword;
      if (pass) content += `Password: ${pass}\n`;
      if (c.emailPassword && c.discordPassword) {
        content += `Email Password: ${c.emailPassword}\n`;
        content += `Discord Password: ${c.discordPassword}\n`;
      }
      if (c.domain) content += `Domain / Webmail: ${c.domain}\n`;
      if (c.token) content += `License Token: ${c.token}\n`;
      if (c.twoFactorKey) content += `2FA Key: ${c.twoFactorKey}\n`;
      if (c.keyweb) content += `Webmail URL: ${c.keyweb}\n`;
      content += `\n`;
    });

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `trinitymart_order_${ord.orderId}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleResendCredentials = async (ord: OrderItem) => {
    setResendingEmail(true);
    setResendFeedback(null);
    try {
      const res = await fetch("/api/orders/lookup/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: ord.orderId, email: ord.email }),
      });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (!res.ok) {
        setResendFeedback({ type: "error", text: data.error || "Failed to resend credentials." });
      } else {
        setResendFeedback({ type: "success", text: data.message || "Credentials resent successfully!" });
      }
    } catch {
      setResendFeedback({ type: "error", text: "Network error. Please try again later." });
    } finally {
      setResendingEmail(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 transition-colors duration-300">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Breadcrumb */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-pink-400 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>SSL Protected Order Portal</span>
          </div>
        </div>

        {/* Hero Header */}
        <div className="text-center space-y-3">
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white">
            Track Your Order &amp; Credentials
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
            Enter your Order ID (e.g. <span className="font-mono font-bold text-blue-700 dark:text-cyan-400">ORD-...</span>) or email address to check real-time payment confirmation and access your keys safely.
          </p>
        </div>

        {/* Search Input Box */}
        <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-sm">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder="Enter Order ID or Email address..."
                className="w-full pl-11 pr-4 py-3 bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 focus:border-blue-500 focus:bg-white dark:focus:bg-[#0d0f1a] rounded-xl text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition-all shadow-sm disabled:opacity-50 cursor-pointer shrink-0 flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Searching…</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Track Order</span>
                </>
              )}
            </button>
          </form>

          {errorMsg && (
            <div className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}
        </div>

        {/* Multiple Orders List */}
        {ordersList.length > 0 && !order && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Orders for {inputQuery} ({ordersList.length})
            </h2>
            <div className="grid grid-cols-1 gap-3">
              {ordersList.map((ord) => (
                <div
                  key={ord.orderId}
                  onClick={() => setOrder(ord)}
                  className="p-4 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 hover:border-blue-300 dark:hover:border-blue-500/40 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="font-bold text-blue-700 dark:text-blue-400">#{ord.orderId}</span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {new Date(ord.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">
                      {ord.productName || "Trinitymart Product"}{" "}
                      <span className="text-xs text-slate-500 dark:text-slate-400">(x{ord.quantity || 1})</span>
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3">
                    <div className="text-right">
                      <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">₹{ord.amount}</span>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase">
                        {ord.paymentMethod || "UPI"}
                      </span>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase ${
                        ord.status === "confirmed"
                          ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                          : ord.status === "pending"
                          ? "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
                          : "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                      }`}
                    >
                      {ord.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Single Order View */}
        {order && (
          <div className="space-y-6">
            {ordersList.length > 1 && (
              <button
                type="button"
                onClick={() => setOrder(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                &larr; Back to all orders
              </button>
            )}

            <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono text-lg font-extrabold text-blue-700 dark:text-blue-400">
                      #{order.orderId}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(order.orderId, "hero-order-id")}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {copiedKey === "hero-order-id" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Placed on {new Date(order.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {order.status === "confirmed" ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Confirmed &amp; Delivered
                    </span>
                  ) : order.status === "underpaid" ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      Less Amount Received — Pay Balance
                    </span>
                  ) : order.status === "pending" ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                      <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-pulse" />
                      Awaiting Payment Verification
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      {order.status}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => performSearch(order.orderId, true)}
                    disabled={refreshing || loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                    <span>{refreshing ? "Checking..." : "Refresh"}</span>
                  </button>
                </div>
              </div>

              {/* Milestones */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-center space-y-1">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">1. Order Placed</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Recorded</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-center space-y-1">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">2. Payment</span>
                  {order.status === "confirmed" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-500 mx-auto animate-pulse" />
                  )}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {order.status === "confirmed" ? "Verified" : "Pending"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-center space-y-1">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">3. Delivery</span>
                  {order.status === "confirmed" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  ) : (
                    <Clock className="w-4 h-4 text-slate-400 mx-auto" />
                  )}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {order.status === "confirmed" ? "Assigned" : "Queued"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-center space-y-1">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">4. Email Copy</span>
                  {order.emailOpened || order.emailStatus === "sent" ? (
                    <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 mx-auto" />
                  ) : (
                    <Clock className="w-4 h-4 text-slate-400 mx-auto" />
                  )}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {order.emailOpened ? "Opened" : order.emailStatus === "sent" ? "Sent" : "Pending"}
                  </span>
                </div>
              </div>

              {/* Order Key Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                  <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold block mb-1">Product</span>
                  <span className="font-bold text-slate-900 dark:text-white text-sm block truncate">
                    {order.productName || "Digital Key"}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">Qty: {order.quantity || 1}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                  <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold block mb-1">Amount Paid</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 text-base block">₹{order.amount}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    ~${((Number(order.amount) || 0) * (APP_CONFIG.inrToUsdRate || 0.0118)).toFixed(2)} USD
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                  <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold block mb-1">Method</span>
                  <span className="font-bold text-blue-700 dark:text-blue-400 text-sm block uppercase">
                    {order.paymentMethod === "crypto" ? "Crypto (Atlos)" : "UPI Gateway"}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate block">
                    {order.utr ? `Ref: ${order.utr}` : "Awaiting confirmation"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                  <span className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold block mb-1">Email</span>
                  <span className="font-bold text-slate-900 dark:text-white text-xs block truncate select-all">
                    {order.email}
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold">Protected Delivery</span>
                </div>
              </div>
            </div>

            {order.status === "confirmed" && (
              <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                      Delivered Credentials
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Copy or download your credentials below.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadCredentials(order)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .TXT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResendCredentials(order)}
                      disabled={resendingEmail}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{resendingEmail ? "Sending…" : "Resend Email"}</span>
                    </button>
                  </div>
                </div>

                {resendFeedback && (
                  <div
                    className={`p-3 rounded-xl text-xs font-medium border ${
                      resendFeedback.type === "success"
                        ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {resendFeedback.text}
                  </div>
                )}

                <div className="space-y-3">
                  {(order.deliveredCredentials || []).length === 0 ? (
                    <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-center space-y-3">
                      <ShieldCheck className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
                      {order.gatewayVerifiedOnly ? (
                        <>
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              Verified Directly on Atlos Gateway
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                              Your historical crypto payment is confirmed on Atlos (${order.paidUsd ?? order.expectedUsd} USD). Because this older order was created prior to the current order history archive, please contact support with your Order ID or TxID to retrieve credentials.
                            </p>
                          </div>
                          <Link
                            href="/support"
                            className="px-4 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-2"
                          >
                            <LifeBuoy className="w-4 h-4" />
                            <span>Contact Support</span>
                          </Link>
                        </>
                      ) : (
                        <>
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">Credentials Privacy Protected</p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                              For your security, email-only searches hide raw passwords. Search using your exact Order ID or resend the encrypted copy to your inbox.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleResendCredentials(order)}
                            disabled={resendingEmail}
                            className="px-4 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Mail className="w-4 h-4" />
                            <span>{resendingEmail ? "Sending..." : `Send Copy to ${order.email}`}</span>
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    (order.deliveredCredentials || []).map((cred, cIdx) => {
                      const credKey = `${order.orderId}-${cIdx}`;
                      const isPassVisible = revealedPasswords.has(credKey);
                      const effectivePass = cred.password || cred.emailPassword || cred.discordPassword;

                      return (
                        <div
                          key={cIdx}
                          className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-2.5 font-mono text-xs"
                        >
                          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
                            <span className="font-bold text-blue-700 dark:text-blue-400 uppercase text-[11px]">
                              Unit #{cIdx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const credText = `Email/User: ${cred.email}\nPassword: ${effectivePass || "N/A"}${cred.token ? `\nToken: ${cred.token}` : ""}${cred.twoFactorKey ? `\n2FA: ${cred.twoFactorKey}` : ""}`;
                                copyText(credText, `all-${credKey}`);
                              }}
                              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                            >
                              {copiedKey === `all-${credKey}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === `all-${credKey}` ? "Copied" : "Copy All"}</span>
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 dark:text-slate-400 text-[11px] w-20 shrink-0">Email / ID:</span>
                            <span className="text-slate-900 dark:text-white font-semibold truncate select-all flex-1">
                              {cred.email}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(cred.email, `em-${credKey}`)}
                              className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                            >
                              {copiedKey === `em-${credKey}` ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>

                          {effectivePass && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400 text-[11px] w-20 shrink-0">Password:</span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold truncate select-all flex-1">
                                {isPassVisible ? effectivePass : "••••••••••••"}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => togglePasswordVisibility(credKey)}
                                  className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                                >
                                  {isPassVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyText(effectivePass, `pw-${credKey}`)}
                                  className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                                >
                                  {copiedKey === `pw-${credKey}` ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </div>
                          )}

                          {cred.token && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400 text-[11px] w-20 shrink-0">Token / Key:</span>
                              <span className="text-blue-700 dark:text-blue-400 font-semibold truncate select-all flex-1">
                                {cred.token}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(cred.token || "", `tok-${credKey}`)}
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                              >
                                {copiedKey === `tok-${credKey}` ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          )}

                          {cred.twoFactorKey && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400 text-[11px] w-20 shrink-0">2FA Secret:</span>
                              <span className="text-amber-700 dark:text-amber-400 font-semibold truncate select-all flex-1">
                                {cred.twoFactorKey}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(cred.twoFactorKey || "", `2fa-${credKey}`)}
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                              >
                                {copiedKey === `2fa-${credKey}` ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {order.status === "underpaid" && (
              <div className="p-5 sm:p-7 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 space-y-5">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                      Less Amount Received — Pay Remaining Balance
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                      Your partial payment was recorded, but it is less than the total order value. Pay the remaining balance below and your credentials will deliver automatically.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">Cart Value</span>
                    <span className="text-base font-black text-slate-900 dark:text-white">₹{order.expectedAmount || order.amount}</span>
                    {order.expectedUsd !== undefined && (
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">${order.expectedUsd} USD</span>
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#0d0f1a] border border-emerald-200 dark:border-emerald-500/30">
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">Amount Received</span>
                    <span className="text-base font-black text-emerald-700 dark:text-emerald-300">₹{order.paidAmount ?? 0}</span>
                    {order.paidUsd !== undefined && (
                      <span className="block text-[11px] text-emerald-600 dark:text-emerald-400">${order.paidUsd} USD</span>
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#0d0f1a] border border-rose-300 dark:border-rose-500/40">
                    <span className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase block">Pay This More Amount</span>
                    <span className="text-lg font-black text-rose-700 dark:text-rose-300">₹{order.remainingAmount ?? 0}</span>
                    {order.remainingUsd !== undefined && (
                      <span className="block text-[11px] text-rose-600 dark:text-rose-400 font-bold">${order.remainingUsd} USD</span>
                    )}
                  </div>
                </div>

                {topupSession ? (
                  <div className="p-5 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-4 text-center">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Balance Order #{topupSession.order_id} • Pay{" "}
                      {topupSession.method === "crypto"
                        ? `$${topupSession.amount_usd} USD`
                        : `₹${topupSession.amount_inr} INR`}
                    </p>
                    {topupSession.qr_url && (
                      <div className="w-44 h-44 mx-auto rounded-2xl overflow-hidden bg-white p-2 border border-slate-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={topupSession.qr_url} alt="Remaining Balance UPI QR" className="w-full h-full object-contain" />
                      </div>
                    )}
                    {topupSession.upi_intent && (
                      <a
                        href={topupSession.upi_intent}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                      >
                        Open UPI App to Pay ₹{topupSession.amount_inr}
                      </a>
                    )}
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      Checking payment automatically every 6 seconds…
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setTopupMethod("upi")}
                        className={`py-2.5 px-4 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                          topupMethod === "upi"
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "bg-white dark:bg-[#0d0f1a] border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        Pay Remaining via UPI (₹{order.remainingAmount ?? order.amount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTopupMethod("crypto")}
                        className={`py-2.5 px-4 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                          topupMethod === "crypto"
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "bg-white dark:bg-[#0d0f1a] border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        Pay Remaining via Crypto ($
                        {order.remainingUsd ??
                          ((order.remainingAmount ?? order.amount) * (APP_CONFIG.inrToUsdRate || 0.0118)).toFixed(2)}
                        )
                      </button>
                    </div>

                    <TurnstileWidget
                      onVerify={(token) => {
                        setTopupTurnstileToken(token);
                        if (token && topupError.includes("Cloudflare")) setTopupError("");
                      }}
                      onReadyChange={setTopupTurnstileReady}
                      resetTrigger={topupTurnstileReset}
                    />

                    {topupError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">{topupError}</p>
                    )}

                    <button
                      type="button"
                      onClick={handlePayRemainingBalance}
                      disabled={topupLoading || (topupTurnstileReady && !topupTurnstileToken)}
                      className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {topupLoading ? "Creating Payment..." : `Pay Remaining ₹${order.remainingAmount ?? order.amount} Now`}
                    </button>
                  </div>
                )}
              </div>
            )}

            {(order.status === "pending" || order.status === "expired" || order.status === "failed") && (
              <div className="p-5 sm:p-6 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 space-y-4">
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-amber-900 dark:text-amber-200">
                      {order.status === "pending" ? "Payment Verification in Progress" : "Session Timed Out? Sync Live Status"}
                    </h3>
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      If you already completed payment (even after the checkout timer expired), click Refresh Status — we check the live gateway directly and auto-send your delivery email immediately.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => performSearch(order.orderId, true)}
                    disabled={loading || refreshing}
                    className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? "animate-spin" : ""}`} />
                    <span>{refreshing ? "Checking Gateway..." : "Refresh Status"}</span>
                  </button>
                  <Link
                    href="/support"
                    className="px-4 py-2 rounded-full bg-white dark:bg-white/10 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold text-xs flex items-center gap-1.5"
                  >
                    <LifeBuoy className="w-3.5 h-3.5" />
                    <span>Open Support Ticket</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Support Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left shadow-xs">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Need help finding your order or activation?
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Submit a ticket directly to our MongoDB support desk or chat with our team 24/7.
            </p>
          </div>
          <Link
            href="/support"
            className="px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all flex items-center gap-2 shrink-0"
          >
            <LifeBuoy className="w-4 h-4" />
            <span>Visit Support Center</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function OrderLookupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8fafc] dark:bg-[#090910] flex items-center justify-center text-slate-500 dark:text-slate-400 text-sm">
          Loading Order Lookup Portal…
        </div>
      }
    >
      <OrderLookupContent />
    </Suspense>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { APP_CONFIG } from "@/lib/config";

export interface AdminCredential {
  id?: string;
  email: string;
  emailPassword?: string;
  discordPassword?: string;
  password?: string;
  token?: string;
  domain?: string;
  twoFactorKey?: string;
  keyweb?: string;
}

export interface AdminOrder {
  orderId: string;
  email: string;
  amount: number;
  expectedAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  expectedUsd?: number;
  paidUsd?: number;
  remainingUsd?: number;
  quantity?: number;
  productId?: string;
  productName?: string;
  status: "pending" | "underpaid" | "confirmed" | "failed" | "expired";
  createdAt: string;
  confirmedAt?: string;
  utr?: string;
  senderName?: string;
  paymentMethod?: string;
  deliveredCredential?: AdminCredential;
  deliveredCredentials?: AdminCredential[];
  emailStatus?: "pending" | "sent" | "opened" | "failed";
  emailSentAt?: string;
  emailRecipient?: string;
  emailMessageId?: string;
  emailError?: string;
  emailOpened?: boolean;
  emailOpenedAt?: string;
  emailOpenCount?: number;
  emailConfirmedManually?: boolean;
  emailResentCount?: number;
}

interface AdminOrdersSectionProps {
  orders: AdminOrder[];
  loading: boolean;
  adminPassword: string;
  sessionToken: string;
  onRefresh: (forceSync?: boolean) => Promise<void> | void;
}

export function AdminOrdersSection({
  orders,
  loading,
  adminPassword,
  sessionToken,
  onRefresh,
}: AdminOrdersSectionProps) {
  const inrRate = APP_CONFIG.inrToUsdRate || 0.01;

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "confirmed" | "pending" | "underpaid" | "failed">("all");
  const [methodFilter, setMethodFilter] = useState<"all" | "upi" | "crypto">("all");

  // Database + Gateway Payment Lookup by Txn ID / Order ID
  const [txnQuery, setTxnQuery] = useState("");
  const [txnGateway, setTxnGateway] = useState<"auto" | "crypto" | "upi">("auto");
  const [txnLoading, setTxnLoading] = useState(false);
  const [txnError, setTxnError] = useState("");
  const [txnResult, setTxnResult] = useState<any>(null);
  const [txnEmailInput, setTxnEmailInput] = useState("");
  const [txnFulfilling, setTxnFulfilling] = useState(false);
  const [txnActionMsg, setTxnActionMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Per-row action state
  const [actionBanner, setActionBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState("");
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());

  // Audit / Resend / Manual Fulfill Modal
  const [auditOrder, setAuditOrder] = useState<AdminOrder | null>(null);
  const [customEmail, setCustomEmail] = useState("");
  const [customCredsMode, setCustomCredsMode] = useState(false);
  const [customCredEmail, setCustomCredEmail] = useState("");
  const [customCredPass, setCustomCredPass] = useState("");
  const [customCredToken, setCustomCredToken] = useState("");
  const [customCredPin, setCustomCredPin] = useState("");
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditMsg, setAuditMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const authHeaders = () => ({
    "Content-Type": "application/json",
    ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
    ...(adminPassword ? { "x-admin-password": adminPassword } : {}),
  });

  const copyText = (val: string, key: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  const toggleReveal = (key: string) => {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const getMethod = (ord: AdminOrder): "crypto" | "upi" => {
    if (ord.paymentMethod === "crypto" || ord.paymentMethod === "crypto_atlos") return "crypto";
    if (ord.paymentMethod === "upi") return "upi";
    if (
      ord.orderId.startsWith("ORD-CR-") ||
      ord.orderId.startsWith("crypto_") ||
      Boolean(ord.utr && (ord.utr.startsWith("CRYPTO:") || ord.utr.startsWith("0x") || ord.utr.length > 20))
    ) {
      return "crypto";
    }
    return "upi";
  };

  const handleCheckTxn = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!txnQuery.trim()) {
      setTxnError("Enter an Order ID, Blockchain TxID, or 12-digit UPI UTR.");
      return;
    }

    setTxnLoading(true);
    setTxnError("");
    setTxnResult(null);
    setTxnActionMsg(null);

    try {
      const res = await fetch("/api/admin/verify-payment", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
        body: JSON.stringify({ query: txnQuery.trim(), gateway: txnGateway }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || "Failed to inspect database and gateway.");
      }
      setTxnResult(data);
      setTxnEmailInput(data.matchedOrder?.email || data.orderData?.email || data.orderMeta?.email || "");
    } catch (err: any) {
      setTxnError(err?.message || "Lookup failed.");
    } finally {
      setTxnLoading(false);
    }
  };

  const handleFulfillFromLookup = async () => {
    if (!txnResult) return;
    const orderId = txnResult.resolvedOrderId || txnResult.matchedOrder?.orderId || txnResult.query;
    const email = txnEmailInput.trim();
    if (!email) {
      setTxnActionMsg({ type: "error", text: "Customer email is required to dispatch credentials." });
      return;
    }
    setTxnFulfilling(true);
    setTxnActionMsg(null);
    try {
      const res = await fetch("/api/admin/orders/fulfill", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
        body: JSON.stringify({
          orderId,
          email,
          action: txnResult.gateway === "crypto" ? "check_crypto" : "check_upi",
          method: txnResult.gateway,
          txHash: txnResult.detectedTxid,
          utr: txnResult.detectedUtr || (txnResult.detectedTxid ? `CRYPTO:${txnResult.detectedTxid}` : undefined),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || "Could not fulfill order.");
      }
      setTxnActionMsg({ type: "success", text: data.message || "Payment verified & fulfilled!" });
      setTxnResult((prev: any) => ({ ...prev, alreadyFulfilled: true, status: "confirmed" }));
      await onRefresh(true);
    } catch (err: any) {
      setTxnActionMsg({ type: "error", text: err?.message || "Fulfillment failed." });
    } finally {
      setTxnFulfilling(false);
    }
  };

  const handleCheckGateway = async (ord: AdminOrder) => {
    const method = getMethod(ord);
    setBusyOrderId(ord.orderId);
    setActionBanner(null);
    try {
      const res = await fetch("/api/admin/orders/fulfill", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
        body: JSON.stringify({
          orderId: ord.orderId,
          email: ord.email,
          action: method === "crypto" ? "check_crypto" : "check_upi",
          method,
        }),
      });
      const data = await res.json().catch(() => ({}));
      setActionBanner({
        type: data.success ? "success" : "error",
        text: data.message || data.error || "Gateway check completed.",
      });
      if (data.success) await onRefresh(true);
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || "Gateway check failed." });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleFulfillStock = async (ord: AdminOrder) => {
    setBusyOrderId(ord.orderId);
    setActionBanner(null);
    try {
      const res = await fetch("/api/admin/orders/fulfill", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
        body: JSON.stringify({ orderId: ord.orderId, email: ord.email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Fulfillment failed");
      setActionBanner({ type: "success", text: `Fulfilled #${ord.orderId} & sent credentials to ${ord.email}` });
      await onRefresh(false);
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || "Fulfillment error." });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleResendEmail = async () => {
    if (!auditOrder) return;
    setAuditBusy(true);
    setAuditMsg(null);
    try {
      const res = await fetch("/api/admin/orders/resend-email", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
        body: JSON.stringify({
          orderId: auditOrder.orderId,
          email: customEmail.trim() || auditOrder.email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to resend email.");
      setAuditMsg({ type: "success", text: `Credentials sent to ${customEmail.trim() || auditOrder.email}` });
      await onRefresh(false);
    } catch (err: any) {
      setAuditMsg({ type: "error", text: err?.message || "Failed to resend email." });
    } finally {
      setAuditBusy(false);
    }
  };

  const handleManualCustomFulfill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auditOrder || !customCredEmail.trim()) return;
    setAuditBusy(true);
    setAuditMsg(null);
    try {
      const res = await fetch("/api/admin/orders/fulfill", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
        body: JSON.stringify({
          orderId: auditOrder.orderId,
          email: customEmail.trim() || auditOrder.email,
          customCredentials: [
            {
              email: customCredEmail.trim(),
              password: customCredPass.trim() || undefined,
              token: customCredToken.trim() || undefined,
              twoFactorKey: customCredPin.trim() || undefined,
            },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Custom fulfillment failed.");
      setAuditMsg({ type: "success", text: "Custom credentials assigned & emailed!" });
      setCustomCredsMode(false);
      await onRefresh(false);
    } catch (err: any) {
      setAuditMsg({ type: "error", text: err?.message || "Failed to assign custom credentials." });
    } finally {
      setAuditBusy(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all") {
        if (statusFilter === "failed") {
          if (o.status !== "failed" && o.status !== "expired") return false;
        } else if (o.status !== statusFilter) {
          return false;
        }
      }
      if (methodFilter !== "all" && getMethod(o) !== methodFilter) return false;
      if (!q) return true;
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        (o.utr && o.utr.toLowerCase().includes(q)) ||
        (o.productName && o.productName.toLowerCase().includes(q))
      );
    });
  }, [orders, searchQuery, statusFilter, methodFilter]);

  return (
    <div className="space-y-6">
      {/* 1. CHECK PAYMENT FROM DATABASE & GATEWAY BY TXN ID */}
      <div className="rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2">
              <Search className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Check Payment from Database &amp; Gateway</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Search MongoDB records and live Atlos / FamGateway status by Order ID, Crypto TxID Hash, or UPI UTR.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/15 self-start sm:self-auto">
            {(["auto", "crypto", "upi"] as const).map((gw) => (
              <button
                key={gw}
                type="button"
                onClick={() => setTxnGateway(gw)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                  txnGateway === gw
                    ? "bg-emerald-600 text-white"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                }`}
              >
                {gw}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCheckTxn} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={txnQuery}
            onChange={(e) => setTxnQuery(e.target.value)}
            placeholder="Enter Txn ID, Hash (0x...), Order ID (ORD-...), or 12-digit UTR..."
            className="flex-1 h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs sm:text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={txnLoading}
            className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            {txnLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>{txnLoading ? "Checking DB..." : "Check Txn / Order"}</span>
          </button>
        </form>

        {txnError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{txnError}</span>
          </div>
        )}

        {txnActionMsg && (
          <div
            className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
              txnActionMsg.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
            }`}
          >
            {txnActionMsg.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{txnActionMsg.text}</span>
          </div>
        )}

        {txnResult && (
          <div className="rounded-xl bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-200 dark:border-emerald-500/15">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold uppercase text-[11px] border ${
                    txnResult.isPaid
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  }`}
                >
                  {txnResult.status}
                </span>
                <span className="px-2 py-0.5 rounded bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 font-mono">
                  {txnResult.databaseFound ? "Found in MongoDB" : "Not in Local DB"}
                </span>
                <span className="font-mono text-zinc-500 dark:text-zinc-400">
                  {txnResult.gateway === "crypto" ? "Crypto (Atlos)" : "UPI (FamGateway)"}
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {txnResult.alreadyFulfilled ? "Credentials Delivered" : "Awaiting Fulfillment"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/15">
                <span className="text-[10px] text-zinc-500 uppercase block">Order ID</span>
                <span className="font-bold text-zinc-900 dark:text-white break-all">{txnResult.resolvedOrderId}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/15">
                <span className="text-[10px] text-zinc-500 uppercase block">Customer Email</span>
                <span className="font-semibold text-zinc-900 dark:text-white break-all">
                  {txnResult.matchedOrder?.email || txnResult.orderData?.email || txnResult.orderMeta?.email || "—"}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/15">
                <span className="text-[10px] text-zinc-500 uppercase block">Detected Amount</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {txnResult.detectedAmount !== undefined
                    ? txnResult.gateway === "crypto"
                      ? `$${txnResult.detectedAmount} (~₹${Math.round(txnResult.detectedAmount / inrRate)})`
                      : `₹${txnResult.detectedAmount}`
                    : txnResult.matchedOrder?.amount
                      ? `₹${txnResult.matchedOrder.amount}`
                      : "—"}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/15 sm:col-span-3">
                <span className="text-[10px] text-zinc-500 uppercase block">Txn Hash / UTR &amp; Email Track</span>
                <span className="text-zinc-900 dark:text-zinc-100 break-all block">
                  {txnResult.detectedTxid || txnResult.detectedUtr || txnResult.matchedOrder?.utr || "—"}
                  {txnResult.emailTrack?.status ? ` • Email: ${txnResult.emailTrack.status}` : ""}
                </span>
              </div>
            </div>

            {txnResult.isPaid && !txnResult.alreadyFulfilled && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="email"
                  value={txnEmailInput}
                  onChange={(e) => setTxnEmailInput(e.target.value)}
                  placeholder="Customer email to deliver credentials..."
                  className="flex-1 h-9 px-3 rounded-lg bg-white dark:bg-[#0c1410] border border-emerald-500/30 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleFulfillFromLookup}
                  disabled={txnFulfilling}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{txnFulfilling ? "Fulfilling..." : "Fulfill & Email"}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. ORDERS INFORMATION TABLE */}
      <div className="rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-emerald-500/15 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                Orders Information ({filteredOrders.length})
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Real-time customer orders, credentials delivery status, and payment references.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRefresh(true)}
              disabled={loading}
              className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Syncing..." : "Sync Gateways"}</span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row gap-2.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter orders by ID, email, product, UTR/TxHash..."
              className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono focus:outline-none focus:border-emerald-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {(["all", "confirmed", "pending", "underpaid", "failed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer border transition-colors ${
                    statusFilter === st
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-zinc-50 dark:bg-[#08100c] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-emerald-500/15"
                  }`}
                >
                  {st}
                </button>
              ))}
              {(["all", "upi", "crypto"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethodFilter(m)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold uppercase cursor-pointer border transition-colors ${
                    methodFilter === m
                      ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                      : "bg-zinc-50 dark:bg-[#08100c] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-emerald-500/15"
                  }`}
                >
                  {m === "all" ? "All Pay" : m}
                </button>
              ))}
            </div>
          </div>

          {actionBanner && (
            <div
              className={`p-2.5 rounded-lg text-xs border flex items-center justify-between gap-2 ${
                actionBanner.type === "success"
                  ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
              }`}
            >
              <span>{actionBanner.text}</span>
              <button type="button" onClick={() => setActionBanner(null)} className="text-xs px-1 cursor-pointer">
                ✕
              </button>
            </div>
          )}
        </div>

        {/* Responsive Orders List */}
        {filteredOrders.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No orders match the current filter.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-emerald-500/15">
            {filteredOrders.map((ord) => {
              const method = getMethod(ord);
              const creds =
                ord.deliveredCredentials && ord.deliveredCredentials.length > 0
                  ? ord.deliveredCredentials
                  : ord.deliveredCredential
                    ? [ord.deliveredCredential]
                    : [];
              const unresolved = ord.status !== "confirmed";

              return (
                <div key={ord.orderId} className="p-4 sm:p-5 space-y-3 hover:bg-zinc-50/70 dark:hover:bg-[#08100c]/70 transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          #{ord.orderId}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(ord.orderId, `id-${ord.orderId}`)}
                          className="text-[11px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 cursor-pointer"
                        >
                          {copiedKey === `id-${ord.orderId}` ? <Check className="w-3 h-3 text-emerald-500 inline" /> : <Copy className="w-3 h-3 inline" />}
                        </button>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            ord.status === "confirmed"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                              : ord.status === "pending"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30"
                          }`}
                        >
                          {ord.status}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-[#08100c] text-[10px] font-mono border border-zinc-200 dark:border-emerald-500/20">
                          {method === "crypto" ? <Coins className="w-3 h-3" /> : <CreditCard className="w-3 h-3" />}
                          <span>{method === "crypto" ? "Crypto (Atlos)" : "UPI"}</span>
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {new Date(ord.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100 select-all">
                          {ord.email}
                        </span>
                        <span className="text-zinc-600 dark:text-zinc-300 font-semibold">
                          {ord.productName || "Digital Product"} (x{ord.quantity || 1})
                        </span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          ₹{ord.amount} (~${(Number(ord.amount || 0) * inrRate).toFixed(2)})
                        </span>
                        {ord.utr && (
                          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[260px] select-all">
                            Ref: {ord.utr}
                          </span>
                        )}
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Email: <strong className="text-zinc-800 dark:text-zinc-200">{ord.emailOpened ? "Opened" : ord.emailStatus || "pending"}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {unresolved && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleFulfillStock(ord)}
                            disabled={busyOrderId === ord.orderId}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busyOrderId === ord.orderId ? "..." : "Fulfill & Deliver"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCheckGateway(ord)}
                            disabled={busyOrderId === ord.orderId}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-[#08100c] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-zinc-200 dark:border-emerald-500/20 text-[11px] font-semibold cursor-pointer"
                          >
                            {method === "crypto" ? "Check Crypto" : "Check UPI"}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAuditOrder(ord);
                          setCustomEmail(ord.email);
                          setAuditMsg(null);
                          setCustomCredsMode(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-[#08100c] hover:bg-zinc-200 dark:hover:bg-emerald-500/10 border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium cursor-pointer"
                      >
                        Audit &amp; Resend
                      </button>
                    </div>
                  </div>

                  {creds.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                      {creds.map((c, idx) => {
                        const k = `${ord.orderId}-${idx}`;
                        const pass = c.password || c.emailPassword || c.discordPassword;
                        const shown = revealedKeys.has(k);
                        return (
                          <div
                            key={k}
                            className="p-2.5 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/15 text-[11px] font-mono space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100 select-all">
                                {c.email}
                              </span>
                              <button type="button" onClick={() => copyText(c.email, `ce-${k}`)} className="cursor-pointer">
                                {copiedKey === `ce-${k}` ? "✓" : <Copy className="w-3 h-3 text-zinc-400" />}
                              </button>
                            </div>
                            {pass && (
                              <div className="flex items-center justify-between gap-2 text-zinc-600 dark:text-zinc-400">
                                <span className="truncate select-all">{shown ? pass : "••••••••"}</span>
                                <div className="flex items-center gap-1.5">
                                  <button type="button" onClick={() => toggleReveal(k)} className="cursor-pointer">
                                    {shown ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                  </button>
                                  <button type="button" onClick={() => copyText(pass, `cp-${k}`)} className="cursor-pointer">
                                    {copiedKey === `cp-${k}` ? "✓" : <Copy className="w-3 h-3" />}
                                  </button>
                                </div>
                              </div>
                            )}
                            {c.token && (
                              <div className="truncate text-emerald-600 dark:text-emerald-400 select-all">
                                Key: {c.token}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Audit & Resend / Custom Credential Modal */}
      {auditOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/25 p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-emerald-500/15">
              <div>
                <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                  Order #{auditOrder.orderId}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Resend credentials or assign manual fulfillment
                </p>
              </div>
              <button type="button" onClick={() => setAuditOrder(null)} className="px-2 py-1 text-sm cursor-pointer">
                ✕
              </button>
            </div>

            {auditMsg && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  auditMsg.type === "success"
                    ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                    : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
                }`}
              >
                {auditMsg.text}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-semibold block">Recipient Email</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={customEmail}
                  onChange={(e) => setCustomEmail(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleResendEmail}
                  disabled={auditBusy}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{auditBusy ? "..." : "Resend"}</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-emerald-500/15 space-y-3">
              <button
                type="button"
                onClick={() => setCustomCredsMode((v) => !v)}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{customCredsMode ? "Hide Custom Credentials Form" : "Assign Custom Credentials Manually"}</span>
              </button>

              {customCredsMode && (
                <form onSubmit={handleManualCustomFulfill} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    value={customCredEmail}
                    onChange={(e) => setCustomCredEmail(e.target.value)}
                    placeholder="Account Email / Username *"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={customCredPass}
                    onChange={(e) => setCustomCredPass(e.target.value)}
                    placeholder="Password (optional)"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={customCredToken}
                    onChange={(e) => setCustomCredToken(e.target.value)}
                    placeholder="License Key / Token (optional)"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={customCredPin}
                    onChange={(e) => setCustomCredPin(e.target.value)}
                    placeholder="2FA / PIN (optional)"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={auditBusy}
                    className="w-full h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Save Custom Credentials &amp; Send Email</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useEffect, useCallback, useMemo, Fragment } from "react";
import { AdminProductsManager } from "@/components/AdminProductsManager";
import { AdminCouponsManager } from "@/components/AdminCouponsManager";
import { AdminEmailSettings } from "@/components/AdminEmailSettings";
import { AdminPaymentLookupModal } from "@/components/AdminPaymentLookupModal";
import { AdminRecoveryManager } from "@/components/AdminRecoveryManager";
import { AdminBotManager } from "@/components/AdminBotManager";
import { AdminSupportManager } from "@/components/AdminSupportManager";
import { APP_CONFIG } from "@/lib/config";
import { useTheme } from "@/lib/theme-context";
import { Sun, Moon, Monitor } from "lucide-react";

type Credential = {
  id: string;
  email: string;
  emailPassword?: string;
  discordPassword?: string;
  password?: string;
  token?: string;
  domain?: string;
  twoFactorKey?: string;
  keyweb?: string;
  addedAt: string;
};

type StoredOrder = {
  orderId: string;
  email: string;
  amount: number;
  quantity?: number;
  productId?: string;
  productName?: string;
  cartItems?: Array<{ productId: string; productName?: string; quantity: number; price?: number }>;
  status: "pending" | "confirmed" | "failed" | "expired";
  createdAt: string;
  confirmedAt?: string;
  utr?: string;
  senderName?: string;
  paymentMethod?: "upi" | "crypto" | string;
  deliveredCredential?: {
    email: string;
    emailPassword?: string;
    discordPassword?: string;
    password?: string;
    token?: string;
    domain?: string;
    twoFactorKey?: string;
    keyweb?: string;
  };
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
  // ── Email delivery & tracking fields ──
  emailStatus?: "pending" | "sent" | "opened" | "failed";
  emailSentAt?: string;
  emailRecipient?: string;
  emailMessageId?: string;
  emailDeliveryResponse?: string;
  emailError?: string;
  emailOpened?: boolean;
  emailOpenedAt?: string;
  emailLastOpenedAt?: string;
  emailOpenCount?: number;
  emailClientUserAgent?: string;
  emailClientIp?: string;
  emailConfirmedManually?: boolean;
  emailResentCount?: number;
  emailLastResentAt?: string;
};

type Status = "idle" | "loading" | "error" | "success";
type DateFilterType = "all" | "today" | "yesterday" | "last7days" | "last30days" | "thisMonth" | "custom";

function getLocalDateKey(dateInput: string | number | Date): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "Unknown Date";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateHeader(dateKey: string): string {
  if (dateKey === "Unknown Date") return "Unknown Date";
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday);

  if (dateKey === todayKey) {
    return "Today — " + now.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  }
  if (dateKey === yesterdayKey) {
    return "Yesterday — " + yesterday.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  }
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetDate = new Date(y, m - 1, d);
  return targetDate.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

type DateGroup = {
  dateKey: string;
  label: string;
  orders: StoredOrder[];
  totalAmount: number;
  confirmedCount: number;
  pendingCount: number;
  failedCount: number;
};

export default function AdminPage() {
  const { theme, preference, setTheme } = useTheme();
  const cycleAdminTheme = () => {
    if (preference === "auto") setTheme(theme === "dark" ? "light" : "dark");
    else if (preference === "light") setTheme("dark");
    else setTheme("auto");
  };

  // ── Auth state ───────────────────────────────────────────────────────────
  const [password, setPassword] = useState("");
  const [authInput, setAuthInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authenticated, setAuthenticated] = useState(false);

  // ── Navigation Tab ───────────────────────────────────────────────────────
  const [tab, setTab] = useState<"orders" | "recovery" | "products" | "coupons" | "email" | "bot" | "support">("orders");
  const [isNavExpanded, setIsNavExpanded] = useState(false);

  // ── Search & Filter state ────────────────────────────────────────────────
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<"all" | "confirmed" | "pending" | "failed">("all");
  const [orderEmailFilter, setOrderEmailFilter] = useState<"all" | "opened" | "sent" | "failed" | "pending">("all");
  const [orderMethodFilter, setOrderMethodFilter] = useState<"all" | "upi" | "crypto">("all");
  const [orderDateFilter, setOrderDateFilter] = useState<DateFilterType>("all");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [orderSortDirection, setOrderSortDirection] = useState<"desc" | "asc">("desc");
  const [groupByDate, setGroupByDate] = useState(true);
  const [stockSearch, setStockSearch] = useState("");

  // ── Credential pool state ────────────────────────────────────────────────
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [fetchStatus, setFetchStatus] = useState<Status>("idle");

  // ── Orders state ─────────────────────────────────────────────────────────
  const [orders, setOrders] = useState<StoredOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderViewMode, setOrderViewMode] = useState<"cards" | "split" | "table">("cards");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [revealedOrderCreds, setRevealedOrderCreds] = useState<Set<string>>(new Set());
  const [revealedOrderEmailCreds, setRevealedOrderEmailCreds] = useState<Set<string>>(new Set());
  const [revealedOrderDiscordCreds, setRevealedOrderDiscordCreds] = useState<Set<string>>(new Set());

  // ── Email Tracking & Audit Modal state ───────────────────────────────────
  const [auditModalOrder, setAuditModalOrder] = useState<StoredOrder | null>(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCustomEmail, setResendCustomEmail] = useState("");
  const [resendStatusMsg, setResendStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [togglingManualReceipt, setTogglingManualReceipt] = useState(false);
  const [copiedAuditKey, setCopiedAuditKey] = useState<string>("");

  // ── Order Direct Fulfillment & Gateway Verification state ────────────────
  const [fulfillingOrderId, setFulfillingOrderId] = useState<string | null>(null);
  const [checkingGatewayOrderId, setCheckingGatewayOrderId] = useState<string | null>(null);
  const [checkingGatewayMethod, setCheckingGatewayMethod] = useState<"upi" | "crypto" | null>(null);
  const [showPaymentLookupModal, setShowPaymentLookupModal] = useState(false);
  const [paymentLookupInitialQuery, setPaymentLookupInitialQuery] = useState("");
  const [showCustomInputs, setShowCustomInputs] = useState(false);
  const [customLoginInput, setCustomLoginInput] = useState("");
  const [customPasswordInput, setCustomPasswordInput] = useState("");
  const [customTokenInput, setCustomTokenInput] = useState("");
  const [custom2faInput, setCustom2faInput] = useState("");

  // ── Maintenance Mode (Emergency Turn Off Website) state ────────────────
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceReason, setMaintenanceReason] = useState("");
  const [maintenanceLoading, setMaintenanceLoading] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [maintenanceReasonInput, setMaintenanceReasonInput] = useState("");
  const [maintenanceFeedback, setMaintenanceFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // ── Admin Session & IP Tracking state ──────────────────────────────────
  const [sessionToken, setSessionToken] = useState("");
  const [adminIp, setAdminIp] = useState("");
  const [activeSessions, setActiveSessions] = useState<Array<{
    id: string;
    fullId: string;
    ip: string;
    userAgent: string;
    createdAt: string;
    lastActiveAt: string;
    isCurrent: boolean;
  }>>([]);
  const [showSessionsModal, setShowSessionsModal] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsFeedback, setSessionsFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // ── Add form state ───────────────────────────────────────────────────────
  const [newEmail, setNewEmail] = useState("");
  const [newEmailPassword, setNewEmailPassword] = useState("");
  const [newDiscordPassword, setNewDiscordPassword] = useState("");
  const [newToken, setNewToken] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newTwoFactorKey, setNewTwoFactorKey] = useState("");
  const [newKeyweb, setNewKeyweb] = useState("");
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [showDiscordPassword, setShowDiscordPassword] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [addStatus, setAddStatus] = useState<Status>("idle");
  const [addError, setAddError] = useState("");

  // ── Bulk import state ────────────────────────────────────────────────────
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkStatus, setBulkStatus] = useState<Status>("idle");
  const [bulkMsg, setBulkMsg] = useState("");

  // ── Delete state ─────────────────────────────────────────────────────────
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // ── Visible secrets in tables ────────────────────────────────────────────
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [revealedEmailIds, setRevealedEmailIds] = useState<Set<string>>(new Set());
  const [revealedDiscordIds, setRevealedDiscordIds] = useState<Set<string>>(new Set());
  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(new Set());
  const [revealed2fa, setRevealed2fa] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string>("");

  // On mount, verify existing session or restore saved password
  useEffect(() => {
    let isMounted = true;
    const checkExistingSession = async () => {
      try {
        const res = await fetch("/api/admin/auth/sessions");
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.success) {
            if (data.currentIp) setAdminIp(data.currentIp);
            if (data.currentSession?.id) setSessionToken(data.currentSession.id);
            const savedPwd = sessionStorage.getItem("adminPwd") || "";
            if (savedPwd) setPassword(savedPwd);
            setAuthenticated(true);
            return;
          }
        }
      } catch {}

      // Fallback: check sessionStorage
      try {
        const saved = sessionStorage.getItem("adminPwd");
        if (saved && saved.trim() && isMounted) {
          setPassword(saved.trim());
          setAuthenticated(true);
        }
      } catch {}
    };

    checkExistingSession();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await fetch("/api/admin/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: sessionToken }),
      });
    } catch {}

    try {
      sessionStorage.removeItem("adminPwd");
      sessionStorage.removeItem("adminSessionToken");
    } catch {}

    setPassword("");
    setSessionToken("");
    setAdminIp("");
    setActiveSessions([]);
    setShowSessionsModal(false);
    setAuthenticated(false);
    setAuthInput("");
    setAuthError("");
    setOrders([]);
    setCredentials([]);
  }, [sessionToken]);

  const handleLogin = async () => {
    setAuthError("");
    const cleanInput = authInput.trim();
    if (!cleanInput) {
      setAuthError("Please enter your admin password.");
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: cleanInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setAuthError(data.error || "Too many attempts. Your IP has been temporarily rate-limited.");
        setAuthLoading(false);
        return;
      }
      if (!res.ok) {
        setAuthError(data.error || "Wrong password. Try again.");
        setAuthLoading(false);
        return;
      }

      try {
        sessionStorage.setItem("adminPwd", cleanInput);
        if (data.token) {
          sessionStorage.setItem("adminSessionToken", data.token);
        }
      } catch {}

      setPassword(cleanInput);
      if (data.token) setSessionToken(data.token);
      if (data.session?.ip) setAdminIp(data.session.ip);
      setAuthenticated(true);
    } catch {
      setAuthError("Connection error while authenticating. Check your server.");
    } finally {
      setAuthLoading(false);
    }
  };

  const fetchSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsFeedback(null);
    try {
      const res = await fetch("/api/admin/auth/sessions", {
        headers: {
          ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
          ...(password ? { "x-admin-password": password } : {}),
        },
      });
      if (res.ok) {
        const data = await res.json();
        setActiveSessions(data.sessions || []);
        if (data.currentIp) setAdminIp(data.currentIp);
      } else {
        setSessionsFeedback({ type: "error", text: "Failed to load active sessions." });
      }
    } catch {
      setSessionsFeedback({ type: "error", text: "Network error fetching sessions." });
    } finally {
      setSessionsLoading(false);
    }
  }, [sessionToken, password]);

  const handleRevokeSingleSession = async (tokenToRevoke: string) => {
    setSessionsLoading(true);
    setSessionsFeedback(null);
    try {
      const res = await fetch(`/api/admin/auth/sessions?token=${encodeURIComponent(tokenToRevoke)}`, {
        method: "DELETE",
        headers: {
          ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
          ...(password ? { "x-admin-password": password } : {}),
        },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSessionsFeedback({ type: "success", text: "Session terminated successfully." });
        await fetchSessions();
      } else {
        setSessionsFeedback({ type: "error", text: data.error || "Failed to terminate session." });
      }
    } catch {
      setSessionsFeedback({ type: "error", text: "Failed to communicate with session server." });
    } finally {
      setSessionsLoading(false);
    }
  };

  const handleRevokeAllOtherSessions = async () => {
    setSessionsLoading(true);
    setSessionsFeedback(null);
    try {
      const res = await fetch("/api/admin/auth/sessions?revokeOthers=true", {
        method: "DELETE",
        headers: {
          ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
          ...(password ? { "x-admin-password": password } : {}),
        },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSessionsFeedback({ type: "success", text: data.message || "All other sessions revoked." });
        await fetchSessions();
      } else {
        setSessionsFeedback({ type: "error", text: data.error || "Failed to revoke other sessions." });
      }
    } catch {
      setSessionsFeedback({ type: "error", text: "Failed to communicate with session server." });
    } finally {
      setSessionsLoading(false);
    }
  };

  const fetchCredentials = useCallback(async () => {
    if (!password) return;
    setFetchStatus("loading");
    try {
      const res = await fetch("/api/admin/credentials", {
        headers: { "x-admin-password": password },
      });
      if (res.status === 401) {
        handleLogout();
        setAuthError("Session expired or invalid admin password. Please log in again.");
        return;
      }
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      setCredentials(data.credentials || []);
      setFetchStatus("success");
    } catch {
      setFetchStatus("error");
    }
  }, [password, handleLogout]);

  const fetchOrders = useCallback(async () => {
    if (!password) return;
    setOrdersLoading(true);
    try {
      const res = await fetch("/api/admin/orders", {
        headers: { "x-admin-password": password },
      });
      if (res.status === 401) {
        handleLogout();
        setAuthError("Session expired or invalid admin password. Please log in again.");
        return;
      }
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      setOrders(data.orders || []);
    } catch (err) {
      console.error("Failed to fetch orders:", err);
    } finally {
      setOrdersLoading(false);
    }
  }, [password, handleLogout]);

  const fetchMaintenance = useCallback(async () => {
    if (!password) return;
    try {
      const res = await fetch("/api/admin/maintenance", {
        headers: { "x-admin-password": password },
      });
      if (res.ok) {
        const data = await res.json();
        setMaintenanceMode(Boolean(data.config?.enabled));
        setMaintenanceReason(data.config?.reason || "");
      }
    } catch (err) {
      console.warn("Could not fetch maintenance mode:", err);
    }
  }, [password]);

  const handleToggleMaintenance = async (enable: boolean, customReason?: string) => {
    if (!password) return;
    setMaintenanceLoading(true);
    setMaintenanceFeedback(null);
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({
          enabled: enable,
          reason: customReason || (enable ? "Emergency security audit & defense hardening in progress" : "Normal operations"),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMaintenanceMode(enable);
        setMaintenanceReason(data.config?.reason || "");
        setShowMaintenanceModal(false);
        setMaintenanceFeedback({
          type: "success",
          text: enable
            ? "🚨 STORE TURNED OFF: Website is now in Maintenance Mode. Public checkout and orders are blocked."
            : "🟢 STORE TURNED ON: Website is live and accepting orders.",
        });
        setTimeout(() => setMaintenanceFeedback(null), 6000);
      } else {
        setMaintenanceFeedback({
          type: "error",
          text: data.error || "Failed to update maintenance state.",
        });
      }
    } catch (err: any) {
      setMaintenanceFeedback({
        type: "error",
        text: err?.message || "Network error updating maintenance state.",
      });
    } finally {
      setMaintenanceLoading(false);
    }
  };

  useEffect(() => {
    if (authenticated && password) {
      fetchCredentials();
      fetchOrders();
      fetchMaintenance();
    }
  }, [authenticated, password, fetchCredentials, fetchOrders, fetchMaintenance]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || (!newEmailPassword.trim() && !newDiscordPassword.trim())) {
      setAddError("Account email and at least one password (Email Password or Discord Password) are required.");
      return;
    }
    setAddError("");
    setAddStatus("loading");
    try {
      const res = await fetch("/api/admin/credentials", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({
          email: newEmail.trim(),
          emailPassword: newEmailPassword.trim() || undefined,
          discordPassword: newDiscordPassword.trim() || undefined,
          token: newToken.trim() || undefined,
          domain: newDomain.trim() || undefined,
          twoFactorKey: newTwoFactorKey.trim() || undefined,
          keyweb: newKeyweb.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("Add failed");
      setNewEmail("");
      setNewEmailPassword("");
      setNewDiscordPassword("");
      setNewToken("");
      setNewDomain("");
      setNewTwoFactorKey("");
      setNewKeyweb("");
      setAddStatus("success");
      await fetchCredentials();
      setTimeout(() => setAddStatus("idle"), 2500);
    } catch {
      setAddStatus("error");
      setAddError("Failed to add credential. Try again.");
    }
  };

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) {
      setBulkMsg("Please paste account credentials into the box.");
      return;
    }
    setBulkStatus("loading");
    setBulkMsg("");
    try {
      const lines = bulkText.split("\n").map((l) => l.trim()).filter(Boolean);
      const parsed: Array<{
        email: string;
        emailPassword?: string;
        discordPassword?: string;
        password?: string;
        token?: string;
        domain?: string;
        twoFactorKey?: string;
        keyweb?: string;
      }> = [];

      for (const line of lines) {
        const delim = line.includes("----")
          ? "----"
          : line.includes("|")
          ? "|"
          : line.includes("\t")
          ? "\t"
          : line.includes(",")
          ? ","
          : ":";
        const parts = line.split(delim).map((p) => p.trim());
        if (parts.length >= 3) {
          parsed.push({
            email: parts[0],
            emailPassword: parts[1],
            discordPassword: parts[2],
            token: parts[3] || undefined,
            domain: parts[4] || undefined,
            twoFactorKey: parts[5] || undefined,
            keyweb: parts[6] || undefined,
          });
        } else if (parts.length === 2) {
          parsed.push({
            email: parts[0],
            emailPassword: parts[1],
            discordPassword: parts[1],
          });
        }
      }

      if (parsed.length === 0) {
        setBulkStatus("error");
        setBulkMsg(
          "No valid account rows found. Example: email:emailPassword:discordPassword or email:emailPassword:discordPassword:token:domain:2fa:keyweb"
        );
        return;
      }

      const res = await fetch("/api/admin/credentials", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({ credentials: parsed }),
      });

      if (!res.ok) throw new Error("Bulk import failed");
      const data = await res.json();
      setBulkText("");
      setBulkStatus("success");
      setBulkMsg(`✅ Successfully imported ${data.count} accounts into the pool!`);
      await fetchCredentials();
      setTimeout(() => {
        setBulkStatus("idle");
        setBulkMode(false);
      }, 3000);
    } catch {
      setBulkStatus("error");
      setBulkMsg("Failed to import accounts. Please verify your format.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to remove this account from stock?")) return;
    setDeletingId(id);
    try {
      await fetch("/api/admin/credentials", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({ id }),
      });
      setCredentials((prev) => prev.filter((c) => c.id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRevealEmail = (id: string) => {
    setRevealedEmailIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRevealDiscord = (id: string) => {
    setRevealedDiscordIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRevealToken = (id: string) => {
    setRevealedTokens((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleReveal2fa = (id: string) => {
    setRevealed2fa((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyVal = (text: string | undefined, key: string) => {
    if (!text) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2000);
    }
  };

  const toggleRevealOrderCred = (orderId: string) => {
    setRevealedOrderCreds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const toggleRevealOrderEmailCred = (key: string) => {
    setRevealedOrderEmailCreds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleRevealOrderDiscordCred = (key: string) => {
    setRevealedOrderDiscordCreds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Metrics
  const inrToUsdRate = APP_CONFIG.inrToUsdRate || 0.0118;
  const confirmedOrders = useMemo(() => orders.filter((o) => o.status === "confirmed"), [orders]);
  const totalRevenue = useMemo(
    () => confirmedOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0),
    [confirmedOrders]
  );
  const totalRevenueUsd = totalRevenue * inrToUsdRate;
  const openedOrdersCount = useMemo(
    () => orders.filter((o) => o.emailOpened || o.emailStatus === "opened").length,
    [orders]
  );
  const sentOrdersCount = useMemo(
    () => orders.filter((o) => (o.emailStatus === "sent" || (o.status === "confirmed" && !o.emailStatus)) && !o.emailOpened).length,
    [orders]
  );
  const failedOrdersCount = useMemo(
    () => orders.filter((o) => o.emailStatus === "failed").length,
    [orders]
  );

  // Email Action Handlers
  const handleResendEmail = async (orderId: string, emailOverride?: string) => {
    setResendingEmail(true);
    setResendStatusMsg(null);
    try {
      const res = await fetch("/api/admin/orders/resend-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({
          orderId,
          email: emailOverride?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to resend email");
      }
      setResendStatusMsg({ type: "success", text: "✅ Credential email resent successfully!" });
      await fetchOrders();
      setAuditModalOrder((prev) =>
        prev && prev.orderId === orderId
          ? {
              ...prev,
              email: emailOverride?.trim() || prev.email,
              emailStatus: "sent",
              emailSentAt: new Date().toISOString(),
              emailResentCount: (prev.emailResentCount || 0) + 1,
            }
          : prev
      );
      setTimeout(() => setResendStatusMsg(null), 4000);
    } catch (err) {
      setResendStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to resend email",
      });
    } finally {
      setResendingEmail(false);
    }
  };

  const handleFulfillOrder = async (
    orderId: string,
    emailOverride?: string,
    customCreds?: any,
    utrOverride?: string
  ) => {
    setFulfillingOrderId(orderId);
    setResendStatusMsg(null);
    try {
      const res = await fetch("/api/admin/orders/fulfill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({
          orderId,
          email: emailOverride?.trim() || undefined,
          customCredentials: customCreds,
          utr: utrOverride,
          action: "fulfill",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to fulfill order");
      }
      setResendStatusMsg({
        type: "success",
        text: "✅ Order fulfilled successfully! Credentials assigned and email dispatched to customer.",
      });
      await fetchOrders();
      setAuditModalOrder((prev) =>
        prev && prev.orderId === orderId
          ? {
              ...prev,
              status: "confirmed",
              emailStatus: "sent",
              emailSentAt: new Date().toISOString(),
              deliveredCredentials: data.credentials,
              deliveredCredential: data.credentials?.[0],
            }
          : prev
      );
      setTimeout(() => setResendStatusMsg(null), 5000);
    } catch (err) {
      setResendStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to fulfill order",
      });
    } finally {
      setFulfillingOrderId(null);
    }
  };

  const getOrderPaymentMethod = useCallback((ord: StoredOrder): "crypto" | "upi" => {
    if (ord.paymentMethod === "crypto") return "crypto";
    if (ord.paymentMethod === "upi") return "upi";
    if (
      ord.orderId.startsWith("ORD-CR-") ||
      ord.orderId.startsWith("crypto_") ||
      ord.productId === "crypto" ||
      Boolean(ord.utr && (ord.utr.startsWith("CRYPTO:") || ord.utr.startsWith("0x") || ord.utr.length > 20))
    ) {
      return "crypto";
    }
    return "upi";
  }, []);

  const getPaymentMethodBadge = (ord: StoredOrder) => {
    const isCrypto = getOrderPaymentMethod(ord) === "crypto";
    if (isCrypto) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-600/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 dark:border-blue-400/30 shadow-xs whitespace-nowrap">
          <span>🪙</span>
          <span>Crypto (Atlos)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-xs whitespace-nowrap">
        <span>💳</span>
        <span>UPI (Instant)</span>
      </span>
    );
  };

  const handleCheckGatewayOrder = async (
    orderId: string,
    gatewayType: "auto" | "upi" | "crypto" = "auto"
  ) => {
    setCheckingGatewayOrderId(orderId);
    setCheckingGatewayMethod(gatewayType === "auto" ? null : gatewayType);
    setResendStatusMsg(null);
    try {
      const res = await fetch("/api/admin/orders/fulfill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({
          orderId,
          action: gatewayType === "crypto" ? "check_crypto" : gatewayType === "upi" ? "check_upi" : "check_gateway",
          method: gatewayType,
        }),
      });
      const data = await res.json();
      if (data.verifiedOnGateway && data.success) {
        setResendStatusMsg({
          type: "success",
          text: data.message || "✅ Payment verified on gateway! Order fulfilled & credentials emailed.",
        });
        await fetchOrders();
        setAuditModalOrder((prev) =>
          prev && prev.orderId === orderId
            ? {
                ...prev,
                status: "confirmed",
                emailStatus: "sent",
                emailSentAt: new Date().toISOString(),
                deliveredCredentials: data.credentials,
                deliveredCredential: data.credentials?.[0],
              }
            : prev
        );
      } else {
        setResendStatusMsg({
          type: "error",
          text: data.message || "Gateway reported pending. Use 'Fulfill from Stock' if payment arrived.",
        });
      }
      setTimeout(() => setResendStatusMsg(null), 6000);
    } catch (err) {
      setResendStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Gateway check error",
      });
    } finally {
      setCheckingGatewayOrderId(null);
      setCheckingGatewayMethod(null);
    }
  };

  const handleToggleManualReceipt = async (orderId: string, newReceivedState: boolean) => {
    setTogglingManualReceipt(true);
    try {
      const res = await fetch("/api/admin/orders/mark-email-received", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({
          orderId,
          received: newReceivedState,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update receipt");
      }
      await fetchOrders();
      setAuditModalOrder((prev) =>
        prev && prev.orderId === orderId ? data.order : prev
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to toggle status");
    } finally {
      setTogglingManualReceipt(false);
    }
  };

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const todayKey = getLocalDateKey(now);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayKey = getLocalDateKey(yesterday);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const filtered = orders.filter((o) => {
      const matchesStatus =
        orderStatusFilter === "all" ||
        (orderStatusFilter === "failed" ? o.status === "failed" || o.status === "expired" : o.status === orderStatusFilter);

      if (!matchesStatus) return false;

      // Filter by payment method (UPI vs Crypto)
      if (orderMethodFilter !== "all") {
        const method = getOrderPaymentMethod(o);
        if (method !== orderMethodFilter) return false;
      }

      // Filter by email receipt status
      if (orderEmailFilter === "opened") {
        if (!o.emailOpened && o.emailStatus !== "opened") return false;
      } else if (orderEmailFilter === "sent") {
        if (o.emailOpened || o.emailStatus === "opened" || o.emailStatus === "failed" || o.status !== "confirmed") return false;
      } else if (orderEmailFilter === "failed") {
        if (o.emailStatus !== "failed") return false;
      } else if (orderEmailFilter === "pending") {
        if (o.status !== "pending" && o.emailStatus !== "pending") return false;
      }

      // Filter by Date
      if (orderDateFilter !== "all") {
        const oDate = new Date(o.createdAt);
        const oKey = getLocalDateKey(oDate);

        if (orderDateFilter === "today") {
          if (oKey !== todayKey) return false;
        } else if (orderDateFilter === "yesterday") {
          if (oKey !== yesterdayKey) return false;
        } else if (orderDateFilter === "last7days") {
          if (oDate < sevenDaysAgo) return false;
        } else if (orderDateFilter === "last30days") {
          if (oDate < thirtyDaysAgo) return false;
        } else if (orderDateFilter === "thisMonth") {
          if (oDate.getFullYear() !== now.getFullYear() || oDate.getMonth() !== now.getMonth()) return false;
        } else if (orderDateFilter === "custom") {
          if (customStartDate) {
            const start = new Date(customStartDate + "T00:00:00");
            if (oDate < start) return false;
          }
          if (customEndDate) {
            const end = new Date(customEndDate + "T23:59:59");
            if (oDate > end) return false;
          }
        }
      }

      if (!orderSearch.trim()) return true;
      const q = orderSearch.toLowerCase().trim();
      const matchId = o.orderId.toLowerCase().includes(q);
      const matchEmail = o.email.toLowerCase().includes(q);
      const matchUtr = o.utr ? o.utr.toLowerCase().includes(q) : false;
      const matchEmailStatus = o.emailStatus ? o.emailStatus.toLowerCase().includes(q) : false;
      const matchMethod = (o.paymentMethod || "").toLowerCase().includes(q);
      const matchProduct = (o.productName || "").toLowerCase().includes(q);
      return matchId || matchEmail || matchUtr || matchEmailStatus || matchMethod || matchProduct;
    });

    filtered.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return orderSortDirection === "desc" ? timeB - timeA : timeA - timeB;
    });

    return filtered;
  }, [
    orders,
    orderStatusFilter,
    orderMethodFilter,
    orderEmailFilter,
    orderDateFilter,
    customStartDate,
    customEndDate,
    orderSortDirection,
    orderSearch,
    getOrderPaymentMethod,
  ]);

  // Date-wise Grouping
  const dateGroupedOrders = useMemo((): DateGroup[] => {
    const map = new Map<string, StoredOrder[]>();

    for (const ord of filteredOrders) {
      const key = getLocalDateKey(ord.createdAt);
      const list = map.get(key) || [];
      list.push(ord);
      map.set(key, list);
    }

    const groups: DateGroup[] = [];
    for (const [dateKey, groupOrders] of map.entries()) {
      let totalAmount = 0;
      let confirmedCount = 0;
      let pendingCount = 0;
      let failedCount = 0;

      for (const o of groupOrders) {
        if (o.status === "confirmed") {
          confirmedCount++;
          totalAmount += Number(o.amount) || 0;
        } else if (o.status === "pending") {
          pendingCount++;
        } else {
          failedCount++;
        }
      }

      groups.push({
        dateKey,
        label: formatDateHeader(dateKey),
        orders: groupOrders,
        totalAmount,
        confirmedCount,
        pendingCount,
        failedCount,
      });
    }

    return groups;
  }, [filteredOrders]);

  // Window Summary Metrics
  const dateMetrics = useMemo(() => {
    let totalRev = 0;
    let confirmedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;

    for (const o of filteredOrders) {
      if (o.status === "confirmed") {
        totalRev += Number(o.amount) || 0;
        confirmedCount++;
      } else if (o.status === "pending") {
        pendingCount++;
      } else {
        failedCount++;
      }
    }

    return {
      totalRev,
      confirmedCount,
      pendingCount,
      failedCount,
      totalCount: filteredOrders.length,
    };
  }, [filteredOrders]);

  // Export filtered orders as CSV
  const exportOrdersCsv = useCallback(() => {
    if (filteredOrders.length === 0) {
      alert("No orders available to export for the current filters.");
      return;
    }
    const headers = [
      "Order ID",
      "Created At",
      "Customer Email",
      "Amount (INR)",
      "Product Name",
      "Quantity",
      "Payment Method",
      "Status",
      "Bank UTR / TxID",
      "Email Delivery Status",
    ];

    const rows = filteredOrders.map((o) => [
      `"${o.orderId}"`,
      `"${new Date(o.createdAt).toLocaleString()}"`,
      `"${o.email}"`,
      o.amount,
      `"${(o.productName || "TrinityMart Asset").replace(/"/g, '""')}"`,
      o.quantity || 1,
      `"${getOrderPaymentMethod(o).toUpperCase()}"`,
      `"${o.status}"`,
      `"${(o.utr || "").replace(/"/g, '""')}"`,
      `"${o.emailStatus || "pending"}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `trinitymart_orders_${orderDateFilter}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [filteredOrders, orderDateFilter, getOrderPaymentMethod]);

  // Filtered Stock Credentials
  const filteredCredentials = useMemo(() => {
    if (!stockSearch.trim()) return credentials;
    const q = stockSearch.toLowerCase().trim();
    return credentials.filter(
      (c) =>
        c.email.toLowerCase().includes(q) ||
        (c.domain && c.domain.toLowerCase().includes(q)) ||
        (c.token && c.token.toLowerCase().includes(q))
    );
  }, [credentials, stockSearch]);

  const getStatusBadge = (status: StoredOrder["status"]) => {
    switch (status) {
      case "confirmed":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            Confirmed
          </span>
        );
      case "pending":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30 shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
            Pending
          </span>
        );
      case "failed":
      case "expired":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-500/15 text-red-400 border border-red-500/30 shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
            {status}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/10 text-white/70 border border-white/10">
            {status}
          </span>
        );
    }
  };

  const getEmailStatusBadge = (ord: StoredOrder) => {
    // 1. If customer opened & received the email
    if (ord.emailOpened || ord.emailStatus === "opened") {
      const openCount = ord.emailOpenCount || 1;
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setAuditModalOrder(ord);
            setResendCustomEmail(ord.email);
            setResendStatusMsg(null);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 active:scale-95 transition-all cursor-pointer shadow-xs text-left"
          title="Customer received & opened this email. Click for audit details."
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span>👁️ Received & Opened</span>
          {openCount > 1 && (
            <span className="px-1 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/30 text-emerald-200">
              {openCount}x
            </span>
          )}
        </button>
      );
    }

    // 2. If delivery failed
    if (ord.emailStatus === "failed") {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setAuditModalOrder(ord);
            setResendCustomEmail(ord.email);
            setResendStatusMsg(null);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-red-500/15 text-red-300 border border-red-500/35 hover:bg-red-500/25 active:scale-95 transition-all cursor-pointer shadow-xs text-left"
          title={ord.emailError || "Email failed to send. Click to inspect & retry."}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
          <span>⚠️ Delivery Failed</span>
        </button>
      );
    }

    // 3. If sent (order confirmed and email sent via SMTP, waiting for customer to open)
    if (ord.emailStatus === "sent" || (ord.status === "confirmed" && !ord.emailStatus)) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setAuditModalOrder(ord);
            setResendCustomEmail(ord.email);
            setResendStatusMsg(null);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 active:scale-95 transition-all cursor-pointer shadow-xs text-left"
          title="Email dispatched to customer mailbox. Awaiting customer open. Click for details."
        >
          <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
          <span>✉️ Sent (Unopened)</span>
        </button>
      );
    }

    // 4. If payment pending
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAuditModalOrder(ord);
          setResendCustomEmail(ord.email);
          setResendStatusMsg(null);
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-white/40 bg-white/5 border border-white/10 hover:bg-white/10 active:scale-95 transition-all cursor-pointer text-left"
        title="Payment pending. Email not sent yet."
      >
        <span className="w-1.5 h-1.5 rounded-full bg-white/30 shrink-0" />
        <span>⏳ Unsent</span>
      </button>
    );
  };

  const renderOrderCredentials = (ord: StoredOrder) => {
    const deliveredList =
      ord.deliveredCredentials && ord.deliveredCredentials.length > 0
        ? ord.deliveredCredentials
        : ord.deliveredCredential
        ? [ord.deliveredCredential]
        : [];

    if (deliveredList.length === 0) {
      return <span className="text-white/30 text-xs italic">— None delivered —</span>;
    }

    return (
      <div className="flex flex-col gap-2 w-full min-w-0">
        {deliveredList.length > 1 && (
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
            <span className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">
              📦 {deliveredList.length} Accounts Delivered
            </span>
            <button
              type="button"
              onClick={() => {
                const text = deliveredList
                  .map((c, i) => {
                    let t = `Account #${i + 1}:\nEmail: ${c.email}`;
                    const ep = c.emailPassword || c.password;
                    if (ep) t += `\nEmail Password: ${ep}`;
                    if (c.discordPassword) t += `\nDiscord Password: ${c.discordPassword}`;
                    if (c.domain) t += `\nDomain: ${c.domain}`;
                    if (c.token) t += `\nToken: ${c.token}`;
                    if (c.twoFactorKey) t += `\n2FA: ${c.twoFactorKey}`;
                    if (c.keyweb) t += `\nKeyweb: ${c.keyweb}`;
                    return t;
                  })
                  .join("\n\n---\n\n");
                copyVal(text, `ord-all-${ord.orderId}`);
              }}
              className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 transition-all cursor-pointer flex items-center gap-1 shrink-0"
            >
              {copiedKey === `ord-all-${ord.orderId}` ? "✓ Copied All" : "📋 Copy All"}
            </button>
          </div>
        )}

        {deliveredList.map((cred, cIdx) => {
          const credKey = `${ord.orderId}-${cIdx}`;
          const isEmailPwdRevealed =
            revealedOrderEmailCreds.has(credKey) ||
            revealedOrderCreds.has(credKey) ||
            (cIdx === 0 && (revealedOrderEmailCreds.has(ord.orderId) || revealedOrderCreds.has(ord.orderId)));
          const isDiscordPwdRevealed =
            revealedOrderDiscordCreds.has(credKey) ||
            (cIdx === 0 && revealedOrderDiscordCreds.has(ord.orderId));
          const isTokRevealed =
            revealedTokens.has(credKey) || (cIdx === 0 && revealedTokens.has(ord.orderId));

          return (
            <div
              key={cIdx}
              className={`rounded-lg p-2 sm:p-2.5 space-y-1.5 text-xs transition-all min-w-0 overflow-hidden ${
                deliveredList.length > 1
                  ? "bg-white/[0.04] border border-white/10"
                  : "bg-white/[0.02]"
              }`}
            >
              {deliveredList.length > 1 && (
                <div className="text-[10px] font-bold text-indigo-400">
                  Account #{cIdx + 1}
                </div>
              )}

              {/* Email */}
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className="text-white/40 text-[11px] w-12 shrink-0 font-medium">Email:</span>
                  <span className="text-white font-semibold truncate select-all text-xs">{cred.email}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyVal(cred.email, `ord-email-${credKey}`)}
                  className="text-white/50 hover:text-white p-1 rounded hover:bg-white/10 transition-colors shrink-0 text-xs cursor-pointer"
                  title="Copy Email"
                >
                  {copiedKey === `ord-email-${credKey}` ? "✓" : "📋"}
                </button>
              </div>

              {/* Email Password */}
              {(cred.emailPassword || cred.password) && (
                <div className="flex items-center justify-between gap-1.5 font-mono min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-white/40 text-[11px] w-16 sm:w-20 shrink-0 font-sans font-medium">Email Pass:</span>
                    <span className="text-white/80 truncate text-xs select-all">
                      {isEmailPwdRevealed ? (cred.emailPassword || cred.password) : "••••••••"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleRevealOrderEmailCred(credKey)}
                      className="text-[10px] text-white/60 hover:text-white px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {isEmailPwdRevealed ? "Hide" : "Show"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyVal(cred.emailPassword || cred.password, `ord-epwd-${credKey}`)}
                      className="text-white/50 hover:text-white p-1 rounded hover:bg-white/10 transition-colors text-xs cursor-pointer"
                      title="Copy Email Password"
                    >
                      {copiedKey === `ord-epwd-${credKey}` ? "✓" : "📋"}
                    </button>
                  </div>
                </div>
              )}

              {/* Discord Password */}
              {cred.discordPassword && (
                <div className="flex items-center justify-between gap-1.5 font-mono min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-white/40 text-[11px] w-16 sm:w-20 shrink-0 font-sans font-medium">Discord Pass:</span>
                    <span className="text-white/80 truncate text-xs select-all">
                      {isDiscordPwdRevealed ? cred.discordPassword : "••••••••"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleRevealOrderDiscordCred(credKey)}
                      className="text-[10px] text-white/60 hover:text-white px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {isDiscordPwdRevealed ? "Hide" : "Show"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyVal(cred.discordPassword, `ord-dpwd-${credKey}`)}
                      className="text-white/50 hover:text-white p-1 rounded hover:bg-white/10 transition-colors text-xs cursor-pointer"
                      title="Copy Discord Password"
                    >
                      {copiedKey === `ord-dpwd-${credKey}` ? "✓" : "📋"}
                    </button>
                  </div>
                </div>
              )}

              {/* Domain */}
              {cred.domain && (
                <div className="flex items-center gap-1.5 text-[11px] text-white/60 min-w-0">
                  <span className="text-white/40 w-12 shrink-0 font-medium">Domain:</span>
                  <span className="truncate">{cred.domain}</span>
                </div>
              )}

              {/* Token */}
              {cred.token && (
                <div className="flex items-center justify-between gap-1.5 font-mono text-[11px] min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-white/40 w-12 shrink-0 font-sans font-medium">Token:</span>
                    <span className="text-indigo-300 truncate select-all">
                      {isTokRevealed ? cred.token : "••••••••••••"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleRevealToken(credKey)}
                      className="text-[10px] text-white/60 hover:text-white px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {isTokRevealed ? "Hide" : "Show"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyVal(cred.token, `ord-tok-${credKey}`)}
                      className="text-indigo-400 hover:text-indigo-300 p-1 rounded hover:bg-white/10 transition-colors text-xs cursor-pointer"
                      title="Copy Token"
                    >
                      {copiedKey === `ord-tok-${credKey}` ? "✓" : "📋"}
                    </button>
                  </div>
                </div>
              )}

              {/* 2FA Key */}
              {cred.twoFactorKey && (
                <div className="flex items-center justify-between gap-1.5 font-mono text-[11px] min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-white/40 w-12 shrink-0 font-sans font-medium">2FA:</span>
                    <span className="text-amber-400 truncate select-all">{cred.twoFactorKey}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyVal(cred.twoFactorKey, `ord-2fa-${credKey}`)}
                    className="text-amber-400/80 hover:text-amber-300 p-1 rounded hover:bg-white/10 transition-colors shrink-0 text-xs cursor-pointer"
                    title="Copy 2FA Key"
                  >
                    {copiedKey === `ord-2fa-${credKey}` ? "✓" : "📋"}
                  </button>
                </div>
              )}

              {/* Keyweb */}
              {cred.keyweb && (
                <div className="flex items-center justify-between gap-1.5 text-[11px] min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-white/40 w-12 shrink-0 font-medium">Web:</span>
                    <span className="text-sky-300 truncate select-all">{cred.keyweb}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyVal(cred.keyweb, `ord-kw-${credKey}`)}
                    className="text-sky-400/80 hover:text-sky-300 p-1 rounded hover:bg-white/10 transition-colors shrink-0 text-xs cursor-pointer"
                    title="Copy Web Key"
                  >
                    {copiedKey === `ord-kw-${credKey}` ? "✓" : "📋"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderOrderCard = (ord: StoredOrder) => (
    <div
      key={ord.orderId}
      className="rounded-xl sm:rounded-2xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 hover:border-slate-200 dark:border-white/15 p-3 sm:p-5 shadow-lg transition-all space-y-3.5 sm:space-y-4 flex flex-col justify-between min-w-0 overflow-hidden"
    >
      {/* Top Bar: Order ID, Timestamp, Status & Audit Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="font-mono text-xs sm:text-sm font-bold text-blue-600 dark:text-blue-400 truncate max-w-[170px] xs:max-w-none">
              #{ord.orderId}
            </span>
            <button
              type="button"
              onClick={() => copyVal(ord.orderId, `card-id-${ord.orderId}`)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-1 rounded bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 text-[11px] cursor-pointer transition-colors shrink-0"
              title="Copy Order ID"
            >
              {copiedKey === `card-id-${ord.orderId}` ? "✓ Copied" : "📋 Copy"}
            </button>
            <span className="text-[10px] sm:text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
              {new Date(ord.createdAt).toLocaleDateString([], {
                month: "short",
                day: "numeric",
              })}{" "}
              at{" "}
              {new Date(ord.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
          {/* Mobile-only status badge & payment method */}
          <div className="sm:hidden shrink-0 flex items-center gap-1.5 flex-wrap">
            {getStatusBadge(ord.status)}
            {getPaymentMethodBadge(ord)}
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t border-slate-200/40 dark:border-white/10 sm:border-t-0 flex-wrap">
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            {getStatusBadge(ord.status)}
            {getPaymentMethodBadge(ord)}
          </div>

          <button
            type="button"
            onClick={() => {
              setAuditModalOrder(ord);
              setResendCustomEmail(ord.email);
              setResendStatusMsg(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-500/30 dark:border-blue-400/30 text-xs font-mono font-bold cursor-pointer transition-colors shrink-0"
            title="Audit email delivery and resend credentials"
          >
            Audit &amp; Resend
          </button>
        </div>
      </div>

      {/* Pending Order Quick Actions Bar */}
      {ord.status === "pending" && (
        <div className="p-2 sm:p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <div className="flex items-center gap-1.5 text-amber-300 font-bold text-[11px]">
            <span>⏳</span>
            <span>Pending Payment Settlement</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => handleFulfillOrder(ord.orderId, ord.email)}
              disabled={fulfillingOrderId === ord.orderId}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 text-[11px] font-mono font-bold cursor-pointer transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1"
              title="Instantly fulfill order and email credentials from database inventory"
            >
              <span>⚡</span>
              <span>{fulfillingOrderId === ord.orderId ? "Fulfilling…" : "Fulfill & Deliver"}</span>
            </button>
            {getOrderPaymentMethod(ord) === "crypto" ? (
              <button
                type="button"
                onClick={() => handleCheckGatewayOrder(ord.orderId, "crypto")}
                disabled={checkingGatewayOrderId === ord.orderId}
                className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-500/40 dark:border-blue-400/40 text-[11px] font-mono font-semibold cursor-pointer transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1"
                title="Check Atlos Crypto gateway for blockchain confirmation"
              >
                <span>💎</span>
                <span>{checkingGatewayOrderId === ord.orderId && checkingGatewayMethod === "crypto" ? "Checking…" : "Check Crypto"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleCheckGatewayOrder(ord.orderId, "upi")}
                disabled={checkingGatewayOrderId === ord.orderId}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-500/30 dark:border-blue-400/30 text-[11px] font-mono font-semibold cursor-pointer transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1"
                title="Check UPI gateway for confirmed settlement"
              >
                <span>🔄</span>
                <span>{checkingGatewayOrderId === ord.orderId && checkingGatewayMethod === "upi" ? "Checking…" : "Check UPI"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Details Grid: Customer Email, Product, Amount, Payment UTR, Email Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs">
        {/* Customer Email */}
        <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-1 min-w-0 overflow-hidden">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Customer Email
          </span>
          <div className="flex items-center justify-between gap-1 font-mono text-slate-900 dark:text-slate-100 font-medium min-w-0">
            <span className="truncate select-all text-xs break-all sm:break-normal">{ord.email}</span>
            <button
              type="button"
              onClick={() => copyVal(ord.email, `card-em-${ord.orderId}`)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-0.5 rounded cursor-pointer shrink-0"
              title="Copy Email"
            >
              {copiedKey === `card-em-${ord.orderId}` ? "✓" : "📋"}
            </button>
          </div>
        </div>

        {/* Amount & Dual Currency */}
        <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-1 min-w-0 overflow-hidden">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Total Order Value
          </span>
          <div className="flex items-baseline gap-2 font-mono flex-wrap">
            <span className="text-base font-extrabold text-slate-900 dark:text-slate-100">₹{ord.amount}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              (~${((Number(ord.amount) || 0) * inrToUsdRate).toFixed(2)} USD)
            </span>
            {ord.quantity && ord.quantity > 1 && (
              <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-600/15 px-1.5 py-0.5 rounded">
                {ord.quantity}x
              </span>
            )}
          </div>
        </div>

        {/* Product / Item Bought */}
        {ord.productName && (
          <div className="col-span-1 sm:col-span-2 p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 min-w-0 overflow-hidden">
            <div className="min-w-0">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Item Purchased
              </span>
              <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate block">
                {ord.productName}
              </span>
            </div>
            {ord.quantity && ord.quantity > 1 && (
              <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-600/15 px-2 py-0.5 rounded shrink-0">
                {ord.quantity}x Units
              </span>
            )}
          </div>
        )}

        {/* Payment Reference / UTR */}
        <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-1 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              {getOrderPaymentMethod(ord) === "crypto" ? "Blockchain TxID / Atlos" : "Bank UTR / UPI Ref"}
            </span>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {getOrderPaymentMethod(ord) === "crypto" ? "🪙 Crypto" : "💳 UPI"}
            </span>
          </div>
          {ord.utr ? (
            <div className="flex items-center justify-between gap-1 font-mono text-emerald-600 dark:text-emerald-400 font-semibold min-w-0">
              <span className="truncate select-all text-xs">{ord.utr}</span>
              <button
                type="button"
                onClick={() => copyVal(ord.utr, `card-utr-${ord.orderId}`)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-0.5 rounded cursor-pointer shrink-0"
                title="Copy UTR / TxID"
              >
                {copiedKey === `card-utr-${ord.orderId}` ? "✓" : "📋"}
              </button>
            </div>
          ) : (
            <span className="font-mono text-slate-500/60 dark:text-slate-400/60 block text-xs truncate">— Pending Verification</span>
          )}
        </div>

        {/* Email Tracking Badge */}
        <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-1 min-w-0 overflow-hidden">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Delivery Telemetry
          </span>
          <div className="flex items-start xs:items-center justify-between gap-1.5 flex-wrap min-w-0">
            <div>{getEmailStatusBadge(ord)}</div>
            {ord.emailOpenedAt ? (
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                Opened: {new Date(ord.emailOpenedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            ) : ord.emailSentAt ? (
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                Sent: {new Date(ord.emailSentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Delivered Credentials Box */}
      <div className="pt-1 min-w-0">
        <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Delivered Account &amp; Keys
          </span>
          <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
            Instant Auto-Assigned
          </span>
        </div>
        <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 min-w-0 overflow-hidden">
          {renderOrderCredentials(ord)}
        </div>
      </div>
    </div>
  );

  const renderSplitItem = (ord: StoredOrder) => {
    const isSelected = (selectedOrderId || filteredOrders[0]?.orderId) === ord.orderId;
    return (
      <div
        key={ord.orderId}
        onClick={() => setSelectedOrderId(ord.orderId)}
        className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
          isSelected
            ? "bg-white dark:bg-[#131624] border-blue-500 dark:border-blue-400 shadow-md shadow-[#8083ff]/10"
            : "bg-slate-50 dark:bg-[#0d0f1a] border-slate-200 dark:border-white/10 hover:border-slate-200 dark:border-white/15 hover:bg-white/50 dark:bg-[#131624]/50"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 truncate">
            #{ord.orderId}
          </span>
          <div className="shrink-0 flex items-center gap-1">
            {getStatusBadge(ord.status)}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-slate-900 dark:text-slate-100 truncate max-w-[170px]">
            {ord.email}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {getPaymentMethodBadge(ord)}
            <span className="font-bold text-slate-900 dark:text-slate-100">₹{ord.amount}</span>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <span>
            {new Date(ord.createdAt).toLocaleDateString([], {
              month: "short",
              day: "numeric",
            })}{" "}
            {new Date(ord.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
          <div>{getEmailStatusBadge(ord)}</div>
        </div>
      </div>
    );
  };

  const renderTableRow = (ord: StoredOrder) => (
    <tr key={ord.orderId} className="hover:bg-slate-100/30 dark:bg-white/10 transition-colors">
      {/* Order ID */}
      <td className="py-3.5 px-4 font-mono text-blue-600 dark:text-blue-400 font-semibold whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span>#{ord.orderId}</span>
          <button
            type="button"
            onClick={() => copyVal(ord.orderId, `ord-id-tbl-${ord.orderId}`)}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-1 rounded hover:bg-slate-100 dark:bg-white/10 cursor-pointer"
            title="Copy Order ID"
          >
            {copiedKey === `ord-id-tbl-${ord.orderId}` ? "✓" : "📋"}
          </button>
        </div>
      </td>

      {/* Customer Email */}
      <td className="py-3.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 max-w-[180px] truncate select-all">
        {ord.email}
      </td>

      {/* Amount (Dual Currency) */}
      <td className="py-3.5 px-4 whitespace-nowrap">
        <div className="font-bold font-mono text-slate-900 dark:text-slate-100 text-sm">₹{ord.amount}</div>
        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
          ~${((Number(ord.amount) || 0) * inrToUsdRate).toFixed(2)} USD
        </div>
      </td>

      {/* Payment Method */}
      <td className="py-3.5 px-4 whitespace-nowrap">
        {getPaymentMethodBadge(ord)}
      </td>

      {/* Status */}
      <td className="py-3.5 px-4 whitespace-nowrap">
        {getStatusBadge(ord.status)}
      </td>

      {/* Email Receipt Status */}
      <td className="py-3.5 px-4 whitespace-nowrap">
        <div className="flex flex-col gap-1 items-start">
          {getEmailStatusBadge(ord)}
          {ord.emailOpenedAt && (
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
              Opened: {new Date(ord.emailOpenedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
        </div>
      </td>

      {/* Bank UTR / Tx */}
      <td className="py-3.5 px-4 font-mono text-xs">
        {ord.utr ? (
          <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 max-w-[150px]">
            <span className="truncate select-all">{ord.utr}</span>
            <button
              type="button"
              onClick={() => copyVal(ord.utr || "", `ord-utr-tbl-${ord.orderId}`)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-1 rounded hover:bg-slate-100 dark:bg-white/10 cursor-pointer shrink-0"
              title="Copy Bank UTR"
            >
              {copiedKey === `ord-utr-tbl-${ord.orderId}` ? "✓" : "📋"}
            </button>
          </div>
        ) : (
          <span className="text-slate-500/60 dark:text-slate-400/60">—</span>
        )}
      </td>

      {/* Delivered Accounts */}
      <td className="py-3.5 px-4 max-w-[220px]">
        {renderOrderCredentials(ord)}
      </td>

      {/* Actions */}
      <td className="py-3.5 px-4 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          {ord.status === "pending" && (
            <>
              <button
                type="button"
                onClick={() => handleFulfillOrder(ord.orderId, ord.email)}
                disabled={fulfillingOrderId === ord.orderId}
                className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 text-[11px] font-mono font-bold cursor-pointer transition-colors"
                title="Fulfill order from stock & email credentials"
              >
                {fulfillingOrderId === ord.orderId ? "…" : "⚡ Fulfill"}
              </button>
              {getOrderPaymentMethod(ord) === "crypto" ? (
                <button
                  type="button"
                  onClick={() => handleCheckGatewayOrder(ord.orderId, "crypto")}
                  disabled={checkingGatewayOrderId === ord.orderId}
                  className="px-2 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-500/40 dark:border-blue-400/40 text-[11px] font-mono font-semibold cursor-pointer transition-colors"
                  title="Check Atlos Crypto gateway"
                >
                  {checkingGatewayOrderId === ord.orderId && checkingGatewayMethod === "crypto" ? "…" : "💎 Crypto"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleCheckGatewayOrder(ord.orderId, "upi")}
                  disabled={checkingGatewayOrderId === ord.orderId}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-500/30 dark:border-blue-400/30 text-[11px] font-mono font-semibold cursor-pointer transition-colors"
                  title="Check UPI gateway"
                >
                  {checkingGatewayOrderId === ord.orderId && checkingGatewayMethod === "upi" ? "…" : "🔄 UPI"}
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setAuditModalOrder(ord);
              setResendCustomEmail(ord.email);
              setResendStatusMsg(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-500/30 dark:border-blue-400/30 text-xs font-mono font-bold cursor-pointer transition-colors"
          >
            Audit / Resend
          </button>
        </div>
      </td>
    </tr>
  );

  // ── Login Gate ────────────────────────────────────────────────────────────
  if (!authenticated) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 transition-colors duration-300">
        <div className="w-full max-w-sm sm:max-w-md p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white text-2xl shadow-md shadow-blue-600/20 mb-1">
              🛡️
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Trinitymart Admin Portal
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Enter your master password to manage orders, MongoDB tickets, and inventory.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="admin-password-input" className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                Security Password
              </label>
              <input
                id="admin-password-input"
                type="password"
                value={authInput}
                onChange={(e) => {
                  setAuthInput(e.target.value);
                  setAuthError("");
                }}
                onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                placeholder="Enter admin password…"
                className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] text-slate-900 dark:text-white placeholder:text-slate-400 text-sm outline-none transition-all duration-200 border ${
                  authError
                    ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                    : "border-slate-200 dark:border-white/10 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                }`}
              />
              {authError && (
                <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1">
                  <span>⚠️</span> {authError}
                </p>
              )}
            </div>

            <button
              id="admin-login-btn"
              onClick={handleLogin}
              disabled={authLoading}
              className="w-full py-3.5 px-4 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 active:scale-[0.98] transition-all shadow-lg shadow-blue-600/20 cursor-pointer flex items-center justify-center gap-2"
            >
              {authLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>CREATING SECURE SESSION…</span>
                </>
              ) : (
                <>
                  <span>UNLOCK DASHBOARD</span>
                  <span>→</span>
                </>
              )}
            </button>
            <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
              <span>🛡️</span> Protected by encrypted MongoDB sessions &amp; rate-limiting
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Main Dashboard ────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 font-sans antialiased selection:bg-blue-600 selection:text-white transition-colors duration-300">
      {/* ── Top Notch-Inspired Header ── */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#0d0f1a]/90 backdrop-blur-xl border-b border-slate-200 dark:border-white/10 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3.5">
          <div className="flex items-center justify-between gap-2.5 sm:gap-4 flex-wrap">
            {/* Brand Title & Status */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white flex items-center justify-center text-base sm:text-lg shadow-sm shrink-0">
                🛡️
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-sm sm:text-base md:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                    Trinitymart <span className="text-blue-600 dark:text-blue-400">Operations</span>
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-bold shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    MongoDB Live
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 hidden sm:block">
                  Encrypted Session • Automated Fulfillment &amp; Support Active
                </p>
              </div>
            </div>

            {/* Navigation Controls & Action Buttons */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Auto Theme Toggle */}
              <button
                type="button"
                onClick={cycleAdminTheme}
                title={`Theme: ${preference.toUpperCase()} (${theme})`}
                className="px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                {preference === "auto" ? (
                  <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : theme === "dark" ? (
                  <Moon className="w-3.5 h-3.5 text-blue-400" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                )}
                <span className="hidden sm:inline uppercase">{preference}</span>
              </button>

              {/* Desktop Direct Navigation Tabs */}
              <div className="hidden xl:flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-full border border-slate-200 dark:border-white/10 shrink-0 text-xs">
                {[
                  { id: "orders", label: "Orders", icon: "🧾", count: orders.length },
                  { id: "recovery", label: "Cart Recovery", icon: "🧲" },
                  { id: "products", label: "Stock", icon: "📦" },
                  { id: "coupons", label: "Coupons", icon: "🎟️" },
                  { id: "email", label: "Branding", icon: "🎨" },
                  { id: "support", label: "Support", icon: "🎫" },
                  { id: "bot", label: "Bots", icon: "🤖" },
                ].map((item) => {
                  const isActive = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id as any)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        isActive
                          ? "bg-blue-600 text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/80 dark:hover:bg-white/10"
                      }`}
                    >
                      <span>{item.icon}</span>
                      <span>{item.label}</span>
                      {item.count !== undefined && (
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                            isActive ? "bg-white/20 text-white" : "bg-white dark:bg-white/10 text-blue-600 dark:text-blue-400"
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Expand Button to Choose Navbar Option in Admin */}
              <button
                type="button"
                onClick={() => setIsNavExpanded(!isNavExpanded)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-3 sm:py-2 rounded-xl border text-xs sm:text-sm font-mono font-bold transition-all cursor-pointer shadow-sm ${
                  isNavExpanded
                    ? "bg-blue-600 text-white border-blue-500 dark:border-blue-400 shadow-md shadow-[#8083ff]/20"
                    : "bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-white/10 hover:border-blue-500/40 dark:border-blue-400/40"
                }`}
                aria-expanded={isNavExpanded}
                title="Expand then choose option of navbar in admin"
              >
                <span>
                  {tab === "orders" ? "🧾" : tab === "recovery" ? "🧲" : tab === "products" ? "📦" : tab === "coupons" ? "🎟️" : tab === "email" ? "🎨" : tab === "support" ? "🎫" : "🤖"}
                </span>
                <span className="font-bold xl:hidden">
                  {tab === "orders" ? "Orders" : tab === "recovery" ? "Recovery" : tab === "products" ? "Products" : tab === "coupons" ? "Coupons" : tab === "email" ? "Branding" : tab === "support" ? "Support" : "Bots"}
                </span>
                <span className="hidden xl:inline font-bold">
                  {isNavExpanded ? "Close Drawer" : "Choose Section"}
                </span>
                {tab === "orders" && (
                  <span className={`xl:hidden text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isNavExpanded ? "bg-blue-600/20 dark:bg-blue-500/20 text-white" : "bg-blue-600/20 text-blue-600 dark:text-blue-400"
                  }`}>
                    {orders.length}
                  </span>
                )}
                <span className={`text-[10px] opacity-70 transition-transform duration-200 ${isNavExpanded ? "rotate-180" : ""}`}>
                  ▼
                </span>
              </button>

              {/* Direct Quick Payment Tool Button */}
              <button
                type="button"
                onClick={() => setShowPaymentLookupModal(true)}
                className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/40 dark:border-blue-400/40 text-blue-600 dark:text-blue-400 hover:text-white text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                title="Lookup Crypto or UPI Payment"
              >
                <span>💎</span>
                <span className="hidden xs:inline">Check Pay</span>
              </button>

              {/* ── EMERGENCY WEBSITE POWER SWITCH (KILL-SWITCH) ── */}
              {maintenanceMode ? (
                <button
                  type="button"
                  onClick={() => handleToggleMaintenance(false)}
                  disabled={maintenanceLoading}
                  className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-black text-xs font-mono font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-emerald-500/25 animate-pulse"
                  title="Website is currently OFFLINE. Click to Turn ON Website!"
                >
                  <span>⚡</span>
                  <span className="font-black">Turn Site ON</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMaintenanceReasonInput("Under emergency security inspection. Storefront temporarily paused.");
                    setShowMaintenanceModal(true);
                  }}
                  disabled={maintenanceLoading}
                  className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-red-500/15 hover:bg-red-500/30 border border-red-500/40 text-red-300 hover:text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  title="Emergency Kill-Switch: Turn OFF Website / Stop Attacks"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="hidden xs:inline">Turn OFF Site</span>
                  <span className="xs:hidden">Off</span>
                </button>
              )}

              {/* Connected Admin IP Badge */}
              {adminIp && (
                <div
                  className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-500 dark:text-slate-400"
                  title={`Your Admin IP: ${adminIp}`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>IP: <strong className="text-slate-900 dark:text-slate-100">{adminIp}</strong></span>
                </div>
              )}

              {/* Sessions & Security Manager Button */}
              <button
                type="button"
                onClick={() => {
                  fetchSessions();
                  setShowSessionsModal(true);
                }}
                className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="View Connected IPs & Manage Active Login Sessions"
              >
                <span>🛡️</span>
                <span className="hidden sm:inline">Sessions</span>
              </button>

              {/* Refresh Database Button */}
              <button
                type="button"
                onClick={() => {
                  fetchOrders();
                  fetchCredentials();
                }}
                disabled={ordersLoading || fetchStatus === "loading"}
                className="p-1.5 sm:px-2.5 sm:py-2 rounded-xl bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 text-xs font-mono font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                title="Refresh Database"
              >
                <span className={ordersLoading || fetchStatus === "loading" ? "inline-block animate-spin" : ""}>
                  🔄
                </span>
                <span className="hidden md:inline">Refresh</span>
              </button>

              {/* Logout Button */}
              <button
                type="button"
                id="admin-logout-btn"
                onClick={handleLogout}
                className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-50 dark:bg-rose-500/15 border border-rose-300/30 dark:border-rose-400/30 text-rose-600 dark:text-rose-300 hover:text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                title="End your admin session and securely log out"
              >
                <span>🚪</span>
                <span>Logout</span>
              </button>
            </div>
          </div>

          {/* Expandable Navigation Drawer (Opens cleanly when user clicks expand button) */}
          {isNavExpanded && (
            <div className="mt-3 p-3 sm:p-4 rounded-2xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-200 dark:border-white/10">
                <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                  Select Dashboard Navigation
                </span>
                <button
                  type="button"
                  onClick={() => setIsNavExpanded(false)}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 text-xs font-mono p-1 rounded hover:bg-white dark:bg-[#131624] cursor-pointer"
                >
                  ✕ Close Menu
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5">
                {[
                  { id: "orders", label: "Customer Orders", icon: "🧾", desc: "Live receipts, telemetry & date audit", count: orders.length },
                  { id: "recovery", label: "Cart Recovery", icon: "🧲", desc: "Recover abandoned checkouts & lost sales" },
                  { id: "products", label: "Products & Stock", icon: "📦", desc: "Product catalog & inventory pool" },
                  { id: "coupons", label: "Promo Coupons", icon: "🎟️", desc: "Discount codes & volume perks" },
                  { id: "email", label: "Email & Branding", icon: "🎨", desc: "SMTP telemetry & store profile" },
                  { id: "support", label: "Support Desk", icon: "🎫", desc: "Customer support tickets (MongoDB)" },
                  { id: "bot", label: "Telegram & Discord Bots", icon: "🤖", desc: "Webhook alerts & remote bot commands" },
                ].map((item) => {
                  const isActive = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id as any);
                        setIsNavExpanded(false);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isActive
                          ? "bg-blue-600/15 border-blue-500 dark:border-blue-400 text-white shadow-md shadow-[#8083ff]/10"
                          : "bg-white dark:bg-[#131624] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:bg-white/10 hover:border-slate-200 dark:border-white/15"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-2xl shrink-0 p-1 rounded-lg bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                          {item.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">
                            {item.desc}
                          </div>
                        </div>
                      </div>

                      {item.count !== undefined ? (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/30 dark:border-blue-400/30 font-bold shrink-0">
                          {item.count}
                        </span>
                      ) : isActive ? (
                        <span className="text-emerald-600 dark:text-emerald-400 text-xs font-bold shrink-0 font-mono">● Active</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* ── Main Content Container ── */}
      <main className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
        {/* ── EMERGENCY OFFLINE LOCKDOWN BANNER ── */}
        {maintenanceMode && (
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-red-950/95 via-red-900/70 to-red-950/95 border-2 border-red-500 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-xl shrink-0 mt-0.5 animate-pulse">
                🚨
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-white uppercase tracking-wider font-mono">
                    WEBSITE IS TURNED OFF &bull; ATTACK DEFENSE LOCKDOWN ACTIVE
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-red-500 text-black text-[10px] font-black uppercase tracking-wider">
                    Storefront Offline
                  </span>
                </div>
                <p className="text-xs text-red-200/90 font-mono mt-1 leading-relaxed">
                  The public customer storefront, cart, checkout, and all payment API routes are completely blocked. Attackers cannot place orders or purchase items.
                  {maintenanceReason ? ` Reason: "${maintenanceReason}"` : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleToggleMaintenance(false)}
              disabled={maintenanceLoading}
              className="w-full md:w-auto px-6 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-black font-mono font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-400/25 transition-all cursor-pointer shrink-0 flex items-center justify-center gap-2"
            >
              <span>⚡</span>
              <span>Reactivate &amp; Turn Website ON</span>
            </button>
          </div>
        )}

        {/* Feedback notification toast banner */}
        {maintenanceFeedback && (
          <div
            className={`p-3.5 rounded-xl text-xs font-mono border flex items-center justify-between gap-3 shadow-md animate-in fade-in ${
              maintenanceFeedback.type === "success"
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                : "bg-red-500/15 border-red-500/30 text-red-300"
            }`}
          >
            <span>{maintenanceFeedback.text}</span>
            <button
              type="button"
              onClick={() => setMaintenanceFeedback(null)}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer p-1"
            >
              ✕
            </button>
          </div>
        )}

        {/* Metric Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xs relative overflow-hidden group hover:border-blue-300 dark:hover:border-blue-500/40 transition-all">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider">
              <span>Total Orders</span>
              <span className="text-base sm:text-lg">🧾</span>
            </div>
            <p className="mt-1.5 text-xl sm:text-2xl md:text-3xl font-black text-slate-900 dark:text-white">
              {orders.length}
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
              Stored in MongoDB
            </span>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xs relative overflow-hidden group hover:border-emerald-300 dark:hover:border-emerald-500/40 transition-all">
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider">
              <span>Confirmed</span>
              <span className="text-base sm:text-lg">✅</span>
            </div>
            <p className="mt-1.5 text-xl sm:text-2xl md:text-3xl font-black text-emerald-600 dark:text-emerald-400">
              {confirmedOrders.length}
            </p>
            <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 block mt-0.5 truncate">
              {orders.length > 0
                ? `${Math.round((confirmedOrders.length / orders.length) * 100)}% Conversion`
                : "100% automated"}
            </span>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xs relative overflow-hidden group hover:border-emerald-300 dark:hover:border-emerald-500/40 transition-all">
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider">
              <span>Email Received</span>
              <span className="text-base sm:text-lg">📬</span>
            </div>
            <div className="flex items-baseline gap-2 mt-1.5">
              <p className="text-xl sm:text-2xl md:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                {openedOrdersCount}
              </p>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                / {confirmedOrders.length}
              </span>
            </div>
            <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 block mt-0.5 truncate">
              {confirmedOrders.length > 0
                ? `${Math.round((openedOrdersCount / confirmedOrders.length) * 100)}% Delivered & Opened`
                : "Live Open Tracking"}
            </span>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xs relative overflow-hidden group hover:border-blue-300 dark:hover:border-blue-500/40 transition-all">
            <div className="flex items-center justify-between text-blue-700 dark:text-blue-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider">
              <span>Total Revenue</span>
              <span className="text-base sm:text-lg">💰</span>
            </div>
            <p className="mt-1.5 text-xl sm:text-2xl md:text-3xl font-black text-blue-600 dark:text-blue-400">
              ₹{totalRevenue.toFixed(0)}
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
              ~${totalRevenueUsd.toFixed(2)} USD (UPI &amp; Crypto)
            </span>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xs relative overflow-hidden group hover:border-blue-300 dark:hover:border-blue-500/40 transition-all col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-blue-700 dark:text-blue-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider">
              <span>Products &amp; Stock</span>
              <span className="text-base sm:text-lg">🏷️</span>
            </div>
            <button
              type="button"
              onClick={() => setTab("products")}
              className="mt-1.5 text-left w-full cursor-pointer block group-hover:scale-[1.02] transition-transform"
            >
              <p className="text-xl sm:text-2xl md:text-3xl font-black text-blue-600 dark:text-blue-400">
                Products
              </p>
              <span className="text-[11px] block mt-0.5 truncate text-slate-500 dark:text-slate-400">
                Manage Inventory &rarr;
              </span>
            </button>
          </div>
        </div>

        {/* ── TAB 1: ORDERS & TRANSACTIONS ── */}
        {tab === "orders" && (
          <div className="space-y-4">
            {/* Search & Filter Toolbar (Single unified card like previous layout) */}
            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-sm flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
              {/* Search Bar */}
              <div className="relative flex-1 min-w-[280px]">
                <span className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-slate-500 dark:text-slate-400 text-xs">
                  🔍
                </span>
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search by Order ID, customer email, or UTR…"
                  className="w-full pl-9 pr-8 py-2 rounded-lg bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs sm:text-sm font-mono outline-none focus:border-blue-500 dark:border-blue-400 transition-colors"
                />
                {orderSearch && (
                  <button
                    type="button"
                    onClick={() => setOrderSearch("")}
                    className="absolute inset-y-0 right-2.5 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Status Filters, Method, Email & Quick Check in Single Row */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 xl:pb-0 scrollbar-none flex-wrap">
                {/* Order Status Filters */}
                <div className="flex items-center gap-1 bg-slate-50 dark:bg-[#0d0f1a] p-1 rounded-xl border border-slate-200 dark:border-white/10">
                  {(["all", "confirmed", "pending", "failed"] as const).map((filterStatus) => (
                    <button
                      key={filterStatus}
                      type="button"
                      onClick={() => setOrderStatusFilter(filterStatus)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold capitalize whitespace-nowrap transition-all cursor-pointer ${
                        orderStatusFilter === filterStatus
                          ? "bg-blue-600 text-white font-bold shadow-xs"
                          : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:bg-white/10"
                      }`}
                    >
                      {filterStatus}
                    </button>
                  ))}
                </div>

                {/* Payment Method Filter */}
                <div className="flex items-center gap-1 bg-slate-50 dark:bg-[#0d0f1a] p-1 rounded-xl border border-slate-200 dark:border-white/10">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "upi", label: "💳 UPI" },
                      { id: "crypto", label: "🪙 Crypto" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setOrderMethodFilter(m.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        orderMethodFilter === m.id
                          ? "bg-blue-600 text-white font-bold shadow-xs"
                          : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:bg-white/10"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* Email Delivery Status Filter */}
                <div className="flex items-center gap-1 bg-slate-50 dark:bg-[#0d0f1a] p-1 rounded-xl border border-slate-200 dark:border-white/10">
                  <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400 px-1 hidden 2xl:inline uppercase tracking-wider">
                    Email:
                  </span>
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "opened", label: "👁️ Received" },
                      { id: "sent", label: "✉️ Sent" },
                      { id: "failed", label: "⚠️ Failed" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setOrderEmailFilter(f.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        orderEmailFilter === f.id
                          ? "bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-400/30 shadow-xs"
                          : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:bg-white/10"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Direct Gateway Check Tool Button */}
                <button
                  type="button"
                  onClick={() => {
                    setPaymentLookupInitialQuery("");
                    setShowPaymentLookupModal(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/40 dark:border-blue-400/40 text-blue-600 dark:text-blue-400 hover:text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shadow-xs"
                  title="Open live payment verification tool for crypto or UPI"
                >
                  <span>💎</span>
                  <span>Check Pay</span>
                </button>
              </div>
            </div>

            {/* ── Date Range, Sorting & Grouping Toolbar ── */}
            <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs font-mono">
              {/* Left: Date Presets & Custom Picker */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] uppercase font-bold text-blue-600 dark:text-blue-400 px-1 flex items-center gap-1 shrink-0">
                  <span>📅</span>
                  <span>Timeline:</span>
                </span>

                <div className="flex items-center gap-1 bg-slate-50 dark:bg-[#0d0f1a] p-1 rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto scrollbar-none flex-wrap">
                  {(
                    [
                      { id: "all", label: "All Time" },
                      { id: "today", label: "Today" },
                      { id: "yesterday", label: "Yesterday" },
                      { id: "last7days", label: "7 Days" },
                      { id: "last30days", label: "30 Days" },
                      { id: "thisMonth", label: "This Month" },
                      { id: "custom", label: "Custom 📆" },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setOrderDateFilter(d.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        orderDateFilter === d.id
                          ? "bg-blue-600 text-white font-bold shadow-xs"
                          : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:bg-white/10"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                {/* Custom Date Pickers (Shown when custom is selected) */}
                {orderDateFilter === "custom" && (
                  <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#0d0f1a] p-1.5 rounded-xl border border-blue-500/40 dark:border-blue-400/40 animate-in fade-in duration-150 flex-wrap">
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="bg-white dark:bg-[#131624] text-slate-900 dark:text-slate-100 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs outline-none focus:border-blue-500 dark:border-blue-400"
                      title="From Date"
                    />
                    <span className="text-slate-500 dark:text-slate-400">to</span>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="bg-white dark:bg-[#131624] text-slate-900 dark:text-slate-100 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs outline-none focus:border-blue-500 dark:border-blue-400"
                      title="To Date"
                    />
                  </div>
                )}
              </div>

              {/* Right: Date-wise grouping toggle, Sorting direction, & CSV Export */}
              <div className="flex items-center gap-2 flex-wrap justify-between sm:justify-end">
                {/* Selected Range Stats pill */}
                <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Period Rev:</span>
                  <span className="text-emerald-400 font-bold">₹{dateMetrics.totalRev}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    ({dateMetrics.confirmedCount} paid / {dateMetrics.totalCount} orders)
                  </span>
                </div>

                {/* Group by Date Toggle */}
                <button
                  type="button"
                  onClick={() => setGroupByDate(!groupByDate)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    groupByDate
                      ? "bg-blue-600/20 text-blue-600 dark:text-blue-400 border-blue-500/40 dark:border-blue-400/40 shadow-xs"
                      : "bg-slate-50 dark:bg-[#0d0f1a] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/10 hover:text-slate-900 dark:text-slate-100"
                  }`}
                  title="Toggle grouping orders by calendar date"
                >
                  <span>🗓️</span>
                  <span>{groupByDate ? "Date Groups: ON" : "Date Groups: OFF"}</span>
                </button>

                {/* Sort Direction Toggle */}
                <button
                  type="button"
                  onClick={() => setOrderSortDirection(orderSortDirection === "desc" ? "asc" : "desc")}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] hover:bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                  title="Toggle chronological sort"
                >
                  <span>{orderSortDirection === "desc" ? "⬇️ Newest First" : "⬆️ Oldest First"}</span>
                </button>

                {/* Export CSV Button */}
                <button
                  type="button"
                  onClick={exportOrdersCsv}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-400/30 text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                  title="Download orders in this date range as CSV file"
                >
                  <span>📥</span>
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Orders Container */}
            <div className="rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-xl overflow-hidden">
              {/* Header with Title and Modern View Mode Switcher */}
              <div className="p-3.5 sm:p-5 border-b border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#090910]/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                      Customer Orders History
                    </h2>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-blue-600/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 dark:border-blue-400/30 font-semibold">
                      {filteredOrders.length} of {orders.length} orders
                    </span>
                  </div>
                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Zero-scroll navigation • Live status tracking • Instant credential audit
                  </p>
                </div>

                {/* View Mode Switcher: Cards vs Split Inspector vs Contained Table */}
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 self-stretch sm:self-auto overflow-x-auto scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setOrderViewMode("cards")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      orderViewMode === "cards"
                        ? "bg-blue-600 text-white shadow-sm font-black"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 hover:bg-white dark:bg-[#131624]"
                    }`}
                    title="Modern responsive cards layout (Fits screen, no scrolling right)"
                  >
                    <span>🗂️</span>
                    <span>Cards Feed</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOrderViewMode("split");
                      if (!selectedOrderId && filteredOrders.length > 0) {
                        setSelectedOrderId(filteredOrders[0].orderId);
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      orderViewMode === "split"
                        ? "bg-blue-600 text-white shadow-sm font-black"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 hover:bg-white dark:bg-[#131624]"
                    }`}
                    title="Split-pane inspector (Queue on left, detailed dossier on right)"
                  >
                    <span>📑</span>
                    <span>Split Inspector</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOrderViewMode("table")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      orderViewMode === "table"
                        ? "bg-blue-600 text-white shadow-sm font-black"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 hover:bg-white dark:bg-[#131624]"
                    }`}
                    title="Contained table with on-screen scrollbar"
                  >
                    <span>📊</span>
                    <span>Compact Table</span>
                  </button>
                </div>
              </div>

              {ordersLoading ? (
                <div className="py-16 text-center text-slate-500 dark:text-slate-400 text-sm font-mono">
                  <div className="inline-block w-6 h-6 border-2 border-blue-500 dark:border-blue-400 border-t-transparent rounded-full animate-spin mb-2" />
                  <p>Loading orders from Upstash Redis…</p>
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="py-16 px-4 text-center space-y-2">
                  <div className="text-4xl">📭</div>
                  <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {orderSearch || orderStatusFilter !== "all"
                      ? "No orders match your filter"
                      : "No orders recorded yet"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto font-mono">
                    {orderSearch || orderStatusFilter !== "all"
                      ? "Try resetting your search query or status filter above."
                      : "When customers generate a payment session, it will appear here instantly."}
                  </p>
                  {(orderSearch || orderStatusFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setOrderSearch("");
                        setOrderStatusFilter("all");
                      }}
                      className="mt-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 transition-colors cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              ) : orderViewMode === "cards" ? (
                /* ── 1. MODERN CARDS FEED VIEW (NO HORIZONTAL SCROLL REQUIRED) ── */
                <div className="p-2.5 sm:p-5 space-y-6">
                  {groupByDate ? (
                    dateGroupedOrders.map((group) => (
                      <div key={group.dateKey} className="space-y-3">
                        {/* Date Group Header */}
                        <div className="sticky top-14 z-20 flex items-center justify-between py-2 px-3.5 sm:px-4 rounded-xl bg-slate-50/95 dark:bg-[#090910]/95 backdrop-blur-md border border-slate-200 dark:border-white/10 text-xs font-mono shadow-sm">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                            <span className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm">
                              {group.label}
                            </span>
                            <span className="text-[10px] sm:text-[11px] text-blue-600 dark:text-blue-400 font-semibold px-2 py-0.5 rounded-full bg-blue-600/15 border border-blue-500/30 dark:border-blue-400/30">
                              {group.orders.length} {group.orders.length === 1 ? "order" : "orders"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-lg border border-emerald-500/25">
                              ₹{group.totalAmount} (~${(group.totalAmount * inrToUsdRate).toFixed(2)})
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                              {group.confirmedCount} paid
                              {group.pendingCount > 0 ? ` • ${group.pendingCount} pending` : ""}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 sm:gap-4">
                          {group.orders.map((ord) => renderOrderCard(ord))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 sm:gap-4">
                      {filteredOrders.map((ord) => renderOrderCard(ord))}
                    </div>
                  )}
                </div>
              ) : orderViewMode === "split" ? (
                /* ── 2. DUAL-PANE MASTER-DETAIL SPLIT INSPECTOR (ZERO HORIZONTAL SCROLL) ── */
                <div className="flex flex-col lg:flex-row min-h-[600px] border-t border-slate-200 dark:border-white/10">
                  {/* Left Column: Order Stream Queue */}
                  <div className="w-full lg:w-5/12 xl:w-4/12 max-h-[700px] overflow-y-auto p-3 space-y-2 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 bg-slate-50/40 dark:bg-[#090910]/40">
                    <div className="px-2 py-1 text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Select Order to Inspect ({filteredOrders.length})
                    </div>
                    {groupByDate ? (
                      dateGroupedOrders.map((group) => (
                        <div key={group.dateKey} className="space-y-1.5 mb-3">
                          <div className="sticky top-0 z-10 bg-slate-50/95 dark:bg-[#090910]/95 backdrop-blur-md text-[10px] font-mono font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 px-2 py-1 flex items-center justify-between border-b border-slate-200/60 dark:border-white/10 rounded-md">
                            <span>📅 {group.label}</span>
                            <span className="text-emerald-400 font-normal">₹{group.totalAmount}</span>
                          </div>
                          {group.orders.map((ord) => renderSplitItem(ord))}
                        </div>
                      ))
                    ) : (
                      filteredOrders.map((ord) => renderSplitItem(ord))
                    )}
                  </div>

                  {/* Right Column: Deep Order Record Inspector */}
                  {(() => {
                    const activeInspect =
                      filteredOrders.find((o) => o.orderId === selectedOrderId) ||
                      filteredOrders[0];
                    if (!activeInspect) {
                      return (
                        <div className="flex-1 flex items-center justify-center p-12 text-slate-500 dark:text-slate-400 font-mono text-sm">
                          Select an order from the list to view its complete audit details.
                        </div>
                      );
                    }
                    return (
                      <div className="flex-1 max-h-[700px] overflow-y-auto p-5 sm:p-7 space-y-6">
                        {/* Header Dossier */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10 gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-lg font-black text-blue-600 dark:text-blue-400">
                                #{activeInspect.orderId}
                              </span>
                              {getStatusBadge(activeInspect.status)}
                              {getPaymentMethodBadge(activeInspect)}
                              {getEmailStatusBadge(activeInspect)}
                            </div>
                            <p className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-1">
                              Session Created: {new Date(activeInspect.createdAt).toLocaleString()}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {activeInspect.status === "pending" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleFulfillOrder(activeInspect.orderId, activeInspect.email)}
                                  disabled={fulfillingOrderId === activeInspect.orderId}
                                  className="px-3.5 py-2 rounded-xl bg-linear-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white font-mono font-bold text-xs shadow-md shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50"
                                  title="Instantly fulfill order and email credentials from database inventory"
                                >
                                  {fulfillingOrderId === activeInspect.orderId ? "Fulfilling…" : "⚡ Fulfill & Send"}
                                </button>
                                {getOrderPaymentMethod(activeInspect) === "crypto" ? (
                                  <button
                                    type="button"
                                    onClick={() => handleCheckGatewayOrder(activeInspect.orderId, "crypto")}
                                    disabled={checkingGatewayOrderId === activeInspect.orderId}
                                    className="px-3 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-600 dark:text-blue-400 hover:text-white font-mono font-semibold text-xs border border-blue-500/40 dark:border-blue-400/40 transition-all cursor-pointer disabled:opacity-50"
                                    title="Check Atlos Crypto gateway for confirmed transaction"
                                  >
                                    {checkingGatewayOrderId === activeInspect.orderId && checkingGatewayMethod === "crypto" ? "Checking…" : "💎 Check Crypto"}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleCheckGatewayOrder(activeInspect.orderId, "upi")}
                                    disabled={checkingGatewayOrderId === activeInspect.orderId}
                                    className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-blue-600 dark:text-blue-400 hover:text-white font-mono font-semibold text-xs border border-blue-500/30 dark:border-blue-400/30 transition-all cursor-pointer disabled:opacity-50"
                                    title="Check UPI gateway for confirmed settlement"
                                  >
                                    {checkingGatewayOrderId === activeInspect.orderId && checkingGatewayMethod === "upi" ? "Checking…" : "🔄 Check UPI"}
                                  </button>
                                )}
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setAuditModalOrder(activeInspect);
                                setResendCustomEmail(activeInspect.email);
                                setResendStatusMsg(null);
                              }}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white hover:text-white font-mono font-bold text-xs shadow-md shadow-[#8083ff]/20 transition-all cursor-pointer"
                            >
                              ⚡ Audit &amp; Resend Email
                            </button>
                          </div>
                        </div>

                        {/* Customer & Transaction Breakdown Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-2">
                            <span className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block">
                              Buyer Email Address
                            </span>
                            <div className="flex items-center justify-between font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                              <span className="select-all truncate">{activeInspect.email}</span>
                              <button
                                type="button"
                                onClick={() => copyVal(activeInspect.email, `insp-em-${activeInspect.orderId}`)}
                                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-1 rounded cursor-pointer"
                              >
                                {copiedKey === `insp-em-${activeInspect.orderId}` ? "✓" : "📋"}
                              </button>
                            </div>
                          </div>

                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-2">
                            <span className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block">
                              Dual Currency Billing Total
                            </span>
                            <div className="flex items-baseline gap-2 font-mono">
                              <span className="text-xl font-black text-slate-900 dark:text-slate-100">₹{activeInspect.amount}</span>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                (~${((Number(activeInspect.amount) || 0) * inrToUsdRate).toFixed(2)} USD)
                              </span>
                              {activeInspect.quantity && activeInspect.quantity > 1 && (
                                <span className="text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-600/15 px-2 py-0.5 rounded">
                                  {activeInspect.quantity} Units
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block">
                                Payment Gateway Reference (UTR / TxID)
                              </span>
                              {getPaymentMethodBadge(activeInspect)}
                            </div>
                            {activeInspect.utr ? (
                              <div className="flex items-center justify-between font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold">
                                <span className="select-all truncate">{activeInspect.utr}</span>
                                <button
                                  type="button"
                                  onClick={() => copyVal(activeInspect.utr, `insp-utr-${activeInspect.orderId}`)}
                                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 p-1 rounded cursor-pointer"
                                >
                                  {copiedKey === `insp-utr-${activeInspect.orderId}` ? "✓" : "📋"}
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-xs text-slate-500/60 dark:text-slate-400/60">— No UTR or TxID submitted yet</span>
                            )}
                          </div>

                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-2">
                            <span className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400 block">
                              Email Delivery Timeline
                            </span>
                            <div className="font-mono text-xs space-y-1">
                              {activeInspect.emailOpenedAt ? (
                                <div className="text-emerald-600 dark:text-emerald-400">
                                  ✓ Customer opened email on {new Date(activeInspect.emailOpenedAt).toLocaleString()}
                                </div>
                              ) : activeInspect.emailSentAt ? (
                                <div className="text-slate-500 dark:text-slate-400">
                                  ✉️ Dispatched at {new Date(activeInspect.emailSentAt).toLocaleTimeString()}
                                </div>
                              ) : (
                                <div className="text-slate-500/60 dark:text-slate-400/60">Email pending dispatch</div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Complete Credentials Display */}
                        <div className="space-y-2">
                          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                            Delivered Account Credentials Payload
                          </h3>
                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10">
                            {renderOrderCredentials(activeInspect)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* ── 3. FIXED CONTAINED TABLE VIEW (ON-SCREEN SCROLLBAR, NEVER SCROLL DOWN 2000PX) ── */
                <div className="max-h-[580px] overflow-auto scrollbar-thin">
                  <table className="w-full min-w-[850px] text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-[#090910] border-b border-slate-200 dark:border-white/10 z-10 shadow-sm">
                      <tr className="text-slate-500 dark:text-slate-400 font-mono font-bold uppercase tracking-wider text-[11px]">
                        <th className="py-3 px-4">Order ID</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Amount</th>
                        <th className="py-3 px-4">Method</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Email Receipt</th>
                        <th className="py-3 px-4">Bank UTR / Tx</th>
                        <th className="py-3 px-4">Delivered Accounts</th>
                        <th className="py-3 px-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/10/60 bg-white/50 dark:bg-[#131624]/50">
                      {groupByDate ? (
                        dateGroupedOrders.map((group) => (
                          <Fragment key={group.dateKey}>
                            <tr className="bg-slate-50/90 dark:bg-[#0d0f1a]/90 border-y border-slate-200 dark:border-white/10 font-mono text-xs">
                              <td colSpan={9} className="py-2.5 px-4 text-slate-900 dark:text-slate-100">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                  <div className="flex items-center gap-2 font-bold">
                                    <span className="text-base">📅</span>
                                    <span className="text-sm text-blue-600 dark:text-blue-400">{group.label}</span>
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 bg-white dark:bg-[#131624] px-2 py-0.5 rounded-full border border-slate-200 dark:border-white/10">
                                      {group.orders.length} {group.orders.length === 1 ? "order" : "orders"}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 text-xs">
                                    <span className="text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-lg border border-emerald-500/20">
                                      Revenue: ₹{group.totalAmount} (~${(group.totalAmount * inrToUsdRate).toFixed(2)})
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                                      {group.confirmedCount} Paid • {group.pendingCount} Pending
                                    </span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                            {group.orders.map((ord) => renderTableRow(ord))}
                          </Fragment>
                        ))
                      ) : (
                        filteredOrders.map((ord) => renderTableRow(ord))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── TAB 3: CUSTOM PRODUCTS MANAGEMENT ── */}
        {tab === "products" && (
          <AdminProductsManager adminPassword={password} />
        )}

        {/* ── TAB 4: PROMO COUPONS MANAGEMENT ── */}
        {tab === "coupons" && (
          <AdminCouponsManager adminPassword={password} />
        )}

        {/* ── TAB 5: EMAIL BRANDING & ADMIN PROFILE ── */}
        {tab === "email" && (
          <AdminEmailSettings adminPassword={password} />
        )}

        {/* ── TAB 6: ABANDONED CART RECOVERY ── */}
        {tab === "recovery" && (
          <AdminRecoveryManager adminPassword={password} />
        )}

        {/* ── TAB 7: TELEGRAM & DISCORD BOT CENTER ── */}
        {tab === "bot" && (
          <AdminBotManager adminPassword={password} />
        )}

        {/* ── TAB 8: MONGODB SUPPORT TICKETS ── */}
        {tab === "support" && (
          <AdminSupportManager adminPassword={password} />
        )}
      </main>

      {/* ── EMAIL RECEIPT & AUDIT MODAL DIALOG ── */}
      {auditModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setAuditModalOrder(null)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 p-5 sm:p-7 shadow-2xl space-y-5 text-slate-900 dark:text-slate-100 text-xs scrollbar-thin"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xl">📬</span>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                    Email Delivery &amp; Receipt Audit
                  </h3>
                </div>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  Verify whether the customer received, opened, or confirmed their credentials email.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditModalOrder(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 flex items-center justify-center text-sm cursor-pointer transition-colors shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Current Receipt Status Highlight Banner */}
            <div
              className={`p-4 rounded-xl border flex items-start gap-3.5 ${
                auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened"
                  ? "bg-emerald-600/15 border-emerald-500/40 dark:border-emerald-400/40 text-emerald-600 dark:text-emerald-400"
                  : auditModalOrder.emailStatus === "failed"
                  ? "bg-rose-50 dark:bg-rose-500/15 border-rose-300/30 dark:border-rose-400/30 text-rose-600 dark:text-rose-300"
                  : auditModalOrder.emailStatus === "sent" || (auditModalOrder.status === "confirmed" && !auditModalOrder.emailStatus)
                  ? "bg-blue-600/15 border-blue-500/30 dark:border-blue-400/30 text-blue-600 dark:text-blue-400"
                  : "bg-slate-50 dark:bg-[#0d0f1a] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
              }`}
            >
              <div className="text-2xl shrink-0 mt-0.5">
                {auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened"
                  ? "✅"
                  : auditModalOrder.emailStatus === "failed"
                  ? "❌"
                  : auditModalOrder.emailStatus === "sent" || (auditModalOrder.status === "confirmed" && !auditModalOrder.emailStatus)
                  ? "✉️"
                  : "⏳"}
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  {auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened"
                    ? "Email Delivered & Received by Customer"
                    : auditModalOrder.emailStatus === "failed"
                    ? "Email Delivery Failed"
                    : auditModalOrder.emailStatus === "sent" || (auditModalOrder.status === "confirmed" && !auditModalOrder.emailStatus)
                    ? "Email Dispatched — Awaiting Customer Open"
                    : "Payment Pending — Email Not Sent"}
                </div>
                <p className="text-xs opacity-80 leading-relaxed font-mono">
                  {auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened"
                    ? `The customer opened this email${
                        auditModalOrder.emailOpenCount && auditModalOrder.emailOpenCount > 1
                          ? ` ${auditModalOrder.emailOpenCount} times`
                          : ""
                      }${
                        auditModalOrder.emailConfirmedManually
                          ? " and verified receipt via the web confirmation portal"
                          : " (detected by email open tracking pixel)"
                      }.`
                    : auditModalOrder.emailStatus === "failed"
                    ? `Error: ${auditModalOrder.emailError || "SMTP server failed to deliver"}`
                    : auditModalOrder.emailStatus === "sent" || (auditModalOrder.status === "confirmed" && !auditModalOrder.emailStatus)
                    ? "The credentials were submitted to Gmail SMTP and delivered to the customer mailbox. Tracking pixel is awaiting customer open."
                    : "Email will be automatically sent when payment is confirmed."}
                </p>
              </div>
            </div>

            {/* Audit Diagnostics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Order ID */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1">
                <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Order ID</span>
                <span className="font-mono text-blue-600 dark:text-blue-400 text-xs font-semibold">{auditModalOrder.orderId}</span>
              </div>

              {/* Payment Method */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1">
                <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Payment Gateway</span>
                <div>{getPaymentMethodBadge(auditModalOrder)}</div>
              </div>

              {/* Customer Email */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Recipient Email</span>
                  <button
                    type="button"
                    onClick={() => copyVal(auditModalOrder.email, "audit-email")}
                    className="font-mono text-[10px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 cursor-pointer"
                  >
                    {copiedKey === "audit-email" ? "✓ Copied" : "📋 Copy"}
                  </button>
                </div>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 text-xs truncate block select-all">{auditModalOrder.email}</span>
              </div>

              {/* Email Sent At */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1">
                <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Dispatched via SMTP</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 text-xs">
                  {auditModalOrder.emailSentAt
                    ? new Date(auditModalOrder.emailSentAt).toLocaleString()
                    : auditModalOrder.status === "confirmed"
                    ? "Yes (Automated)"
                    : "Not sent"}
                </span>
                {auditModalOrder.emailResentCount ? (
                  <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400 block font-semibold">
                    Resent {auditModalOrder.emailResentCount} time(s)
                  </span>
                ) : null}
              </div>

              {/* Email Opened At */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1">
                <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">First Opened / Received</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 text-xs">
                  {auditModalOrder.emailOpenedAt
                    ? new Date(auditModalOrder.emailOpenedAt).toLocaleString()
                    : "Awaiting open detection"}
                </span>
                {auditModalOrder.emailLastOpenedAt && auditModalOrder.emailLastOpenedAt !== auditModalOrder.emailOpenedAt ? (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block font-mono">
                    Last: {new Date(auditModalOrder.emailLastOpenedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                ) : null}
              </div>

              {/* Message ID */}
              {auditModalOrder.emailMessageId && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1 col-span-1 sm:col-span-2">
                  <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">SMTP Message ID</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all select-all">
                    {auditModalOrder.emailMessageId}
                  </span>
                </div>
              )}

              {/* Client User Agent (Device) */}
              {auditModalOrder.emailClientUserAgent && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-1 col-span-1 sm:col-span-2">
                  <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Email Client / Proxy Device</span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 break-all">
                    {auditModalOrder.emailClientUserAgent}
                  </span>
                </div>
              )}
            </div>

            {/* Unfulfilled Order / Received Payment Alert & Fast Fulfill Banner */}
            {(!auditModalOrder.deliveredCredential && (!auditModalOrder.deliveredCredentials || auditModalOrder.deliveredCredentials.length === 0)) && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                <div className="flex items-start gap-3">
                  <span className="text-2xl shrink-0">⚡</span>
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-amber-300">
                      Payment Received on UPI? Fulfill Order Now
                    </div>
                    <p className="text-xs text-amber-200/80 leading-relaxed font-mono">
                      If you received the UPI payment for this order, you can immediately fulfill it from database inventory or verify gateway settlement to send the credentials email to <strong>{auditModalOrder.email}</strong> right now.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleFulfillOrder(auditModalOrder.orderId, resendCustomEmail)}
                    disabled={fulfillingOrderId === auditModalOrder.orderId}
                    className="px-4 py-2 rounded-xl bg-linear-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white font-mono font-bold text-xs uppercase tracking-wider shadow-lg hover:shadow-emerald-500/25 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {fulfillingOrderId === auditModalOrder.orderId ? (
                      <>
                        <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Fulfilling…</span>
                      </>
                    ) : (
                      <>
                        <span>⚡</span>
                        <span>Fulfill from Stock &amp; Send Email</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCheckGatewayOrder(auditModalOrder.orderId, "crypto")}
                    disabled={checkingGatewayOrderId === auditModalOrder.orderId}
                    className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-600 dark:text-blue-400 hover:text-white font-mono font-semibold text-xs border border-blue-500/40 dark:border-blue-400/40 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {checkingGatewayOrderId === auditModalOrder.orderId && checkingGatewayMethod === "crypto" ? (
                      <>
                        <span className="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        <span>Verifying Atlos…</span>
                      </>
                    ) : (
                      <>
                        <span>💎</span>
                        <span>Check Crypto Gateway</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCheckGatewayOrder(auditModalOrder.orderId, "upi")}
                    disabled={checkingGatewayOrderId === auditModalOrder.orderId}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 text-blue-600 dark:text-blue-400 hover:text-white font-mono font-semibold text-xs border border-blue-500/30 dark:border-blue-400/30 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {checkingGatewayOrderId === auditModalOrder.orderId && checkingGatewayMethod === "upi" ? (
                      <>
                        <span className="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        <span>Verifying Bank…</span>
                      </>
                    ) : (
                      <>
                        <span>🔄</span>
                        <span>Check UPI Gateway</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCustomInputs(!showCustomInputs)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 font-mono text-xs border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                  >
                    {showCustomInputs ? "Hide Custom Fields" : "+ Attach Custom Account"}
                  </button>
                </div>

                {/* Custom Credential Fields (Accordion) */}
                {showCustomInputs && (
                  <div className="p-3.5 rounded-xl bg-[#090d16] border border-slate-200 dark:border-white/10 space-y-3 pt-3 animate-in fade-in duration-200">
                    <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider block font-mono">
                      Assign Specific Account Credentials to Customer
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={customLoginInput}
                        onChange={(e) => setCustomLoginInput(e.target.value)}
                        placeholder="Account ID / Email / Username"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500 dark:border-blue-400"
                      />
                      <input
                        type="text"
                        value={customPasswordInput}
                        onChange={(e) => setCustomPasswordInput(e.target.value)}
                        placeholder="Account Password"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500 dark:border-blue-400"
                      />
                      <input
                        type="text"
                        value={customTokenInput}
                        onChange={(e) => setCustomTokenInput(e.target.value)}
                        placeholder="Token / License Key (Optional)"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500 dark:border-blue-400"
                      />
                      <input
                        type="text"
                        value={custom2faInput}
                        onChange={(e) => setCustom2faInput(e.target.value)}
                        placeholder="2FA / PIN / Backup Code (Optional)"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500 dark:border-blue-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!customLoginInput.trim() && !customPasswordInput.trim() && !customTokenInput.trim()) {
                          alert("Please enter at least an Account Login, Password, or Token.");
                          return;
                        }
                        handleFulfillOrder(auditModalOrder.orderId, resendCustomEmail, [
                          {
                            email: customLoginInput.trim() || auditModalOrder.email,
                            password: customPasswordInput.trim(),
                            token: customTokenInput.trim(),
                            twoFactorKey: custom2faInput.trim(),
                            fields: {
                              id: customLoginInput.trim() || auditModalOrder.email,
                              password: customPasswordInput.trim(),
                              token: customTokenInput.trim(),
                              pin: custom2faInput.trim(),
                            },
                          },
                        ]);
                      }}
                      disabled={fulfillingOrderId === auditModalOrder.orderId}
                      className="w-full py-2 rounded-lg bg-linear-to-r from-[#6366f1] to-[#8b5cf6] text-white font-mono font-bold text-xs uppercase tracking-wider shadow hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                    >
                      Deliver These Custom Credentials &amp; Send Email Now &rarr;
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Resend Action Form */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5 font-mono">
                  <span>✉️</span> Resend Credentials Email
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  Deliver immediately with live tracking pixel
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="email"
                  value={resendCustomEmail}
                  onChange={(e) => setResendCustomEmail(e.target.value)}
                  placeholder="Recipient email address…"
                  className="flex-1 px-3.5 py-2 rounded-lg bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 text-xs font-mono placeholder:text-slate-400 outline-none focus:border-blue-500 dark:border-blue-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => handleResendEmail(auditModalOrder.orderId, resendCustomEmail)}
                  disabled={resendingEmail || !resendCustomEmail.trim()}
                  className="px-4 py-2 rounded-lg font-bold font-mono text-xs bg-blue-600 hover:bg-blue-700 text-white hover:text-white disabled:opacity-50 flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md shadow-[#8083ff]/20 shrink-0"
                >
                  {resendingEmail ? (
                    <>
                      <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Sending…</span>
                    </>
                  ) : (
                    <>
                      <span>📧 Resend Now</span>
                    </>
                  )}
                </button>
              </div>

              {resendStatusMsg && (
                <div
                  className={`text-xs p-2.5 rounded-lg flex items-center gap-2 font-mono ${
                    resendStatusMsg.type === "success"
                      ? "bg-emerald-600/20 border border-emerald-500/30 dark:border-emerald-400/30 text-emerald-600 dark:text-emerald-400"
                      : "bg-rose-50 dark:bg-rose-500/15 border border-rose-300/30 dark:border-rose-400/30 text-rose-600 dark:text-rose-300"
                  }`}
                >
                  <span>{resendStatusMsg.type === "success" ? "✅" : "⚠️"}</span>
                  <span>{resendStatusMsg.text}</span>
                </div>
              )}
            </div>

            {/* Secondary Actions: Manual Override & Direct Links */}
            <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
              <span className="font-mono text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
                Verification Tools &amp; Manual Override
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {/* Toggle Manual Confirmation */}
                <button
                  type="button"
                  onClick={() =>
                    handleToggleManualReceipt(
                      auditModalOrder.orderId,
                      !(auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened")
                    )
                  }
                  disabled={togglingManualReceipt}
                  className={`px-3 py-2 rounded-lg font-mono font-semibold text-xs border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened"
                      ? "bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-300"
                      : "bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-500/30 dark:border-emerald-400/30 text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {togglingManualReceipt ? (
                    <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : auditModalOrder.emailOpened || auditModalOrder.emailStatus === "opened" ? (
                    "↩️ Mark as Unopened"
                  ) : (
                    "✅ Mark Received Manually"
                  )}
                </button>

                {/* Copy Receipt Link */}
                <button
                  type="button"
                  onClick={() => {
                    const confirmUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/api/track-email/confirm?orderId=${encodeURIComponent(auditModalOrder.orderId)}`;
                    copyVal(confirmUrl, `audit-conf-${auditModalOrder.orderId}`);
                  }}
                  className="px-3 py-2 rounded-lg font-mono font-semibold text-xs bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-slate-100 transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {copiedKey === `audit-conf-${auditModalOrder.orderId}` ? "✓ Link Copied" : "🔗 Copy Web Receipt Link"}
                </button>

                {/* Open Confirmation Page in New Tab (Test) */}
                <a
                  href={`/api/track-email/confirm?orderId=${encodeURIComponent(auditModalOrder.orderId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-lg font-mono font-semibold text-xs bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:bg-white/15 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-slate-100 transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  ↗️ Open Web Voucher
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── EMERGENCY WEBSITE KILL-SWITCH CONFIRMATION MODAL ── */}
      {showMaintenanceModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-50 dark:bg-[#0d0f1a] rounded-2xl shadow-2xl border-2 border-red-500/80 text-slate-900 dark:text-slate-100 p-6 space-y-5 animate-in zoom-in-95">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-2xl shrink-0">
                🛑
              </div>
              <div>
                <h3 className="text-lg font-black text-white font-mono tracking-tight">
                  Emergency Kill-Switch: Turn OFF Website
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  Stop ongoing attacks, bot loops, and pause all customer purchases immediately.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-xs font-mono text-red-200 space-y-2 leading-relaxed">
              <p>
                <strong>What happens when you turn OFF the website:</strong>
              </p>
              <ul className="list-disc list-inside space-y-1 text-red-200/90 text-[11px]">
                <li>All public store pages immediately display the Store Maintenance screen.</li>
                <li>Checkout, payment gateways (UPI &amp; Atlos Crypto), and order creation are frozen.</li>
                <li>Attackers executing script loops will receive HTTP 503 Service Unavailable.</li>
                <li><strong>This Admin Portal stays 100% accessible to you</strong> so you can inspect orders and turn the store back ON with 1 click.</li>
              </ul>
            </div>

            <div className="space-y-1.5 font-mono text-xs">
              <label className="text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] block">
                Public Maintenance Notice / Reason (Optional):
              </label>
              <input
                type="text"
                value={maintenanceReasonInput}
                onChange={(e) => setMaintenanceReasonInput(e.target.value)}
                placeholder="e.g. Under scheduled security maintenance & infrastructure audit."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 text-xs font-mono placeholder:text-slate-400 outline-none focus:border-red-500 transition-colors"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowMaintenanceModal(false)}
                disabled={maintenanceLoading}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 font-mono text-xs font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleToggleMaintenance(true, maintenanceReasonInput)}
                disabled={maintenanceLoading}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-mono font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/30 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {maintenanceLoading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Turning OFF...</span>
                  </>
                ) : (
                  <>
                    <span>🚨 Yes, Turn OFF Website Now</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ACTIVE ADMIN SESSIONS & IP SECURITY MODAL ── */}
      {showSessionsModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in">
          <div className="relative w-full max-w-2xl bg-slate-50 dark:bg-[#0d0f1a] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 p-5 sm:p-6 space-y-4 animate-in zoom-in-95 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 dark:border-blue-400/30 flex items-center justify-center text-xl shrink-0">
                  🛡️
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-white font-mono tracking-tight flex items-center gap-2">
                    <span>Admin Sessions &amp; IP Activity</span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-600/20 text-blue-600 dark:text-blue-400 text-[11px] font-bold">
                      {activeSessions.length} Active
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    Track connected admin IPs, detect unauthorized logins, and terminate remote sessions.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSessionsModal(false)}
                className="w-8 h-8 rounded-lg bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 flex items-center justify-center font-mono text-sm cursor-pointer transition-colors"
                title="Close modal"
              >
                ✕
              </button>
            </div>

            {/* Current IP & Quick Kill Bar */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Your Connected IP:
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#1f2430] border border-slate-200 dark:border-white/15 font-mono font-bold text-xs text-white">
                  {adminIp || "Detecting…"}
                </span>
              </div>

              <button
                type="button"
                onClick={handleRevokeAllOtherSessions}
                disabled={sessionsLoading || activeSessions.length <= 1}
                className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 hover:text-white text-xs font-mono font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1.5"
                title="Immediately terminate all other admin sessions except this device"
              >
                <span>⚡</span>
                <span>Revoke All Other Sessions</span>
              </button>
            </div>

            {/* Feedback alert */}
            {sessionsFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
                  sessionsFeedback.type === "success"
                    ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                    : "bg-red-950/40 border-red-500/40 text-red-300"
                }`}
              >
                <span>{sessionsFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setSessionsFeedback(null)}
                  className="text-xs font-bold hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Scrollable Sessions List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[160px]">
              {sessionsLoading && activeSessions.length === 0 ? (
                <div className="p-8 text-center text-slate-500 dark:text-slate-400 font-mono text-xs flex flex-col items-center justify-center gap-2">
                  <span className="w-5 h-5 border-2 border-blue-500 dark:border-blue-400 border-t-transparent rounded-full animate-spin" />
                  <span>Loading active sessions from secure store…</span>
                </div>
              ) : activeSessions.length === 0 ? (
                <div className="p-8 text-center text-slate-500 dark:text-slate-400 font-mono text-xs">
                  No other active admin sessions found.
                </div>
              ) : (
                activeSessions.map((s, idx) => (
                  <div
                    key={s.fullId || idx}
                    className={`p-3.5 rounded-xl border transition-all ${
                      s.isCurrent
                        ? "bg-[#181f30]/60 border-blue-500/40 dark:border-blue-400/40 shadow-xs shadow-[#8083ff]/5"
                        : "bg-white dark:bg-[#131624] border-slate-200 dark:border-white/10 hover:border-[#383d4a]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {s.isCurrent ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              THIS DEVICE (CURRENT)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold">
                              REMOTE SESSION
                            </span>
                          )}
                          <span className="font-mono text-xs text-slate-900 dark:text-slate-100 font-bold">
                            IP: {s.ip}
                          </span>
                        </div>

                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate" title={s.userAgent}>
                          🖥️ {s.userAgent}
                        </p>

                        <div className="flex items-center gap-3 text-[10px] font-mono text-slate-500/80 dark:text-slate-400/80">
                          <span>Logged in: {new Date(s.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                          <span>•</span>
                          <span>Last active: {new Date(s.lastActiveAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center">
                        {!s.isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSingleSession(s.fullId)}
                            disabled={sessionsLoading}
                            className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/25 border border-red-500/30 text-red-300 hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer"
                            title="Disconnect this remote session"
                          >
                            Terminate
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={fetchSessions}
                disabled={sessionsLoading}
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#131624] hover:bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 font-mono text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <span className={sessionsLoading ? "animate-spin" : ""}>🔄</span>
                <span>Refresh Sessions</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSessionsModal(false)}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white hover:text-white font-mono text-xs font-bold cursor-pointer transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PAYMENT LOOKUP & VERIFY MODAL (CRYPTO & UPI) ── */}
      <AdminPaymentLookupModal
        adminPassword={password}
        isOpen={showPaymentLookupModal}
        onClose={() => setShowPaymentLookupModal(false)}
        onOrderFulfilled={fetchOrders}
        initialQuery={paymentLookupInitialQuery}
      />
    </div>
  );
}

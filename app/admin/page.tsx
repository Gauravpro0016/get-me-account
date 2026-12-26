"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { AdminOrdersSection, type AdminOrder } from "@/components/AdminOrdersSection";
import { AdminProductsManager } from "@/components/AdminProductsManager";
import { AdminCouponsManager } from "@/components/AdminCouponsManager";
import { AdminRecoveryManager } from "@/components/AdminRecoveryManager";
import { AdminSupportManager } from "@/components/AdminSupportManager";
import { AdminSettingsHub } from "@/components/AdminSettingsHub";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { APP_CONFIG } from "@/lib/config";
import { useTheme } from "@/lib/theme-context";
import {
  Sun,
  Moon,
  Monitor,
  Lock,
  LogOut,
  ShoppingBag,
  Package,
  Ticket,
  Magnet,
  LifeBuoy,
  Shield,
  RefreshCw,
  ExternalLink,
  TrendingUp,
  CheckCircle2,
  Clock,
} from "lucide-react";

type MainSection = "orders" | "products" | "support" | "admin";
type ProductsSubSection = "catalog" | "coupons" | "recovery";

export default function AdminPage() {
  const { theme, preference, setTheme } = useTheme();
  const cycleAdminTheme = () => {
    if (preference === "auto") setTheme(theme === "dark" ? "light" : "dark");
    else if (preference === "light") setTheme("dark");
    else setTheme("auto");
  };

  // ── Auth State ───────────────────────────────────────────────────────────
  const [password, setPassword] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [adminIp, setAdminIp] = useState("");
  const [authInput, setAuthInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [loginTurnstileToken, setLoginTurnstileToken] = useState("");
  const [loginTurnstileReady, setLoginTurnstileReady] = useState(false);
  const [loginTurnstileReset, setLoginTurnstileReset] = useState(0);

  // ── Navigation State ─────────────────────────────────────────────────────
  const [section, setSection] = useState<MainSection>("orders");
  const [productsSub, setProductsSub] = useState<ProductsSubSection>("catalog");

  // ── Orders State ─────────────────────────────────────────────────────────
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  // Restore existing cookie session or sessionStorage fallback
  useEffect(() => {
    let mounted = true;
    const checkExistingSession = async () => {
      try {
        const savedToken = sessionStorage.getItem("adminSessionToken") || "";
        const savedPwd = sessionStorage.getItem("adminPwd") || "";
        const res = await fetch("/api/admin/auth/sessions", {
          headers: {
            ...(savedToken ? { "x-admin-session": savedToken } : {}),
            ...(savedPwd ? { "x-admin-password": savedPwd } : {}),
          },
          credentials: "include",
        });
        if (res.ok) {
          const data = await res.json();
          if (mounted && data.success) {
            if (data.currentIp) setAdminIp(data.currentIp);
            if (savedToken) setSessionToken(savedToken);
            else if (data.currentSession?.id) setSessionToken(data.currentSession.id);
            if (savedPwd) setPassword(savedPwd);
            setAuthenticated(true);
            return;
          }
        }
      } catch {
        // fallback below
      }

      try {
        const saved = sessionStorage.getItem("adminPwd");
        const savedToken = sessionStorage.getItem("adminSessionToken");
        if ((saved && saved.trim()) || (savedToken && savedToken.trim())) {
          if (mounted) {
            if (saved) setPassword(saved.trim());
            if (savedToken) setSessionToken(savedToken.trim());
            setAuthenticated(true);
          }
        }
      } catch {}
    };

    checkExistingSession();
    return () => {
      mounted = false;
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
    setAuthenticated(false);
    setAuthInput("");
    setAuthError("");
    setOrders([]);
  }, [sessionToken]);

  const handleLogin = async () => {
    setAuthError("");
    const cleanInput = authInput.trim();
    if (!cleanInput) {
      setAuthError("Please enter your admin password.");
      return;
    }
    if (loginTurnstileReady && !loginTurnstileToken) {
      setAuthError("Please complete the Cloudflare verification check first.");
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: cleanInput,
          turnstileToken: loginTurnstileToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setAuthError(data.error || "Too many attempts. Your IP has been temporarily rate-limited.");
        setLoginTurnstileReset((n) => n + 1);
        setAuthLoading(false);
        return;
      }
      if (!res.ok) {
        setAuthError(data.error || "Wrong password. Try again.");
        setLoginTurnstileReset((n) => n + 1);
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

  const fetchOrders = useCallback(
    async (forceSync: boolean = false) => {
      if (!authenticated) return;
      setOrdersLoading(true);
      try {
        const res = await fetch(forceSync ? "/api/admin/orders?sync=1" : "/api/admin/orders", {
          headers: {
            ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
            ...(password ? { "x-admin-password": password } : {}),
          },
          credentials: "include",
          cache: "no-store",
        });
        if (res.status === 401) {
          handleLogout();
          setAuthError("Session expired or invalid admin password. Please log in again.");
          return;
        }
        if (!res.ok) throw new Error("Failed to load orders");
        const data = await res.json();
        setOrders(Array.isArray(data.orders) ? data.orders : []);
      } catch (err) {
        console.error("Failed to fetch orders:", err);
      } finally {
        setOrdersLoading(false);
      }
    },
    [authenticated, password, sessionToken, handleLogout]
  );

  useEffect(() => {
    if (authenticated) {
      fetchOrders(false);
    }
  }, [authenticated, fetchOrders]);

  const handlePasswordChanged = useCallback((newPassword: string) => {
    setPassword(newPassword);
    try {
      sessionStorage.setItem("adminPwd", newPassword);
    } catch {}
  }, []);

  const summary = useMemo(() => {
    const confirmed = orders.filter((o) => o.status === "confirmed");
    const pending = orders.filter((o) => o.status === "pending" || o.status === "underpaid");
    const totalInr = confirmed.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    const totalUsd = totalInr * (APP_CONFIG.inrToUsdRate || 0.01);
    return {
      totalOrders: orders.length,
      confirmedCount: confirmed.length,
      pendingCount: pending.length,
      totalInr,
      totalUsd,
    };
  }, [orders]);

  // ── Login Gate ───────────────────────────────────────────────────────────
  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#f8fbf9] dark:bg-[#060b09] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
        <div
          className="fixed top-4 right-4 z-50 flex items-center gap-2"
          title="Cycle color theme"
        >
          <button
            onClick={cycleAdminTheme}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 dark:bg-[#0c1410]/90 border border-emerald-200 dark:border-emerald-900/50 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm cursor-pointer"
          >
            {preference === "auto" ? (
              <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : theme === "dark" ? (
              <Moon className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span className="capitalize">{preference}</span>
          </button>
        </div>

        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0c1410] border border-emerald-200/80 dark:border-emerald-900/50 shadow-xl p-7 space-y-6 relative z-30">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/20">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">
                {APP_CONFIG.storeName} Admin
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Protected by MongoDB sessions &amp; Cloudflare verification
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Admin Password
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
                placeholder="Enter admin password..."
                className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#08100c] text-slate-900 dark:text-white placeholder:text-slate-400 text-sm outline-none transition-all border ${
                  authError
                    ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                    : "border-slate-200 dark:border-white/10 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                }`}
              />
              {authError && (
                <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {authError}
                </p>
              )}
            </div>

            <TurnstileWidget
              onVerify={(token) => {
                setLoginTurnstileToken(token);
                if (token && authError.includes("Cloudflare")) setAuthError("");
              }}
              onReadyChange={setLoginTurnstileReady}
              resetTrigger={loginTurnstileReset}
            />

            <button
              id="admin-login-btn"
              onClick={handleLogin}
              disabled={authLoading || (loginTurnstileReady && !loginTurnstileToken)}
              className="w-full py-3.5 px-4 rounded-xl font-bold text-xs uppercase tracking-wider text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition-all shadow-lg shadow-emerald-600/20 cursor-pointer flex items-center justify-center gap-2"
            >
              {authLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <span>Unlock Admin Panel</span>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: MainSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "orders", label: "Orders", icon: ShoppingBag, badge: summary.totalOrders },
    { id: "products", label: "Products", icon: Package },
    { id: "support", label: "Support", icon: LifeBuoy },
    { id: "admin", label: "Admin", icon: Shield },
  ];

  const productSubTabs: Array<{
    id: ProductsSubSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "catalog", label: "Products & Stock", icon: Package },
    { id: "coupons", label: "Coupons", icon: Ticket },
    { id: "recovery", label: "Recovery", icon: Magnet },
  ];

  return (
    <div className="min-h-screen bg-[#f8fbf9] dark:bg-[#060b09] text-slate-900 dark:text-slate-100 pb-14">
      {/* Top Sticky Navbar */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#0c1410]/90 backdrop-blur-md border-b border-emerald-200/70 dark:border-emerald-900/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-emerald-600/20">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sm sm:text-base tracking-tight truncate">
                  {APP_CONFIG.storeName} Admin
                </span>
                <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  <TrendingUp className="w-3 h-3" />${summary.totalUsd.toFixed(2)}
                </span>
              </div>
              {adminIp && (
                <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                  Session IP: {adminIp}
                </p>
              )}
            </div>
          </div>

          {/* Primary 4-Section Nav */}
          <nav className="hidden md:flex items-center gap-1.5 bg-emerald-50/70 dark:bg-[#08100c] p-1 rounded-xl border border-emerald-200/70 dark:border-emerald-900/40">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/5"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {typeof item.badge === "number" && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Header Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchOrders(false)}
              disabled={ordersLoading}
              title="Reload orders"
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#08100c] text-slate-600 dark:text-slate-300 hover:border-emerald-400 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${ordersLoading ? "animate-spin text-emerald-600" : ""}`} />
            </button>

            <button
              type="button"
              onClick={cycleAdminTheme}
              title={`Theme: ${preference}`}
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#08100c] text-slate-600 dark:text-slate-300 hover:border-emerald-400 cursor-pointer"
            >
              {preference === "auto" ? (
                <Monitor className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : theme === "dark" ? (
                <Moon className="w-4 h-4 text-emerald-400" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
            </button>

            <Link
              href="/"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#08100c] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Store</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav Bar */}
        <div className="md:hidden border-t border-emerald-100 dark:border-emerald-900/40 px-4 py-2 grid grid-cols-4 gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  active
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 dark:bg-[#08100c] text-slate-600 dark:text-slate-300"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6 relative z-30">
        {/* Compact Overview Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white dark:bg-[#0c1410] border border-emerald-200/70 dark:border-emerald-900/40 p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Revenue
              </p>
              <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                ${summary.totalUsd.toFixed(2)}
              </p>
            </div>
            <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0c1410] border border-emerald-200/70 dark:border-emerald-900/40 p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Orders
              </p>
              <p className="text-lg font-extrabold mt-0.5">{summary.totalOrders}</p>
            </div>
            <ShoppingBag className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0c1410] border border-emerald-200/70 dark:border-emerald-900/40 p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Confirmed
              </p>
              <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {summary.confirmedCount}
              </p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0c1410] border border-emerald-200/70 dark:border-emerald-900/40 p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Pending / Short
              </p>
              <p className="text-lg font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                {summary.pendingCount}
              </p>
            </div>
            <Clock className="w-5 h-5 text-amber-500" />
          </div>
        </div>

        {/* Section 1: Orders */}
        {section === "orders" && (
          <AdminOrdersSection
            orders={orders}
            loading={ordersLoading}
            adminPassword={password}
            sessionToken={sessionToken}
            onRefresh={fetchOrders}
          />
        )}

        {/* Section 2: Products (Catalog + Coupons + Recovery) */}
        {section === "products" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-[#0c1410] p-1.5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/40 w-fit">
              {productSubTabs.map((sub) => {
                const Icon = sub.icon;
                const active = productsSub === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setProductsSub(sub.id)}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-white/5"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>

            {productsSub === "catalog" && <AdminProductsManager adminPassword={password} />}
            {productsSub === "coupons" && <AdminCouponsManager adminPassword={password} />}
            {productsSub === "recovery" && <AdminRecoveryManager adminPassword={password} />}
          </div>
        )}

        {/* Section 3: Support */}
        {section === "support" && <AdminSupportManager adminPassword={password} />}

        {/* Section 4: Admin Settings Hub */}
        {section === "admin" && (
          <AdminSettingsHub
            orders={orders}
            adminPassword={password}
            sessionToken={sessionToken}
            onPasswordChanged={handlePasswordChanged}
          />
        )}
      </main>
    </div>
  );
}

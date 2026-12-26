"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Coins,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Power,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  TrendingUp,
  Upload,
} from "lucide-react";
import { APP_CONFIG } from "@/lib/config";
import type { AdminOrder } from "@/components/AdminOrdersSection";

type AdminSettingsTab =
  | "revenue"
  | "password"
  | "favicon"
  | "discord_alerts"
  | "smtp"
  | "email_format"
  | "atlos";

interface AdminSettingsHubProps {
  orders: AdminOrder[];
  adminPassword: string;
  sessionToken: string;
  onPasswordChanged: (newPassword: string) => void;
}

export function AdminSettingsHub({
  orders,
  adminPassword,
  sessionToken,
  onPasswordChanged,
}: AdminSettingsHubProps) {
  const [subTab, setSubTab] = useState<AdminSettingsTab>("revenue");
  const inrRate = APP_CONFIG.inrToUsdRate || 0.01;

  const headers = (json = true) => ({
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
    ...(adminPassword ? { "x-admin-password": adminPassword } : {}),
  });

  // ── 1. Revenue, Maintenance & Sessions ─────────────────────────────────
  const metrics = useMemo(() => {
    const confirmed = orders.filter((o) => o.status === "confirmed");
    const unresolved = orders.filter((o) => o.status !== "confirmed");
    const upiConfirmed = confirmed.filter(
      (o) =>
        o.paymentMethod !== "crypto" &&
        !o.orderId.startsWith("ORD-CR-") &&
        !o.utr?.startsWith("CRYPTO:")
    );
    const cryptoConfirmed = confirmed.filter(
      (o) =>
        o.paymentMethod === "crypto" ||
        o.orderId.startsWith("ORD-CR-") ||
        Boolean(o.utr?.startsWith("CRYPTO:"))
    );
    const totalInr = confirmed.reduce((s, o) => s + (Number(o.amount) || 0), 0);
    const upiInr = upiConfirmed.reduce((s, o) => s + (Number(o.amount) || 0), 0);
    const cryptoInr = cryptoConfirmed.reduce((s, o) => s + (Number(o.amount) || 0), 0);
    const opened = orders.filter((o) => o.emailOpened || o.emailStatus === "opened").length;
    const failedEmail = orders.filter((o) => o.emailStatus === "failed").length;
    return {
      totalOrders: orders.length,
      confirmedCount: confirmed.length,
      unresolvedCount: unresolved.length,
      totalInr,
      upiInr,
      cryptoInr,
      upiCount: upiConfirmed.length,
      cryptoCount: cryptoConfirmed.length,
      opened,
      failedEmail,
    };
  }, [orders]);

  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceReason, setMaintenanceReason] = useState("");
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState("");

  const [sessions, setSessions] = useState<
    Array<{ id: string; ip: string; userAgent: string; lastActiveAt: string }>
  >([]);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  // ── 2. Password ────────────────────────────────────────────────────────
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [revokeOthersOnPwd, setRevokeOthersOnPwd] = useState(true);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdStatus, setPwdStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pwdUpdatedAt, setPwdUpdatedAt] = useState<string | null>(null);

  // ── 3. Website Icon (Favicon) ──────────────────────────────────────────
  const [faviconUrl, setFaviconUrl] = useState("");
  const [faviconInput, setFaviconInput] = useState("");
  const [faviconBusy, setFaviconBusy] = useState(false);
  const [faviconMsg, setFaviconMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [faviconBust, setFaviconBust] = useState(() => Date.now());

  // ── 4. Discord Webhook, Link & Alerts ──────────────────────────────────
  const [salesWebhookUrl, setSalesWebhookUrl] = useState("");
  const [restockWebhookUrl, setRestockWebhookUrl] = useState("");
  const [discordInviteUrl, setDiscordInviteUrl] = useState("");
  const [tgToken, setTgToken] = useState("");
  const [tgChatId, setTgChatId] = useState("");
  const [tgEnabled, setTgEnabled] = useState(true);
  const [notifySale, setNotifySale] = useState(true);
  const [notifyLowStock, setNotifyLowStock] = useState(true);
  const [notifyEmailErr, setNotifyEmailErr] = useState(true);
  const [lowStockThreshold, setLowStockThreshold] = useState(3);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertMsg, setAlertMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // ── 5. Gmail SMTP ──────────────────────────────────────────────────────
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpHasPass, setSmtpHasPass] = useState(false);
  const [smtpBusy, setSmtpBusy] = useState(false);
  const [smtpMsg, setSmtpMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [testEmailBusy, setTestEmailBusy] = useState(false);

  // ── 6. Email Custom Format & Avatar ────────────────────────────────────
  const [avatarUrl, setAvatarUrl] = useState("/admin-profile.jpg");
  const [tplSenderName, setTplSenderName] = useState("Trinitymart Store");
  const [tplSubject, setTplSubject] = useState("");
  const [tplBadge, setTplBadge] = useState("");
  const [tplHeadline, setTplHeadline] = useState("");
  const [tplIntro, setTplIntro] = useState("");
  const [tplWarranty, setTplWarranty] = useState("");
  const [tplFooter, setTplFooter] = useState("");
  const [tplAccent, setTplAccent] = useState("#10b981");
  const [tplShowDiscord, setTplShowDiscord] = useState(true);
  const [tplBusy, setTplBusy] = useState(false);
  const [tplMsg, setTplMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // ── 7. Atlos Keys ──────────────────────────────────────────────────────
  const [atlosMerchantId, setAtlosMerchantId] = useState("");
  const [atlosSecretInput, setAtlosSecretInput] = useState("");
  const [atlosHasSecret, setAtlosHasSecret] = useState(false);
  const [atlosMasked, setAtlosMasked] = useState("");
  const [atlosBusy, setAtlosBusy] = useState(false);
  const [atlosMsg, setAtlosMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadAllSettings = async () => {
    const h = headers(false);
    const reqs = await Promise.allSettled([
      fetch("/api/admin/maintenance", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/auth/sessions", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/auth/password", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/favicon", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/bot/settings", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/smtp", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/email-template", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/profile", { headers: h, credentials: "include" }).then((r) => r.json()),
      fetch("/api/admin/gateway", { headers: h, credentials: "include" }).then((r) => r.json()),
    ]);

    const val = (i: number) => (reqs[i].status === "fulfilled" ? reqs[i].value : null);

    const maint = val(0);
    if (maint?.config) {
      setMaintenanceEnabled(Boolean(maint.config.enabled));
      setMaintenanceReason(maint.config.reason || "");
    }
    const sess = val(1);
    if (Array.isArray(sess?.sessions)) setSessions(sess.sessions);

    const pwdInfo = val(2);
    if (pwdInfo?.updatedAt) setPwdUpdatedAt(pwdInfo.updatedAt);

    const fav = val(3);
    if (fav?.faviconUrl !== undefined) {
      setFaviconUrl(fav.faviconUrl || "");
      setFaviconInput(fav.faviconUrl?.startsWith("data:") ? "" : fav.faviconUrl || "");
    }

    const bot = val(4);
    if (bot) {
      setTgToken(bot.telegram?.botToken || "");
      setTgChatId(bot.telegram?.chatId || "");
      setTgEnabled(bot.telegram?.enabled ?? true);
      setNotifySale(bot.telegram?.notifyOnSale ?? true);
      setNotifyLowStock(bot.telegram?.notifyOnLowStock ?? true);
      setNotifyEmailErr(bot.telegram?.notifyOnEmailError ?? true);
      setLowStockThreshold(Number(bot.telegram?.lowStockThreshold) || 3);
      setSalesWebhookUrl(bot.discord?.salesWebhookUrl || "");
      setRestockWebhookUrl(bot.discord?.restockWebhookUrl || "");
      setDiscordInviteUrl(bot.discord?.inviteUrl || "");
    }

    const smtp = val(5);
    if (smtp) {
      setSmtpUser(smtp.user || smtp.envUser || "");
      setSmtpHasPass(Boolean(smtp.hasPassword));
    }

    const tpl = val(6);
    if (tpl?.template) {
      setTplSenderName(tpl.template.senderName || "Trinitymart Store");
      setTplSubject(tpl.template.subjectTemplate || "");
      setTplBadge(tpl.template.badgeText || "");
      setTplHeadline(tpl.template.headline || "");
      setTplIntro(tpl.template.introText || "");
      setTplWarranty(tpl.template.warrantyText || "");
      setTplFooter(tpl.template.footerText || "");
      setTplAccent(tpl.template.accentColor || "#10b981");
      setTplShowDiscord(Boolean(tpl.template.showDiscordBox));
    }

    const prof = val(7);
    if (prof?.profilePic) setAvatarUrl(prof.profilePic);

    const gw = val(8);
    if (gw) {
      setAtlosMerchantId(gw.merchantId || "");
      setAtlosHasSecret(Boolean(gw.hasApiSecret));
      setAtlosMasked(gw.maskedSecret || "");
    }
  };

  useEffect(() => {
    loadAllSettings();
  }, [adminPassword, sessionToken]);

  const handleToggleMaintenance = async (next: boolean) => {
    setMaintenanceBusy(true);
    setMaintenanceMsg("");
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({
          enabled: next,
          reason: maintenanceReason.trim() || (next ? "Scheduled maintenance in progress" : "Normal operations"),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update maintenance state");
      setMaintenanceEnabled(next);
      setMaintenanceMsg(next ? "Storefront switched to Maintenance Mode." : "Storefront is now Live.");
    } catch (err: any) {
      setMaintenanceMsg(err?.message || "Maintenance update error.");
    } finally {
      setMaintenanceBusy(false);
    }
  };

  const handleRevokeSession = async (tokenId?: string) => {
    setSessionsBusy(true);
    try {
      const url = tokenId
        ? `/api/admin/auth/sessions?token=${encodeURIComponent(tokenId)}`
        : "/api/admin/auth/sessions?revokeOthers=true";
      await fetch(url, { method: "DELETE", headers: headers(false), credentials: "include" });
      const res = await fetch("/api/admin/auth/sessions", { headers: headers(false), credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.sessions)) setSessions(data.sessions);
    } finally {
      setSessionsBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdStatus(null);
    if (newPwd !== confirmPwd) {
      setPwdStatus({ type: "error", text: "New password and confirmation do not match." });
      return;
    }
    setPwdBusy(true);
    try {
      const res = await fetch("/api/admin/auth/password", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({
          currentPassword: curPwd,
          newPassword: newPwd,
          revokeOthers: revokeOthersOnPwd,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Password update failed");
      onPasswordChanged(newPwd);
      setPwdUpdatedAt(data.updatedAt || new Date().toISOString());
      setCurPwd("");
      setNewPwd("");
      setConfirmPwd("");
      setPwdStatus({ type: "success", text: data.message || "Admin password updated." });
    } catch (err: any) {
      setPwdStatus({ type: "error", text: err?.message || "Failed to update password." });
    } finally {
      setPwdBusy(false);
    }
  };

  const handleFaviconFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      await saveFavicon(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const saveFavicon = async (val: string) => {
    setFaviconBusy(true);
    setFaviconMsg(null);
    try {
      const res = await fetch("/api/admin/favicon", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({ faviconUrl: val }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save website icon");
      const bust = Date.now();
      setFaviconUrl(data.faviconUrl || "");
      setFaviconBust(bust);
      if (typeof document !== "undefined") {
        document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]').forEach((l) => {
          l.href = `/api/favicon?v=${bust}`;
        });
      }
      setFaviconMsg({ type: "success", text: data.message || "Website icon updated!" });
    } catch (err: any) {
      setFaviconMsg({ type: "error", text: err?.message || "Favicon update failed." });
    } finally {
      setFaviconBusy(false);
    }
  };

  const handleSaveAlertsAndDiscord = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertBusy(true);
    setAlertMsg(null);
    try {
      const res = await fetch("/api/admin/bot/settings", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({
          salesWebhookUrl,
          restockWebhookUrl,
          inviteUrl: discordInviteUrl,
          botToken: tgToken,
          chatId: tgChatId,
          enabled: tgEnabled,
          notifyOnSale: notifySale,
          notifyOnLowStock: notifyLowStock,
          notifyOnEmailError: notifyEmailErr,
          lowStockThreshold,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      setAlertMsg({ type: "success", text: data.message || "Discord & alert settings saved!" });
    } catch (err: any) {
      setAlertMsg({ type: "error", text: err?.message || "Failed to save Discord settings." });
    } finally {
      setAlertBusy(false);
    }
  };

  const handleTriggerAlertTest = async (test: "discord" | "discord_restock" | "telegram" | "low_stock") => {
    setAlertBusy(true);
    setAlertMsg(null);
    try {
      const res = await fetch("/api/admin/bot/settings", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({ test }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Test failed");
      setAlertMsg({ type: "success", text: data.message || "Test alert sent!" });
    } catch (err: any) {
      setAlertMsg({ type: "error", text: err?.message || "Test failed." });
    } finally {
      setAlertBusy(false);
    }
  };

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpBusy(true);
    setSmtpMsg(null);
    try {
      const res = await fetch("/api/admin/smtp", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({ user: smtpUser, pass: smtpPass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "SMTP verification failed");
      setSmtpHasPass(true);
      setSmtpPass("");
      setSmtpMsg({ type: "success", text: data.message || "Gmail SMTP connected!" });
    } catch (err: any) {
      setSmtpMsg({ type: "error", text: err?.message || "SMTP update failed." });
    } finally {
      setSmtpBusy(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestEmailBusy(true);
    setSmtpMsg(null);
    try {
      const res = await fetch("/api/admin/test-email", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({ to: smtpUser }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Test email failed");
      setSmtpMsg({ type: "success", text: data.message || `Test email sent to ${smtpUser}!` });
    } catch (err: any) {
      setSmtpMsg({ type: "error", text: err?.message || "Failed to send test email." });
    } finally {
      setTestEmailBusy(false);
    }
  };

  const handleSaveEmailFormat = async (e: React.FormEvent) => {
    e.preventDefault();
    setTplBusy(true);
    setTplMsg(null);
    try {
      const [r1, r2] = await Promise.all([
        fetch("/api/admin/email-template", {
          method: "POST",
          headers: headers(),
          credentials: "include",
          body: JSON.stringify({
            senderName: tplSenderName,
            subjectTemplate: tplSubject,
            badgeText: tplBadge,
            headline: tplHeadline,
            introText: tplIntro,
            warrantyText: tplWarranty,
            footerText: tplFooter,
            accentColor: tplAccent,
            showDiscordBox: tplShowDiscord,
          }),
        }),
        fetch("/api/admin/profile", {
          method: "POST",
          headers: headers(),
          credentials: "include",
          body: JSON.stringify({ profilePic: avatarUrl }),
        }),
      ]);
      const d1 = await r1.json().catch(() => ({}));
      if (!r1.ok || !r2.ok) throw new Error(d1.error || "Failed to save email format");
      setTplMsg({ type: "success", text: "Custom email format & avatar saved!" });
    } catch (err: any) {
      setTplMsg({ type: "error", text: err?.message || "Failed to save custom email format." });
    } finally {
      setTplBusy(false);
    }
  };

  const handleResetEmailFormat = async () => {
    setTplBusy(true);
    setTplMsg(null);
    try {
      const res = await fetch("/api/admin/email-template", {
        method: "DELETE",
        headers: headers(false),
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (data.template) {
        setTplSenderName(data.template.senderName);
        setTplSubject(data.template.subjectTemplate);
        setTplBadge(data.template.badgeText);
        setTplHeadline(data.template.headline);
        setTplIntro(data.template.introText);
        setTplWarranty(data.template.warrantyText);
        setTplFooter(data.template.footerText);
        setTplAccent(data.template.accentColor);
        setTplShowDiscord(data.template.showDiscordBox);
      }
      setTplMsg({ type: "success", text: "Email template reset to default." });
    } finally {
      setTplBusy(false);
    }
  };

  const handleSaveAtlos = async (e: React.FormEvent) => {
    e.preventDefault();
    setAtlosBusy(true);
    setAtlosMsg(null);
    try {
      const res = await fetch("/api/admin/gateway", {
        method: "POST",
        headers: headers(),
        credentials: "include",
        body: JSON.stringify({
          merchantId: atlosMerchantId.trim(),
          apiSecret: atlosSecretInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save Atlos credentials");
      setAtlosSecretInput("");
      setAtlosHasSecret(Boolean(data.hasApiSecret));
      setAtlosMsg({ type: "success", text: data.message || "Atlos keys saved!" });
      loadAllSettings();
    } catch (err: any) {
      setAtlosMsg({ type: "error", text: err?.message || "Failed to save Atlos keys." });
    } finally {
      setAtlosBusy(false);
    }
  };

  const tabs: Array<{ id: AdminSettingsTab; label: string; icon: React.ComponentType<any> }> = [
    { id: "revenue", label: "Revenue & Status", icon: TrendingUp },
    { id: "password", label: "Password", icon: KeyRound },
    { id: "favicon", label: "Website Icon", icon: Globe },
    { id: "discord_alerts", label: "Discord, Link & Alerts", icon: Bell },
    { id: "smtp", label: "Gmail SMTP", icon: Mail },
    { id: "email_format", label: "Email Format", icon: Send },
    { id: "atlos", label: "Atlos Keys", icon: Coins },
  ];

  const renderStatus = (st: { type: "success" | "error"; text: string } | null) =>
    st ? (
      <div
        className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
          st.type === "success"
            ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
            : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
        }`}
      >
        {st.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
        <span>{st.text}</span>
      </div>
    ) : null;

  return (
    <div className="space-y-6">
      {/* Sub-navigation inside Admin section */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-600 text-white"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. REVENUE, MAINTENANCE & SESSIONS */}
      {subTab === "revenue" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-1">
              <span className="text-[11px] font-semibold uppercase text-zinc-500 dark:text-zinc-400">
                Total Revenue
              </span>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                ₹{metrics.totalInr}
              </div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono block">
                ~${(metrics.totalInr * inrRate).toFixed(2)} USD ({metrics.confirmedCount} paid)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-1">
              <span className="text-[11px] font-semibold uppercase text-zinc-500 dark:text-zinc-400">
                UPI Revenue
              </span>
              <div className="text-2xl font-bold text-zinc-950 dark:text-white font-mono">
                ₹{metrics.upiInr}
              </div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                {metrics.upiCount} confirmed UPI orders
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-1">
              <span className="text-[11px] font-semibold uppercase text-zinc-500 dark:text-zinc-400">
                Crypto Revenue
              </span>
              <div className="text-2xl font-bold text-zinc-950 dark:text-white font-mono">
                ₹{metrics.cryptoInr}
              </div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono block">
                ~${(metrics.cryptoInr * inrRate).toFixed(2)} USD ({metrics.cryptoCount} crypto orders)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-1">
              <span className="text-[11px] font-semibold uppercase text-zinc-500 dark:text-zinc-400">
                Orders &amp; Email Health
              </span>
              <div className="text-2xl font-bold text-zinc-950 dark:text-white font-mono">
                {metrics.totalOrders}
              </div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                {metrics.unresolvedCount} unresolved • {metrics.opened} opened • {metrics.failedEmail} failed email
              </span>
            </div>
          </div>

          {/* Storefront Maintenance Control */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                  <Power className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Storefront Status: {maintenanceEnabled ? "MAINTENANCE (OFFLINE)" : "LIVE (ONLINE)"}</span>
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Pause public checkout and storefront pages when updating inventory or keys.
                </p>
              </div>
              <button
                type="button"
                disabled={maintenanceBusy}
                onClick={() => handleToggleMaintenance(!maintenanceEnabled)}
                className={`h-9 px-4 rounded-lg text-xs font-semibold text-white cursor-pointer ${
                  maintenanceEnabled ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {maintenanceEnabled ? "Bring Store Online" : "Turn Store Offline"}
              </button>
            </div>
            <input
              type="text"
              value={maintenanceReason}
              onChange={(e) => setMaintenanceReason(e.target.value)}
              placeholder="Optional maintenance message shown to visitors..."
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs"
            />
            {maintenanceMsg && <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{maintenanceMsg}</p>}
          </div>

          {/* Active Sessions */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Active Admin Sessions ({sessions.length})</span>
              </h3>
              {sessions.length > 1 && (
                <button
                  type="button"
                  disabled={sessionsBusy}
                  onClick={() => handleRevokeSession()}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                >
                  Revoke Other Sessions
                </button>
              )}
            </div>
            <div className="space-y-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-2.5 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/15 flex items-center justify-between gap-2 text-xs font-mono"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">{s.ip}</span>
                    <span className="text-zinc-500 ml-2 truncate inline-block max-w-[260px] align-bottom">
                      {s.userAgent}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={sessionsBusy}
                    onClick={() => handleRevokeSession(s.id)}
                    className="text-rose-600 dark:text-rose-400 hover:underline shrink-0 cursor-pointer"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. CHANGE ADMIN PASSWORD */}
      {subTab === "password" && (
        <form
          onSubmit={handleChangePassword}
          className="max-w-xl p-5 sm:p-6 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Change Admin Password</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Stored securely as a salted scrypt hash in MongoDB.{pwdUpdatedAt ? ` Last changed: ${new Date(pwdUpdatedAt).toLocaleString()}` : ""}
            </p>
          </div>

          {renderStatus(pwdStatus)}

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-semibold block mb-1">Current Password</label>
              <input
                type="password"
                required
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">New Password (min 6 characters)</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={revokeOthersOnPwd}
                onChange={(e) => setRevokeOthersOnPwd(e.target.checked)}
                className="accent-emerald-600"
              />
              <span>Log out all other active admin sessions</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={pwdBusy}
            className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {pwdBusy ? "Updating..." : "Save New Admin Password"}
          </button>
        </form>
      )}

      {/* 3. WEBSITE ICON (FAVICON) */}
      {subTab === "favicon" && (
        <div className="max-w-xl p-5 sm:p-6 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">Website Icon (Favicon)</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Upload a PNG/ICO/SVG icon or enter an image URL.
              </p>
            </div>
            <img
              src={faviconUrl || `/api/favicon?v=${faviconBust}`}
              alt="Website Icon Preview"
              className="w-11 h-11 rounded-lg border border-zinc-200 dark:border-emerald-500/25 object-contain bg-zinc-50 dark:bg-[#08100c] p-1"
            />
          </div>

          {renderStatus(faviconMsg)}

          <div className="flex flex-wrap gap-2">
            <label className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Image</span>
              <input type="file" accept="image/*" onChange={handleFaviconFile} className="hidden" />
            </label>
            <button
              type="button"
              disabled={faviconBusy}
              onClick={() => saveFavicon("")}
              className="h-9 px-3.5 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={faviconInput}
              onChange={(e) => setFaviconInput(e.target.value)}
              placeholder="https://example.com/icon.png"
              className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 text-xs font-mono"
            />
            <button
              type="button"
              disabled={faviconBusy || !faviconInput.trim()}
              onClick={() => saveFavicon(faviconInput.trim())}
              className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Save URL
            </button>
          </div>
        </div>
      )}

      {/* 4. DISCORD WEBHOOK, INVITE LINK & ALERTS */}
      {subTab === "discord_alerts" && (
        <form
          onSubmit={handleSaveAlertsAndDiscord}
          className="p-5 sm:p-6 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-5"
        >
          <div>
            <h3 className="text-base font-bold text-zinc-950 dark:text-white">
              Discord Webhooks, Community Link &amp; Alerts
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Manage public Discord link (/discord), sales/restock webhooks, and Telegram admin alerts.
            </p>
          </div>

          {renderStatus(alertMsg)}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="md:col-span-2">
              <label className="font-semibold block mb-1">Discord Community / Support Invite Link</label>
              <input
                type="url"
                value={discordInviteUrl}
                onChange={(e) => setDiscordInviteUrl(e.target.value)}
                placeholder="https://discord.com/invite/..."
                className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Discord Sales Webhook URL</label>
              <input
                type="url"
                value={salesWebhookUrl}
                onChange={(e) => setSalesWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Discord Restock &amp; Alerts Webhook URL</label>
              <input
                type="url"
                value={restockWebhookUrl}
                onChange={(e) => setRestockWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Telegram Bot Token (optional alerts)</label>
              <input
                type="text"
                value={tgToken}
                onChange={(e) => setTgToken(e.target.value)}
                placeholder="123456:ABC-DEF..."
                className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Telegram Chat ID</label>
              <input
                type="text"
                value={tgChatId}
                onChange={(e) => setTgChatId(e.target.value)}
                placeholder="e.g. -100..."
                className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={tgEnabled} onChange={(e) => setTgEnabled(e.target.checked)} className="accent-emerald-600" />
              <span>Enable Bot Alerts</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={notifySale} onChange={(e) => setNotifySale(e.target.checked)} className="accent-emerald-600" />
              <span>Sale Alerts</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={notifyLowStock} onChange={(e) => setNotifyLowStock(e.target.checked)} className="accent-emerald-600" />
              <span>Low-Stock Alerts</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={notifyEmailErr} onChange={(e) => setNotifyEmailErr(e.target.checked)} className="accent-emerald-600" />
              <span>Email Error Alerts</span>
            </label>
            <div className="flex items-center gap-2">
              <span>Threshold:</span>
              <input
                type="number"
                min={1}
                max={50}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Number(e.target.value) || 3)}
                className="w-16 h-7 px-2 rounded bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="submit"
              disabled={alertBusy}
              className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              {alertBusy ? "Saving..." : "Save Discord & Alert Settings"}
            </button>
            <button
              type="button"
              disabled={alertBusy}
              onClick={() => handleTriggerAlertTest("discord")}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium cursor-pointer"
            >
              Test Discord Sale
            </button>
            <button
              type="button"
              disabled={alertBusy}
              onClick={() => handleTriggerAlertTest("low_stock")}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium cursor-pointer"
            >
              Test Low-Stock Alert
            </button>
            <button
              type="button"
              disabled={alertBusy}
              onClick={() => handleTriggerAlertTest("telegram")}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium cursor-pointer"
            >
              Test Telegram
            </button>
          </div>
        </form>
      )}

      {/* 5. GMAIL SMTP & PASSWORD */}
      {subTab === "smtp" && (
        <form
          onSubmit={handleSaveSmtp}
          className="max-w-xl p-5 sm:p-6 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-zinc-950 dark:text-white">Gmail SMTP &amp; App Password</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {smtpHasPass ? "SMTP App Password is stored and active." : "Enter your Gmail and 16-letter Google App Password."}
            </p>
          </div>

          {renderStatus(smtpMsg)}

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-semibold block mb-1">Gmail Address</label>
              <input
                type="email"
                required
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="yourstore@gmail.com"
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">16-Character Google App Password</label>
              <input
                type="password"
                required
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder="abcd efgh ijkl mnop"
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={smtpBusy}
              className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              {smtpBusy ? "Verifying..." : "Verify & Save SMTP"}
            </button>
            <button
              type="button"
              disabled={testEmailBusy || !smtpUser}
              onClick={handleSendTestEmail}
              className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-xs font-medium cursor-pointer"
            >
              {testEmailBusy ? "Sending..." : "Send Test Email"}
            </button>
          </div>
        </form>
      )}

      {/* 6. EMAIL CUSTOM FORMAT */}
      {subTab === "email_format" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveEmailFormat}
            className="lg:col-span-7 p-5 sm:p-6 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-4 text-xs"
          >
            <div>
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">Custom Email Format</h3>
              <p className="text-zinc-500 dark:text-zinc-400">
                Supports variables <code className="font-mono">{`{orderId}`}</code>, <code className="font-mono">{`{productName}`}</code>, <code className="font-mono">{`{amount}`}</code>, <code className="font-mono">{`{quantity}`}</code>.
              </p>
            </div>

            {renderStatus(tplMsg)}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Sender Display Name</label>
                <input
                  type="text"
                  value={tplSenderName}
                  onChange={(e) => setTplSenderName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Accent Color Hex</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={tplAccent}
                    onChange={(e) => setTplAccent(e.target.value)}
                    className="h-9 w-11 rounded border border-zinc-200 dark:border-emerald-500/20 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={tplAccent}
                    onChange={(e) => setTplAccent(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Subject Template</label>
                <input
                  type="text"
                  value={tplSubject}
                  onChange={(e) => setTplSubject(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Header Badge Text</label>
                <input
                  type="text"
                  value={tplBadge}
                  onChange={(e) => setTplBadge(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Headline</label>
                <input
                  type="text"
                  value={tplHeadline}
                  onChange={(e) => setTplHeadline(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Intro Note</label>
                <textarea
                  rows={2}
                  value={tplIntro}
                  onChange={(e) => setTplIntro(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Warranty Banner Text</label>
                <input
                  type="text"
                  value={tplWarranty}
                  onChange={(e) => setTplWarranty(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Footer Text</label>
                <input
                  type="text"
                  value={tplFooter}
                  onChange={(e) => setTplFooter(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Email Header Avatar URL</label>
                <input
                  type="text"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="/admin-profile.jpg or https://..."
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={tplShowDiscord}
                onChange={(e) => setTplShowDiscord(e.target.checked)}
                className="accent-emerald-600"
              />
              <span>Include Discord support button inside delivery email</span>
            </label>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={tplBusy}
                className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                {tplBusy ? "Saving..." : "Save Custom Format"}
              </button>
              <button
                type="button"
                disabled={tplBusy}
                onClick={handleResetEmailFormat}
                className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-emerald-500/20 font-medium cursor-pointer"
              >
                Reset Default
              </button>
            </div>
          </form>

          {/* Live Email Format Preview */}
          <div className="lg:col-span-5 rounded-xl bg-[#060b09] border border-emerald-500/25 p-4 text-xs text-slate-200 space-y-4">
            <div className="text-[11px] font-mono text-emerald-400">
              Subject: {(tplSubject || "").replace("{productName}", "Discord Nitro").replace("{orderId}", "ORD-1029")}
            </div>
            <div className="rounded-xl bg-[#0c1410] border border-emerald-500/20 overflow-hidden">
              <div className="p-5 text-center border-b border-emerald-500/20" style={{ background: "linear-gradient(135deg,#064e3b 0%,#0c1410 75%)" }}>
                <span
                  className="inline-block px-3 py-0.5 rounded-full text-[10px] font-bold mb-2 border"
                  style={{ borderColor: tplAccent, color: "#6ee7b7" }}
                >
                  {tplBadge || "TRINITYMART DISPATCH"}
                </span>
                <h4 className="text-base font-bold text-white">{tplHeadline || "Thank You for Your Order!"}</h4>
                <p className="text-[11px] text-slate-300 mt-1">
                  {(tplIntro || "").replace("{amount}", "10")}
                </p>
              </div>
              <div className="p-4 space-y-3">
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200">
                  {tplWarranty}
                </div>
                <div className="p-3 rounded-lg bg-[#08100c] border border-emerald-500/20 font-mono text-[11px] text-emerald-300">
                  Account: buyer_key_01@domain.com
                </div>
                {tplShowDiscord && (
                  <div className="text-center pt-1">
                    <span
                      className="inline-block px-4 py-1.5 rounded-lg text-[11px] font-bold text-white"
                      style={{ backgroundColor: tplAccent }}
                    >
                      Join Official Discord Server
                    </span>
                  </div>
                )}
              </div>
              <div className="px-4 py-2.5 bg-[#060b09] border-t border-emerald-500/15 text-center text-[10px] text-slate-400">
                {tplFooter}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. ATLOS CRYPTO KEYS */}
      {subTab === "atlos" && (
        <form
          onSubmit={handleSaveAtlos}
          className="max-w-xl p-5 sm:p-6 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-zinc-950 dark:text-white">Atlos Crypto API Keys</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {atlosHasSecret ? `API Secret configured (${atlosMasked})` : "Configure Atlos Merchant ID & API Secret."}
            </p>
          </div>

          {renderStatus(atlosMsg)}

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-semibold block mb-1">Atlos Merchant ID</label>
              <input
                type="text"
                value={atlosMerchantId}
                onChange={(e) => setAtlosMerchantId(e.target.value)}
                placeholder="ADK7QABYR0"
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Atlos API Secret</label>
              <input
                type="password"
                value={atlosSecretInput}
                onChange={(e) => setAtlosSecretInput(e.target.value)}
                placeholder={atlosHasSecret ? "Leave blank to keep existing secret" : "Enter Atlos ApiSecret..."}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#08100c] border border-zinc-200 dark:border-emerald-500/20 font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={atlosBusy}
            className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            {atlosBusy ? "Saving..." : "Save Atlos Keys"}
          </button>
        </form>
      )}
    </div>
  );
}

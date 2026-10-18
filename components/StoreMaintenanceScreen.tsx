"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, RefreshCw, MessageCircle, Lock, ExternalLink } from "lucide-react";
import { APP_CONFIG } from "@/lib/config";

interface StoreMaintenanceScreenProps {
  reason?: string;
  onRefresh?: () => void;
  isChecking?: boolean;
}

export function StoreMaintenanceScreen({
  reason = "Our automated systems are currently undergoing security maintenance and infrastructure hardening. Ordering is temporarily paused.",
  onRefresh,
  isChecking = false,
}: StoreMaintenanceScreenProps) {
  const discordUrl =
    process.env.NEXT_PUBLIC_DISCORD_LINK ||
    APP_CONFIG.discordLink ||
    "https://discord.gg/trinitymart";

  return (
    <div className="min-h-screen bg-[#070913] text-[#dfe2ee] flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden font-sans">
      {/* Background Cyber Ambient Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-red-600/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-amber-500/10 rounded-full blur-[160px] pointer-events-none" />

      <div className="w-full max-w-xl relative z-10 text-center space-y-6">
        {/* Pulsing Security Emblem */}
        <div className="relative inline-block mx-auto">
          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-b from-[#1c1825] to-[#120f1b] border border-amber-500/30 flex items-center justify-center shadow-2xl shadow-amber-500/10 mx-auto">
            <ShieldAlert className="w-12 h-12 sm:w-14 sm:h-14 text-amber-400 animate-pulse" />
          </div>
          <span className="absolute -bottom-2 -right-2 px-2.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-400 font-mono text-[10px] font-bold tracking-wider uppercase">
            Store Offline
          </span>
        </div>

        {/* Status Pill */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#181c24] border border-[#262a33] text-xs font-mono">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span className="text-amber-300 font-bold tracking-wide uppercase">
            Emergency Maintenance Active
          </span>
        </div>

        {/* Headings */}
        <div className="space-y-3">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            Storefront Temporarily Paused
          </h1>
          <p className="text-sm sm:text-base text-[#908fa0] leading-relaxed max-w-lg mx-auto font-mono">
            {reason}
          </p>
        </div>

        {/* Info Card */}
        <div className="p-5 sm:p-6 rounded-2xl bg-[#10141d]/90 backdrop-blur-xl border border-[#262a33] text-left space-y-3 shadow-xl">
          <div className="flex items-center justify-between border-b border-[#262a33] pb-3 text-xs font-mono">
            <span className="text-[#908fa0] font-bold uppercase">System Status</span>
            <span className="text-amber-400 font-semibold flex items-center gap-1.5">
              <span>🔒 Checkout Disabled</span>
            </span>
          </div>

          <p className="text-xs text-[#c7c4d7] leading-relaxed">
            All previously fulfilled orders, delivery emails, and replacement warranties remain 100% active and safe. The store will automatically reopen as soon as our administrator completes this procedure.
          </p>

          <div className="pt-2 flex items-center justify-between text-[11px] font-mono text-[#908fa0]">
            <span>Auto-checks every 8s for live reopening</span>
            {isChecking && (
              <span className="inline-flex items-center gap-1 text-[#8083ff]">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Checking...</span>
              </span>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isChecking}
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#181c24] hover:bg-[#262a33] border border-[#262a33] hover:border-[#8083ff]/40 text-[#dfe2ee] font-mono font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              <span>Check If Store Is Back Online</span>
            </button>
          )}

          <a
            href={discordUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto px-5 py-3 rounded-xl bg-gradient-to-r from-[#6366f1] to-[#4f46e5] hover:from-[#5457e5] hover:to-[#4338ca] text-white font-mono font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#6366f1]/25"
          >
            <MessageCircle className="w-4 h-4" />
            <span>24/7 Discord Support</span>
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>
        </div>

        {/* Footer Admin Link */}
        <div className="pt-6 border-t border-[#262a33]/60">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#908fa0] hover:text-[#8083ff] transition-colors"
          >
            <Lock className="w-3 h-3" />
            <span>Store Administrator Login &rarr;</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

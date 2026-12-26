"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck, RefreshCw, MessageCircle, Lock, ExternalLink } from "lucide-react";
import { APP_CONFIG } from "@/lib/config";

interface StoreMaintenanceScreenProps {
  reason?: string;
  onRefresh?: () => void;
  isChecking?: boolean;
}

export function StoreMaintenanceScreen({
  reason = "We are performing a quick scheduled upgrade to keep your orders and account deliveries fast and safe.",
  onRefresh,
  isChecking = false,
}: StoreMaintenanceScreenProps) {
  const discordUrl =
    process.env.NEXT_PUBLIC_DISCORD_LINK ||
    APP_CONFIG.discordLink ||
    "https://discord.gg/trinitymart";

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50/70 via-[#f8fafc] to-emerald-50/40 dark:from-[#090910] dark:via-[#0d0f1a] dark:to-[#090910] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 font-sans transition-colors duration-300">
      <div className="w-full max-w-xl text-center space-y-6">
        <div className="w-20 h-20 rounded-3xl bg-white dark:bg-[#0c1410] border border-emerald-200 dark:border-white/10 flex items-center justify-center shadow-lg shadow-blue-900/5 mx-auto">
          <ShieldCheck className="w-10 h-10 text-emerald-600 dark:text-emerald-400" />
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-300">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <span>Scheduled Maintenance</span>
        </div>

        <div className="space-y-2.5">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            We&apos;ll Be Right Back
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg mx-auto">
            {reason}
          </p>
        </div>

        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-left space-y-3 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3 text-xs font-semibold">
            <span className="text-slate-500 dark:text-slate-400 uppercase">Buyer Protection</span>
            <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              All Existing Orders Safe
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            All completed orders, delivery emails, and replacement warranties remain 100% active. The storefront will automatically resume as soon as maintenance finishes.
          </p>

          <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Auto-checks every 10s</span>
            {isChecking && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Checking...</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isChecking}
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-white dark:bg-[#0c1410] hover:bg-slate-50 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              <span>Check Status Now</span>
            </button>
          )}

          <a
            href={discordUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-600/20"
          >
            <MessageCircle className="w-4 h-4" />
            <span>24/7 Discord Support</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        </div>

        <div className="pt-4">
          <Link
            href="/orders/lookup"
            className="text-xs font-semibold text-emerald-600 hover:underline"
          >
            Need to view an existing order? Track Order &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}

"use client";

import React from "react";
import Link from "next/link";
import { Lock, Zap, ShieldCheck, LifeBuoy, SearchCheck, Package } from "lucide-react";
import { APP_CONFIG } from "@/lib/config";

export function Footer() {
  const discordUrl = APP_CONFIG.discordLink || "/discord";

  return (
    <footer className="w-full bg-white dark:bg-[#0d0f1a] border-t border-slate-200 dark:border-white/10 py-10 mt-auto transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 pb-7 border-b border-slate-200 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-3 py-1.5 rounded-full text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>256-Bit SSL Encrypted</span>
            </div>
            <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 px-3 py-1.5 rounded-full text-xs font-semibold">
              <Zap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Instant Auto-Delivery</span>
            </div>
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-1.5 rounded-full text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>100% Replacement Warranty</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
            <Link
              href="/products"
              className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-pink-400 transition-colors"
            >
              <Package className="w-3.5 h-3.5 text-blue-600 dark:text-pink-400" />
              <span>All Products</span>
            </Link>
            <Link
              href="/orders/lookup"
              className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-pink-400 transition-colors"
            >
              <SearchCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Track Order</span>
            </Link>
            <Link
              href="/support"
              className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-pink-400 transition-colors"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
              <span>Help &amp; Support</span>
            </Link>
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-white transition-colors"
            >
              Discord Community
            </a>
          </div>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Safe Payments:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {["UPI", "GPay", "PhonePe", "USDT", "BTC", "ETH", "SOL"].map((channel) => (
                <span
                  key={channel}
                  className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                >
                  {channel}
                </span>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300">
            © {new Date().getFullYear()} Trinitymart. Verified digital marketplace powered by MongoDB.
          </p>
        </div>
      </div>
    </footer>
  );
}

"use client";

import React from "react";
import Link from "next/link";
import { APP_CONFIG } from "@/lib/config";

export function Footer() {
  const discordUrl = APP_CONFIG.discordLink || "/discord";

  return (
    <footer className="w-full bg-white dark:bg-[#060b09] border-t border-emerald-950/10 dark:border-emerald-500/15 py-8 mt-auto transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-sm font-bold text-zinc-950 dark:text-white">
              Trinity<span className="text-emerald-600 dark:text-emerald-400">mart</span>
            </span>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Verified digital keys and passes with automated delivery.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            <Link href="/products" className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors">
              Products
            </Link>
            <Link href="/orders/lookup" className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors">
              Track Order
            </Link>
            <Link href="/support" className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors">
              Support
            </Link>
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              Discord
            </a>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-5 border-t border-emerald-950/10 dark:border-emerald-500/15 text-xs text-zinc-500 dark:text-zinc-400">
          <p>Accepted payments: UPI · GPay · PhonePe · USDT · BTC · ETH · SOL</p>
          <p>© {new Date().getFullYear()} Trinitymart. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}

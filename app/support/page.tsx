"use client";

import React from "react";
import { SupportSection } from "@/components/SupportSection";
import { ShieldCheck } from "lucide-react";

export default function SupportPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 py-10 transition-colors duration-300">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>100% BUYER PROTECTION &amp; SUPPORT DESK</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-white">
            Help &amp; Customer Support
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Submit a support ticket, track existing inquiries in real time, or get replacement assistance backed by our buyer guarantee.
          </p>
        </div>

        <SupportSection />
      </div>
    </div>
  );
}

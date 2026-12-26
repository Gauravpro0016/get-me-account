"use client";

import React from "react";
import { SupportSection } from "@/components/SupportSection";

export default function SupportPage() {
  return (
    <div className="min-h-screen bg-[#f8fbf9] dark:bg-[#060b09] text-zinc-900 dark:text-zinc-100 py-10 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Support
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Submit a support ticket, track existing inquiries, or request replacement assistance.
          </p>
        </div>

        <SupportSection />
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";
import { APP_CONFIG } from "@/lib/config";

export function FloatingCartButton() {
  const pathname = usePathname();
  const { totalItems, subtotal, openCheckoutWithCart, setIsCartOpen, isCartOpen, isCheckoutOpen } = useCart();
  const { currency } = useCurrency();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || pathname?.startsWith("/admin") || isCartOpen || isCheckoutOpen) return null;
  if (totalItems === 0) return null;

  const usdValue = (subtotal * (APP_CONFIG.inrToUsdRate || 0.0118)).toFixed(2);
  const formattedPrimary = currency === "USD" ? `$${usdValue}` : `₹${subtotal}`;

  return (
    <div className="fixed bottom-5 right-5 z-40 animate-in fade-in slide-in-from-bottom-5">
      <div
        onClick={() => setIsCartOpen(true)}
        className="flex items-center gap-3 bg-white/95 dark:bg-[#141726]/95 backdrop-blur-xl p-2 pl-4 rounded-full border border-slate-200 dark:border-white/15 shadow-xl shadow-slate-900/10 dark:shadow-black/50 hover:border-blue-300 dark:hover:border-pink-400/50 transition-all cursor-pointer group"
        title="Click to view cart"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <div className="flex flex-col text-left">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              Your Cart
            </span>
            <span className="text-xs text-slate-900 dark:text-white font-bold">
              {totalItems} {totalItems === 1 ? "item" : "items"} · {formattedPrimary}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsCartOpen(true);
          }}
          className="h-9 px-3 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <ShoppingBag className="w-3.5 h-3.5 text-blue-600 dark:text-pink-400" />
          <span>View</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openCheckoutWithCart();
          }}
          className="h-9 px-4 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <span>Checkout</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

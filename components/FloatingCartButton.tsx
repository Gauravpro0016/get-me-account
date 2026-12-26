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

  const usdValue = (subtotal * (APP_CONFIG.inrToUsdRate || 0.01)).toFixed(2);
  const formattedPrimary = currency === "USD" ? `$${usdValue}` : `₹${subtotal}`;

  return (
    <div className="fixed bottom-5 right-5 z-40">
      <div
        onClick={() => setIsCartOpen(true)}
        className="flex items-center gap-3 bg-white dark:bg-[#0c1410] p-2 pl-4 rounded-xl border border-zinc-200 dark:border-emerald-500/25 shadow-lg hover:border-emerald-400 dark:hover:border-emerald-500/50 transition-colors cursor-pointer"
        title="Click to view cart"
      >
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500" />
          <div className="flex flex-col text-left">
            <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
              Cart
            </span>
            <span className="text-xs text-zinc-900 dark:text-white font-semibold">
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
          className="h-8 px-2.5 rounded-lg bg-zinc-100 dark:bg-[#08100c] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-zinc-700 dark:text-zinc-200 text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer"
        >
          <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>View</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openCheckoutWithCart();
          }}
          className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
        >
          <span>Checkout</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

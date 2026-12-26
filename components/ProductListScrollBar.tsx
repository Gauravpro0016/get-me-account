"use client";

import React, { useRef } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Product } from "@/lib/products";
import { ProductCard } from "./ProductCard";
import { ScrollReveal } from "./ScrollReveal";

interface ProductListScrollBarProps {
  products: Product[];
  title?: string;
  subtitle?: string;
}

export function ProductListScrollBar({
  products,
  title = "Trending Digital Keys & Hot Picks",
  subtitle = "Verified digital licenses with instant automated delivery and replacement warranty",
}: ProductListScrollBarProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: "left" | "right") => {
    if (scrollContainerRef.current) {
      const offset = direction === "left" ? -340 : 340;
      scrollContainerRef.current.scrollBy({
        left: offset,
        behavior: "smooth",
      });
    }
  };

  return (
    <section className="relative py-6">
      <ScrollReveal>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-6 gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-blue-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold mb-2">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Recommended Showcase</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-xl">
              {subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => scroll("left")}
              aria-label="Scroll Left"
              className="p-2.5 rounded-full bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 hover:text-emerald-600 transition-all cursor-pointer shadow-xs active:scale-95"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => scroll("right")}
              aria-label="Scroll Right"
              className="p-2.5 rounded-full bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 hover:text-emerald-600 transition-all cursor-pointer shadow-xs active:scale-95"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </ScrollReveal>

      <div
        ref={scrollContainerRef}
        className="flex gap-5 overflow-x-auto pb-4 pt-2 snap-x snap-mandatory scroll-smooth no-scrollbar"
      >
        {products.map((product, idx) => (
          <ScrollReveal
            key={product.id}
            delay={Math.min(idx * 70, 350)}
            direction="zoom"
            className="w-[290px] sm:w-[325px] shrink-0 snap-start"
          >
            <ProductCard product={product} featured={product.badge === "Best Seller"} />
          </ScrollReveal>
        ))}
      </div>
    </section>
  );
}

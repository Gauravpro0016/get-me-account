"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import {
  ACTIVE_PRODUCTS_CACHE_KEY,
  CATEGORIES,
  getClientInitialProducts,
  hasCachedClientProducts,
  Product,
  REMOVED_IDS_CACHE_KEY,
} from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";
import { RotatingChristmasTree } from "@/components/RotatingChristmasTree";

function formatNewYearCountdown() {
  const target = new Date("2027-01-01T00:00:00+05:30").getTime();
  const diff = target - Date.now();
  if (diff <= 0) return null;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = String(Math.floor((diff / (1000 * 60 * 60)) % 24)).padStart(2, "0");
  const mins = String(Math.floor((diff / (1000 * 60)) % 60)).padStart(2, "0");
  const secs = String(Math.floor((diff / 1000) % 60)).padStart(2, "0");
  return `${days}d ${hours}:${mins}:${secs}`;
}

export function NewYearHomeShowcase() {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [countdownText, setCountdownText] = useState<string | null>(null);

  useEffect(() => {
    setCountdownText(formatNewYearCountdown());
    const timer = setInterval(() => {
      setCountdownText(formatNewYearCountdown());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (hasCachedClientProducts()) {
      setProducts(getClientInitialProducts());
      setLoading(false);
    }

    async function loadProducts() {
      try {
        const res = await fetch("/api/products", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && Array.isArray(data.products)) {
          setProducts(data.products);
          try {
            localStorage.setItem(ACTIVE_PRODUCTS_CACHE_KEY, JSON.stringify(data.products));
            if (Array.isArray(data.removedIds)) {
              localStorage.setItem(REMOVED_IDS_CACHE_KEY, JSON.stringify(data.removedIds));
            }
          } catch {}
        }
      } catch {
        // Keep cached items if offline
      } finally {
        setLoading(false);
      }
    }

    loadProducts();
  }, []);

  const visibleProducts = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return products
      .filter((p) => {
        const catOk =
          selectedCategory === "All" ||
          p.category.toLowerCase() === selectedCategory.toLowerCase();
        const queryOk =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q);
        return catOk && queryOk;
      })
      .slice(0, 8);
  }, [products, selectedCategory, searchInput]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    router.push(q ? `/products?search=${encodeURIComponent(q)}` : "/products");
  };

  return (
    <div className="relative min-h-screen bg-[#f8fbf9] dark:bg-[#060b09] text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Subtle 1-Line New Year Update Strip */}
      <div className="relative z-10 border-b border-emerald-950/10 dark:border-emerald-500/15 bg-white/90 dark:bg-[#08100d]/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              New Year 2027
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-emerald-900">·</span>
            <span>Instant email delivery &amp; 10 Rs = $0.10 USD parity active</span>
          </div>
          {countdownText && (
            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              2027 in {countdownText}
            </span>
          )}
        </div>
      </div>

      {/* Clean Storefront Header / Hero with Bigger Rotating Christmas Tree */}
      <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-8 md:pt-12 md:pb-10 border-b border-emerald-950/10 dark:border-emerald-500/15">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.12]">
              Digital keys, gaming passes &amp; software licenses.
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
              Automated delivery by email and order lookup. Pay securely with UPI or cryptocurrency.
            </p>

            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 max-w-xl"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search products..."
                  aria-label="Search products"
                  className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/20 focus:border-emerald-500 dark:focus:border-emerald-400 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none transition-colors"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs shadow-emerald-600/20"
                >
                  <span>Browse catalog</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <Link
                  href="/orders/lookup"
                  className="h-10 px-4 rounded-lg border border-zinc-200 dark:border-emerald-500/20 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 text-zinc-700 dark:text-emerald-300 text-xs font-medium transition-colors flex items-center"
                >
                  Track order
                </Link>
              </div>
            </form>
          </div>

          <div className="lg:col-span-6 flex justify-center lg:justify-end">
            <RotatingChristmasTree />
          </div>
        </div>
      </section>

      {/* Live Storefront Catalog */}
      <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-emerald-600 text-white"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <Link
            href="/products"
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>View all products</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading && products.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-64 rounded-xl bg-white dark:bg-[#0c1410] border border-zinc-200 dark:border-emerald-500/15 p-5 space-y-3"
              >
                <div className="w-10 h-10 rounded-lg skeleton-shimmer" />
                <div className="h-4 w-2/3 rounded skeleton-shimmer" />
                <div className="h-3.5 w-full rounded skeleton-shimmer" />
                <div className="h-9 w-full rounded-lg skeleton-shimmer mt-8" />
              </div>
            ))}
          </div>
        ) : visibleProducts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {visibleProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-200 dark:border-emerald-500/15 bg-white dark:bg-[#0c1410] p-10 text-center space-y-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              No matching products in this filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSelectedCategory("All");
              }}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        )}
      </section>

      {/* Simple Guarantees Row */}
      <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pb-14">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 border-t border-emerald-950/10 dark:border-emerald-500/15 text-xs">
          <div className="space-y-1">
            <h2 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
              Instant delivery
            </h2>
            <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Credentials unlock immediately after payment confirmation and are sent to your email.
            </p>
          </div>
          <div className="space-y-1">
            <h2 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
              UPI &amp; Crypto checkout
            </h2>
            <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Pay via UPI apps or major cryptocurrencies with live gateway verification and balance sync.
            </p>
          </div>
          <div className="space-y-1">
            <h2 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
              Replacement guarantee
            </h2>
            <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Need help with an order? Track live status or open a support ticket anytime.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

"use client";

import React, { useState, useMemo, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Sparkles,
  ArrowUpDown,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import {
  getClientInitialProducts,
  hasCachedClientProducts,
  CATEGORIES,
  Product,
  ACTIVE_PRODUCTS_CACHE_KEY,
  REMOVED_IDS_CACHE_KEY,
} from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";
import { SearchBar } from "@/components/SearchBar";
import { ProductListScrollBar } from "@/components/ProductListScrollBar";
import { ProductsCatalogSkeleton } from "@/components/Skeleton";
import { ScrollReveal } from "@/components/ScrollReveal";

function ProductsContent() {
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get("category") || "All";
  const initialQuery = searchParams.get("search") || "";

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [sortBy, setSortBy] = useState<string>("featured");
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string>("");

  useEffect(() => {
    if (hasCachedClientProducts()) {
      setAllProducts(getClientInitialProducts());
      setLoading(false);
    }

    async function fetchLiveProducts() {
      try {
        const res = await fetch("/api/products", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && !data.error && Array.isArray(data.products)) {
          setCatalogError("");
          setAllProducts(data.products);
          try {
            localStorage.setItem(ACTIVE_PRODUCTS_CACHE_KEY, JSON.stringify(data.products));
            if (data.removedIds && Array.isArray(data.removedIds)) {
              localStorage.setItem(REMOVED_IDS_CACHE_KEY, JSON.stringify(data.removedIds));
            }
          } catch {}
        } else if (data?.error) {
          setCatalogError(data.error);
        }
      } catch (e) {
        console.warn("Could not fetch latest products catalog:", e);
        setCatalogError("Unable to reach the catalog server. Please try again.");
      } finally {
        setLoading(false);
      }
    }
    fetchLiveProducts();
  }, []);

  const filtered = useMemo(() => {
    return allProducts.filter((product) => {
      const matchesCat =
        selectedCategory === "All" ||
        product.category.toLowerCase() === selectedCategory.toLowerCase();

      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.shortDescription.toLowerCase().includes(q) ||
        product.tags.some((t) => t.toLowerCase().includes(q));

      const matchesStock =
        !inStockOnly ||
        (product.inStock &&
          (product.stockCount === undefined || product.stockCount > 0));

      return matchesCat && matchesQuery && matchesStock;
    });
  }, [allProducts, selectedCategory, searchQuery, inStockOnly]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortBy === "price-low") return a.price - b.price;
      if (sortBy === "price-high") return b.price - a.price;
      if (sortBy === "rating") return b.rating - a.rating;
      return b.reviewsCount - a.reviewsCount;
    });
  }, [filtered, sortBy]);

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 py-8 transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header Banner — paints immediately on initial load for optimal LCP */}
        <div className="text-center max-w-2xl mx-auto space-y-3 pt-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-xs font-semibold shadow-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>VERIFIED DIGITAL LICENSES &amp; ACCOUNTS</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-900 dark:text-white">
            All Verified Products
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
            Browse our complete catalog of streaming keys, gaming accounts, and software licenses with instant automated delivery and replacement warranty.
          </p>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 shadow-sm">
          <SearchBar
            className="flex-1 max-w-xl"
            products={allProducts}
            onSearchChange={(q, c) => {
              setSearchQuery(q);
              if (c && c !== "All") setSelectedCategory(c);
            }}
          />

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-between md:justify-end">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 accent-blue-600"
              />
              <span>In Stock Only</span>
            </label>

            <div className="flex items-center gap-1.5 text-xs">
              <ArrowUpDown className="w-3.5 h-3.5 text-blue-600 dark:text-pink-400" aria-hidden="true" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort products"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0d0f1a] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="featured">Popular &amp; Best Selling</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="rating">Highest Rated</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white dark:bg-[#131624] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Results Counter */}
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 px-1">
          <span>
            {loading && allProducts.length === 0 ? (
              "Loading verified products..."
            ) : (
              <>
                Showing <strong className="text-slate-900 dark:text-white font-bold">{sorted.length}</strong>{" "}
                {sorted.length === 1 ? "verified product" : "verified products"}
              </>
            )}
          </span>
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Instant Automated Delivery
          </span>
        </div>

        {/* Products Grid with Scroll Animation */}
        {loading && allProducts.length === 0 ? (
          <ProductsCatalogSkeleton />
        ) : sorted.length === 0 ? (
          <div className="text-center py-20 p-8 rounded-3xl bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 space-y-3 shadow-sm">
            <Sparkles className="w-10 h-10 text-slate-500 dark:text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-base font-bold text-slate-900 dark:text-white">
              {catalogError
                ? catalogError
                : allProducts.length === 0
                  ? "No active products listed in catalog yet."
                  : "No products found matching your filter."}
            </p>
            {(searchQuery || selectedCategory !== "All" || inStockOnly) && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("All");
                  setInStockOnly(false);
                }}
                className="px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Clear All Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {sorted.map((product, idx) => (
              <ScrollReveal key={product.id} delay={Math.min((idx % 4) * 70, 210)}>
                <ProductCard product={product} />
              </ScrollReveal>
            ))}
          </div>
        )}

        {/* Scroll Showcase Bar at bottom when catalog has enough items to avoid duplicating small lists */}
        {allProducts.length > 4 && (
          <div className="pt-8">
            <ProductListScrollBar
              products={allProducts.slice(0, 6)}
              title="Recommended For You"
              subtitle="Popular verified keys with instant email delivery and full warranty"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductsCatalogSkeleton />}>
      <ProductsContent />
    </Suspense>
  );
}

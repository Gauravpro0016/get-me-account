"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Star,
  Zap,
  ShieldCheck,
  LifeBuoy,
  ShoppingCart,
  ArrowRight,
  Check,
  ChevronLeft,
  Plus,
  Minus,
  AlertTriangle,
  Lock,
} from "lucide-react";
import {
  getProductById,
  getClientInitialProducts,
  hasCachedClientProducts,
  Product,
  ACTIVE_PRODUCTS_CACHE_KEY,
  REMOVED_IDS_CACHE_KEY,
} from "@/lib/products";
import { ProductIcon } from "@/components/ProductIcons";
import { ProductReviews } from "@/components/ProductReviews";
import { ProductListScrollBar } from "@/components/ProductListScrollBar";
import { ProductDetailSkeleton } from "@/components/Skeleton";
import { ScrollReveal } from "@/components/ScrollReveal";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : "";

  const [product, setProduct] = useState<Product | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const { addToCart, openCheckoutWithProduct, setIsCartOpen } = useCart();
  const { formatPrice } = useCurrency();

  useEffect(() => {
    if (hasCachedClientProducts()) {
      const cachedList = getClientInitialProducts();
      setAllProducts(cachedList);
      setProduct(getProductById(id));
      setLoading(false);
    }

    async function loadProductData() {
      try {
        const res = await fetch("/api/products", { cache: "no-store" });
        const data = await res.json();
        if (!data.error && Array.isArray(data.products)) {
          setAllProducts(data.products);
          const found = data.products.find((p: Product) => p.id === id);
          setProduct(found);
          try {
            localStorage.setItem(ACTIVE_PRODUCTS_CACHE_KEY, JSON.stringify(data.products));
            if (data.removedIds && Array.isArray(data.removedIds)) {
              localStorage.setItem(REMOVED_IDS_CACHE_KEY, JSON.stringify(data.removedIds));
            }
          } catch {}
        }
      } catch (e) {
        console.warn("Failed to load dynamic product:", e);
      } finally {
        setLoading(false);
      }
    }
    loadProductData();
  }, [id]);

  if (loading && !product) {
    return <ProductDetailSkeleton />;
  }

  if (!product) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4 space-y-4 bg-[#f8fbf9] dark:bg-[#060b09] text-slate-900 dark:text-slate-100">
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">Product Not Found</h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-sm">
          The requested digital key or account could not be located.
        </p>
        <Link
          href="/products"
          className="px-6 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md"
        >
          Browse All Products
        </Link>
      </div>
    );
  }

  const relatedProducts = allProducts.filter(
    (p) => p.id !== product.id && p.category === product.category
  );

  const isOutOfStock =
    !product.inStock ||
    (product.stockCount !== undefined && product.stockCount <= 0);

  const discountPercent = Math.round(
    ((product.originalPrice - product.price) / product.originalPrice) * 100
  );

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addToCart(product, quantity);
    setAdded(true);
    setIsCartOpen(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    openCheckoutWithProduct(product, quantity);
  };

  return (
    <div className="min-h-screen bg-[#f8fbf9] dark:bg-[#060b09] text-slate-900 dark:text-slate-100 py-10 transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Back Link */}
        <div>
          <button
            onClick={() => router.push("/products")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back to All Products</span>
          </button>
        </div>

        {/* Product Hero Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column: Scroll-Animated Visual Showcase */}
          <ScrollReveal direction="left" className="lg:col-span-5 space-y-4">
            <div
              className="relative h-[340px] sm:h-[420px] rounded-3xl p-8 flex flex-col justify-between overflow-hidden shadow-lg border border-slate-200 dark:border-white/10 bg-gradient-to-br from-blue-50 via-white to-emerald-50 dark:from-[#161b2e] dark:via-[#111422] dark:to-[#0f172a]"
              style={
                product.customBgUrl
                  ? {
                      backgroundImage: `url(${product.customBgUrl})`,
                      backgroundSize: product.bgSize || "cover",
                      backgroundPosition: "center",
                      backgroundRepeat: "no-repeat",
                    }
                  : undefined
              }
            >
              {product.customBgUrl && (
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 via-slate-900/30 to-slate-900/20 pointer-events-none" />
              )}

              <div className="flex items-center justify-between relative z-10">
                <span className="px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-white/90 dark:bg-[#08100c]/85 text-emerald-700 dark:text-emerald-300 backdrop-blur-md border border-slate-200 dark:border-white/10 shadow-xs">
                  {product.category}
                </span>
                {product.badge && (
                  <span className="px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-600 text-white shadow-sm">
                    {product.badge}
                  </span>
                )}
              </div>

              <div className="flex flex-col items-center justify-center my-auto relative z-10 py-6">
                <ProductIcon
                  type={product.iconType}
                  customLogoUrl={product.customLogoUrl}
                  logoSize={product.logoSize}
                  className="w-28 h-28 sm:w-36 sm:h-36 shadow-xl hover:scale-105 transition-transform duration-300"
                  size={56}
                />
              </div>

              <div className="flex items-center justify-between relative z-10 pt-3 border-t border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-[#08100c]/85 backdrop-blur-sm -mx-8 -mb-8 px-8 py-4">
                <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span>{product.deliveryType}</span>
                </div>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {!isOutOfStock
                    ? `${product.stockCount} Available`
                    : "Out of Stock"}
                </span>
              </div>
            </div>

            {/* Quick Guarantees Box */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 flex items-center gap-2.5 shadow-xs">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {product.warranty}
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 flex items-center gap-2.5 shadow-xs">
                <Zap className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Instant Auto-Delivery
                </span>
              </div>
            </div>
          </ScrollReveal>

          {/* Right Column: Pricing, Specs, and Purchase Controls */}
          <ScrollReveal direction="right" delay={80} className="lg:col-span-7 space-y-6">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <div className="flex items-center text-amber-400">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-4 h-4 ${
                        s <= Math.round(product.reviewsCount > 0 ? product.rating : 5)
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-200 dark:text-slate-700"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {product.reviewsCount > 0 ? product.rating : "5.0"} / 5.0
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  ({product.reviewsCount} verified {product.reviewsCount === 1 ? "review" : "reviews"})
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
                {product.name}
              </h1>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                {product.description}
              </p>
            </div>

            {/* Price section */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 space-y-2 shadow-sm">
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white">
                  {formatPrice(product.price * quantity)}
                </span>
                {product.originalPrice > product.price && (
                  <span className="text-base text-slate-400 line-through">
                    {formatPrice(product.originalPrice * quantity)}
                  </span>
                )}
                {discountPercent > 0 && (
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                    SAVE {discountPercent}%
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Instant delivery to screen and email upon payment completion.</span>
              </p>
            </div>

            {/* Quantity Selector */}
            <div className="flex items-center gap-4">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Quantity:</span>
              <div className="flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0c1410]">
                <button
                  disabled={isOutOfStock || quantity <= 1}
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-bold text-slate-900 dark:text-white">
                  {isOutOfStock ? 0 : quantity}
                </span>
                <button
                  disabled={
                    isOutOfStock ||
                    (product.stockCount !== undefined && quantity >= product.stockCount)
                  }
                  onClick={() =>
                    setQuantity((prev) =>
                      product.stockCount !== undefined
                        ? Math.min(product.stockCount, prev + 1)
                        : prev + 1
                    )
                  }
                  className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {product.stockCount !== undefined && product.stockCount > 0 && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  (Max available: {product.stockCount})
                </span>
              )}
            </div>

            {/* Action Buttons */}
            {isOutOfStock ? (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center gap-3 text-rose-700 dark:text-rose-300 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>Currently Out of Stock — Restocking Soon</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  onClick={handleAddToCart}
                  className={`flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-sm transition-all cursor-pointer shadow-sm ${
                    added
                      ? "bg-emerald-600 text-white"
                      : "bg-white dark:bg-[#0c1410] hover:bg-slate-50 dark:hover:bg-white/10 text-slate-900 dark:text-white border border-slate-200 dark:border-white/10"
                  }`}
                >
                  {added ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Added to Cart!</span>
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Add to Cart</span>
                    </>
                  )}
                </button>

                <button
                  onClick={handleBuyNow}
                  className="flex items-center justify-center gap-2 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 hover:-translate-y-0.5 transition-all cursor-pointer"
                >
                  <span>Buy Now Instantly</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Key Features Checklist */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 space-y-3 shadow-sm">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                What&apos;s Included in Your Order
              </h4>
              <ul className="space-y-2.5">
                {product.features.map((feat, idx) => (
                  <li
                    key={idx}
                    className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300"
                  >
                    <div className="w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </div>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              {product.customFields && product.customFields.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-1.5">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block uppercase tracking-wider">
                    Access Details Provided:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {product.customFields.map((f, i) => (
                      <span
                        key={i}
                        className="text-xs px-2.5 py-1 rounded-full bg-slate-50 dark:bg-[#08100c] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 font-medium"
                      >
                        ✓ {f.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Support Callout */}
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-blue-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-medium">
                <LifeBuoy className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Need help with activation or replacement warranty?</span>
              </div>
              <Link
                href="/support"
                className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 shrink-0"
              >
                <span>Contact Support &rarr;</span>
              </Link>
            </div>
          </ScrollReveal>
        </div>

        {/* Scroll-Animated Customer Reviews */}
        <ScrollReveal>
          <ProductReviews
            productId={product.id}
            initialReviews={product.reviews}
            productTitle={product.name}
          />
        </ScrollReveal>

        {/* Scroll-Animated Related Products Showcase */}
        {relatedProducts.length > 0 && (
          <div className="pt-4">
            <ProductListScrollBar
              products={relatedProducts}
              title={`More in ${product.category}`}
              subtitle="Explore similar verified products with instant delivery"
            />
          </div>
        )}
      </div>
    </div>
  );
}

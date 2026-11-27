"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Zap,
  ShoppingCart,
  Check,
  ShieldCheck,
  AlertCircle,
  Plus,
  Minus,
} from "lucide-react";
import { Product } from "@/lib/products";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";
import { ProductIcon } from "./ProductIcons";
import { APP_CONFIG } from "@/lib/config";

interface ProductCardProps {
  product: Product;
  featured?: boolean;
}

export function ProductCard({ product, featured = false }: ProductCardProps) {
  const { addToCart, openCheckoutWithProduct, setIsCartOpen } = useCart();
  const { currency } = useCurrency();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  const isOutOfStock =
    !product.inStock ||
    (product.stockCount !== undefined && product.stockCount <= 0);

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOutOfStock) return;
    addToCart(product, quantity);
    setAdded(true);
    setIsCartOpen(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const handleInstantBuy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOutOfStock) return;
    openCheckoutWithProduct(product, quantity);
  };

  const discountPercent =
    product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;

  const usdPrice = (
    product.price * (APP_CONFIG.inrToUsdRate || 0.0118)
  ).toFixed(2);

  return (
    <div
      className={`product-card flex flex-col justify-between bg-white dark:bg-[#131624] rounded-2xl p-5 border border-slate-200/90 dark:border-white/10 hover:border-blue-300 dark:hover:border-pink-400/40 hover:-translate-y-1 transition-all duration-300 shadow-sm hover:shadow-xl hover:shadow-blue-900/[0.06] dark:hover:shadow-black/40 group ${
        featured ? "ring-2 ring-blue-500/20 dark:ring-pink-500/25" : ""
      }`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <ProductIcon
            type={product.iconType}
            customLogoUrl={product.customLogoUrl}
            logoSize={product.logoSize}
            className="w-13 h-13 sm:w-14 sm:h-14 shrink-0 rounded-xl border border-slate-200 dark:border-white/10 group-hover:scale-105 transition-transform shadow-xs"
            size={28}
          />

          <div className="flex flex-col items-end gap-1">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] flex items-center gap-1.5 font-semibold border ${
                !isOutOfStock
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
                  : "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  !isOutOfStock ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              {!isOutOfStock ? `${product.stockCount} in stock` : "Sold out"}
            </span>
            <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
              {product.category || "Digital"}
            </span>
          </div>
        </div>

        <div>
          <div className="text-[11px] text-blue-600 dark:text-cyan-400 uppercase tracking-wide font-semibold">
            {product.deliveryType || "Instant Delivery"}
          </div>
          <Link
            href={`/product/${product.id}`}
            className="block mt-0.5 font-bold text-base sm:text-lg text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-pink-400 transition-colors line-clamp-1"
          >
            {product.name}
          </Link>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2 leading-relaxed">
            {product.shortDescription}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-500/20 text-[10px] font-semibold flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            {product.warranty || "Replacement Warranty"}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-500/20 text-[10px] font-semibold flex items-center gap-1">
            <Zap className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            Instant Email
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3.5 mt-5 pt-4 bg-slate-50/80 dark:bg-white/[0.03] -mx-5 -mb-5 p-5 rounded-b-2xl border-t border-slate-100 dark:border-white/10">
        <div className="flex items-baseline justify-between">
          <div>
            <span className="text-xl font-extrabold text-slate-900 dark:text-white">
              {currency === "USD" ? `$${usdPrice}` : `₹${product.price}`}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300 ml-1.5">
              {currency === "USD" ? `/ ₹${product.price}` : `/ $${usdPrice}`}
            </span>
          </div>
          {discountPercent > 0 ? (
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-0.5 rounded-full font-bold border border-emerald-200 dark:border-emerald-500/30">
              Save {discountPercent}%
            </span>
          ) : (
            <span className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 px-2.5 py-0.5 rounded-full font-bold border border-blue-200 dark:border-blue-500/30">
              Verified
            </span>
          )}
        </div>

        {isOutOfStock ? (
          <button
            type="button"
            disabled
            className="w-full h-10 rounded-xl bg-slate-100 dark:bg-white/5 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-not-allowed"
          >
            <AlertCircle className="w-4 h-4" />
            <span>Restocking Soon</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white dark:bg-[#0d0f1a] rounded-xl p-0.5 border border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-7 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-7 text-center text-xs text-slate-900 dark:text-white font-bold">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(product.stockCount || 50, q + 1))}
                className="w-7 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddToCart}
              className={`h-9 px-3 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                added
                  ? "bg-emerald-600 text-white"
                  : "bg-white dark:bg-[#0d0f1a] hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10"
              }`}
              title="Add to cart"
              aria-label="Add to cart"
            >
              {added ? <Check className="w-4 h-4" /> : <ShoppingCart className="w-4 h-4 text-blue-600 dark:text-pink-400" />}
            </button>

            <button
              type="button"
              onClick={handleInstantBuy}
              className="flex-1 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-all flex items-center justify-center gap-1 shadow-sm shadow-blue-600/20 cursor-pointer"
            >
              <span>Buy Now</span>
              <Zap className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

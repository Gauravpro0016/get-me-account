"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ShoppingCart,
  Check,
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
    product.price * (APP_CONFIG.inrToUsdRate || 0.01)
  ).toFixed(2);

  return (
    <div
      className={`product-card flex flex-col justify-between bg-white dark:bg-[#0c1410] rounded-xl p-5 border border-zinc-200 dark:border-emerald-500/15 hover:border-emerald-400 dark:hover:border-emerald-500/40 transition-colors group ${
        featured ? "ring-1 ring-emerald-500/25" : ""
      }`}
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <ProductIcon
            type={product.iconType}
            customLogoUrl={product.customLogoUrl}
            logoSize={product.logoSize}
            className="w-11 h-11 shrink-0 rounded-lg border border-zinc-200 dark:border-emerald-500/20"
            size={24}
          />

          <div className="flex flex-col items-end gap-0.5 text-right">
            <span
              className={`text-[11px] font-medium flex items-center gap-1.5 ${
                !isOutOfStock
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  !isOutOfStock ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              {!isOutOfStock ? `${product.stockCount} in stock` : "Sold out"}
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {product.category || "Digital"}
            </span>
          </div>
        </div>

        <div>
          <Link
            href={`/product/${product.id}`}
            className="block font-semibold text-base text-zinc-950 dark:text-zinc-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors line-clamp-1"
          >
            {product.name}
          </Link>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
            {product.shortDescription}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 mt-5 pt-4 border-t border-zinc-100 dark:border-emerald-500/15">
        <div className="flex items-baseline justify-between">
          <div>
            <span className="text-lg font-bold text-zinc-950 dark:text-white">
              {currency === "USD" ? `$${usdPrice}` : `₹${product.price}`}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 ml-1.5">
              {currency === "USD" ? `/ ₹${product.price}` : `/ $${usdPrice}`}
            </span>
          </div>
          {discountPercent > 0 && (
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              {discountPercent}% off
            </span>
          )}
        </div>

        {isOutOfStock ? (
          <button
            type="button"
            disabled
            className="w-full h-9 rounded-lg bg-zinc-100 dark:bg-[#09100d] border border-zinc-200 dark:border-emerald-500/15 text-zinc-500 dark:text-zinc-400 text-xs font-medium flex items-center justify-center gap-1.5 cursor-not-allowed"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Out of stock</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-zinc-50 dark:bg-[#08100c] rounded-lg p-0.5 border border-zinc-200 dark:border-emerald-500/20">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-7 h-7 rounded flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-6 text-center text-xs text-zinc-900 dark:text-white font-semibold">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(product.stockCount || 50, q + 1))}
                className="w-7 h-7 rounded flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddToCart}
              className={`h-8 px-2.5 rounded-lg flex items-center justify-center transition-colors cursor-pointer border ${
                added
                  ? "bg-emerald-600 border-emerald-600 text-white"
                  : "bg-white dark:bg-[#08100c] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-zinc-200 dark:border-emerald-500/20"
              }`}
              title="Add to cart"
              aria-label="Add to cart"
            >
              {added ? <Check className="w-3.5 h-3.5" /> : <ShoppingCart className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleInstantBuy}
              className="flex-1 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              <span>Buy now</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

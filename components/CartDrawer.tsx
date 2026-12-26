"use client";

import React, { useState } from "react";
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingCart,
  ArrowRight,
  ShieldCheck,
  Tag,
  LifeBuoy,
} from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";
import { ProductIcon } from "./ProductIcons";
import Link from "next/link";

export function CartDrawer() {
  const {
    items,
    isCartOpen,
    setIsCartOpen,
    removeFromCart,
    updateQuantity,
    totalItems,
    subtotal,
    discount,
    promoCode,
    promoError,
    applyPromo,
    removePromo,
    openCheckoutWithCart,
  } = useCart();
  const { formatPrice } = useCurrency();

  const [inputCode, setInputCode] = useState("");
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);

  if (!isCartOpen) return null;

  const validItems = items.filter((item) => item && item.product && item.product.id);

  const rawSubtotal = validItems.reduce(
    (acc, curr) => acc + (curr.product.price || 0) * (curr.quantity || 1),
    0
  );

  const hasOutOfStockItems = validItems.some(
    (item) =>
      !item.product.inStock ||
      (item.product.stockCount !== undefined && item.product.stockCount <= 0)
  );

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputCode.trim()) {
      setIsApplyingPromo(true);
      await applyPromo(inputCode);
      setIsApplyingPromo(false);
      setInputCode("");
    }
  };

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden">
      {/* Backdrop */}
      <div
        onClick={() => setIsCartOpen(false)}
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 animate-in fade-in"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <div className="w-screen max-w-md bg-white dark:bg-[#111422] shadow-2xl flex flex-col border-l border-slate-200 dark:border-white/10 transition-transform duration-300 animate-in slide-in-from-right text-slate-900 dark:text-slate-100">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08100c]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-blue-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  Your Shopping Cart
                </h2>
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {totalItems} {totalItems === 1 ? "item" : "items"} ready for instant delivery
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsCartOpen(false)}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5 bg-slate-50/40 dark:bg-[#060b09]/60">
            {validItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center py-16 space-y-4">
                <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-400">
                  <ShoppingCart className="w-9 h-9 stroke-1" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Your cart is empty
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[260px] leading-relaxed">
                    Browse our verified digital keys and subscriptions for instant automated delivery.
                  </p>
                </div>
                <Link
                  href="/products"
                  onClick={() => setIsCartOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-xs hover:bg-emerald-700 transition-all shadow-sm"
                >
                  Browse Products
                </Link>
              </div>
            ) : (
              validItems.map(({ product, quantity }) => (
                <div
                  key={product.id}
                  className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 hover:border-blue-300 dark:hover:border-emerald-500/40 transition-all shadow-xs group"
                >
                  <ProductIcon
                    type={product.iconType}
                    customLogoUrl={product.customLogoUrl}
                    logoSize={product.logoSize}
                    className="w-12 h-12 shrink-0"
                    size={22}
                  />
                  <div className="flex-1 min-w-0">
                    <Link
                      href={`/product/${product.id}`}
                      onClick={() => setIsCartOpen(false)}
                      className="text-sm font-bold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-blue-400 truncate block transition-colors"
                    >
                      {product.name}
                    </Link>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {formatPrice(product.price)}
                      </span>
                      {product.originalPrice > product.price && (
                        <span className="text-xs text-slate-400 line-through">
                          {formatPrice(product.originalPrice)}
                        </span>
                      )}
                      {!product.inStock || (product.stockCount !== undefined && product.stockCount <= 0) ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                          Out of Stock
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          Instant Delivery
                        </span>
                      )}
                    </div>

                    {/* Quantity controls */}
                    <div className="flex items-center gap-3 mt-2.5">
                      <div className="flex items-center rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#08100c] overflow-hidden">
                        <button
                          onClick={() => updateQuantity(product.id, quantity - 1)}
                          className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2.5 text-xs font-bold text-slate-900 dark:text-white">
                          {quantity}
                        </span>
                        <button
                          disabled={
                            product.stockCount !== undefined &&
                            quantity >= product.stockCount
                          }
                          onClick={() => updateQuantity(product.id, quantity + 1)}
                          className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        onClick={() => removeFromCart(product.id)}
                        className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer & Checkout Area */}
          {validItems.length > 0 && (
            <div className="p-6 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#111422] space-y-4">
              {/* Promo code field */}
              <form onSubmit={handleApplyPromo} className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Promo / Coupon code"
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 uppercase font-mono font-semibold"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isApplyingPromo || !inputCode.trim()}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold transition-all cursor-pointer border border-slate-200 dark:border-white/10 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isApplyingPromo ? "Checking..." : "Apply"}
                </button>
              </form>

              {promoError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{promoError}</p>
              )}

              {promoCode && (
                <div className="flex items-center justify-between text-xs font-semibold py-1.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                  <span>Promo &apos;{promoCode}&apos; applied!</span>
                  <button
                    onClick={removePromo}
                    className="underline text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}

              {/* Subtotal calculation */}
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatPrice(rawSubtotal)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount</span>
                    <span className="font-bold">-{formatPrice(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">FREE</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-white/10">
                  <span>Total Payable</span>
                  <span className="text-emerald-700 dark:text-emerald-400 text-base">
                    {formatPrice(subtotal)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-1">
                <button
                  disabled={hasOutOfStockItems}
                  onClick={openCheckoutWithCart}
                  className={`w-full flex items-center justify-center gap-2 py-3.5 rounded-xl font-bold text-sm transition-all cursor-pointer ${
                    hasOutOfStockItems
                      ? "bg-slate-100 dark:bg-white/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 cursor-not-allowed"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20"
                  }`}
                >
                  {hasOutOfStockItems ? (
                    <span>Remove Out-of-Stock Items</span>
                  ) : (
                    <>
                      <span>Proceed to Secure Checkout</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
                  <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>256-Bit SSL Protected</span>
                  </div>
                  <Link
                    href="/support"
                    onClick={() => setIsCartOpen(false)}
                    className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                  >
                    <LifeBuoy className="w-3.5 h-3.5" />
                    <span>Need Help?</span>
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CartDrawer;

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldCheck,
  ShoppingBag,
  Menu,
  X,
  Home,
  Package,
  SearchCheck,
  LifeBuoy,
  Lock,
  Sun,
  Moon,
  Monitor,
} from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { useCurrency } from "@/lib/currency-context";
import { useTheme } from "@/lib/theme-context";

const NAV_LINKS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/products", label: "Products", icon: Package },
  { href: "/orders/lookup", label: "Track Order", icon: SearchCheck },
  { href: "/support", label: "Support", icon: LifeBuoy },
];

export function Navbar() {
  const pathname = usePathname();
  const { totalItems, setIsCartOpen } = useCart();
  const { currency, setCurrency } = useCurrency();
  const { theme, preference, setTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (pathname?.startsWith("/admin")) {
    return null;
  }

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/products") {
      return pathname?.startsWith("/products") || pathname?.startsWith("/product/");
    }
    return pathname?.startsWith(href);
  };

  const cycleTheme = () => {
    if (preference === "auto") setTheme(theme === "dark" ? "light" : "dark");
    else if (preference === "light") setTheme("dark");
    else setTheme("auto");
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 flex flex-col items-center pointer-events-none px-3 sm:px-6">
      {/* Top-Anchored Auto-Adapting Notch Navbar */}
      <div
        className={`pointer-events-auto w-full max-w-5xl rounded-b-[26px] border-x border-b transition-all duration-300 backdrop-blur-xl ${
          scrolled
            ? "bg-white/92 dark:bg-[#11131f]/92 border-slate-200 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.09)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)] px-4 sm:px-6 h-14"
            : "bg-white/85 dark:bg-[#11131f]/82 border-slate-200/80 dark:border-white/10 shadow-[0_6px_24px_rgba(15,23,42,0.06)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.35)] px-4 sm:px-6 h-16"
        } flex items-center justify-between gap-3`}
      >
        {/* Brand & Trust Pill */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 group cursor-pointer select-none"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center text-white shadow-sm shadow-blue-600/20 group-hover:scale-105 transition-transform">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="text-base sm:text-lg tracking-tight text-slate-900 dark:text-white font-extrabold">
                Trinity<span className="text-blue-600 dark:text-pink-400">mart</span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                <Lock className="w-2.5 h-2.5" />
                Verified Store
              </span>
            </div>
          </Link>
        </div>

        {/* Center Notch Navigation Links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-1 p-1 rounded-full bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10"
        >
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  active
                    ? "bg-white dark:bg-white/15 text-blue-700 dark:text-white shadow-sm border border-slate-200/80 dark:border-white/15"
                    : "text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    active ? "text-blue-600 dark:text-pink-400" : "text-slate-600 dark:text-slate-300"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Auto Theme + Currency + Cart + Mobile Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Auto Theme Cycle Button */}
          <button
            type="button"
            onClick={cycleTheme}
            title={`Theme: ${preference.toUpperCase()} (${theme}) — click to switch`}
            aria-label="Toggle theme mode"
            className="h-8 px-2.5 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/20 transition-colors flex items-center gap-1 text-[10px] font-bold cursor-pointer"
          >
            {preference === "auto" ? (
              <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : theme === "dark" ? (
              <Moon className="w-3.5 h-3.5 text-pink-400" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span className="hidden lg:inline uppercase">{preference}</span>
          </button>

          {/* Currency Switcher */}
          <div className="flex items-center bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 rounded-full p-0.5" role="group" aria-label="Currency selector">
            <button
              type="button"
              onClick={() => setCurrency("INR")}
              aria-label="Select INR currency"
              aria-pressed={currency === "INR"}
              className={`px-2 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                currency === "INR"
                  ? "bg-white dark:bg-white/20 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              ₹
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              aria-label="Select USD currency"
              aria-pressed={currency === "USD"}
              className={`px-2 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                currency === "USD"
                  ? "bg-white dark:bg-white/20 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              $
            </button>
          </div>

          {/* Cart Button */}
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            aria-label="Open Cart"
            className="relative flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Cart</span>
            {totalItems > 0 && (
              <span className="text-[10px] font-bold bg-emerald-400 text-emerald-950 px-1.5 py-0.5 rounded-full leading-none">
                {totalItems}
              </span>
            )}
          </button>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/20 transition-colors cursor-pointer"
            aria-label="Toggle Menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Notch Drawer */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto md:hidden mt-2 w-full max-w-5xl rounded-2xl bg-white/95 dark:bg-[#11131f]/95 backdrop-blur-xl border border-slate-200 dark:border-white/10 shadow-xl p-3 space-y-1.5 animate-in fade-in slide-in-from-top-2">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  active
                    ? "bg-blue-50 dark:bg-white/10 text-blue-700 dark:text-white border border-blue-100 dark:border-white/15"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {active && <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-pink-400" />}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}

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
    <header className="fixed top-0 inset-x-0 z-50 h-14 border-b border-emerald-950/10 dark:border-emerald-500/15 bg-white/90 dark:bg-[#060b09]/90 backdrop-blur-md transition-colors">
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link
          href="/"
          className="flex items-center gap-2 shrink-0 select-none text-zinc-950 dark:text-white font-bold text-base tracking-tight"
        >
          <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs shadow-emerald-600/20">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <span>
            Trinity<span className="text-emerald-600 dark:text-emerald-400">mart</span>
          </span>
        </Link>

        {/* Clean Center Navigation Links */}
        <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50/60 dark:hover:bg-emerald-500/10"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Theme + Currency + Cart + Mobile Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={cycleTheme}
            title={`Theme: ${preference.toUpperCase()} (${theme}) — click to switch`}
            aria-label="Toggle theme mode"
            className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-zinc-600 dark:text-zinc-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors flex items-center gap-1.5 text-[11px] font-medium cursor-pointer"
          >
            {preference === "auto" ? (
              <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : theme === "dark" ? (
              <Moon className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span className="hidden lg:inline capitalize">{preference}</span>
          </button>

          <div
            className="flex items-center border border-zinc-200 dark:border-emerald-500/20 rounded-lg p-0.5 bg-zinc-50 dark:bg-[#0c1410]"
            role="group"
            aria-label="Currency selector"
          >
            <button
              type="button"
              onClick={() => setCurrency("INR")}
              aria-label="Select INR currency"
              aria-pressed={currency === "INR"}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                currency === "INR"
                  ? "bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              ₹
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              aria-label="Select USD currency"
              aria-pressed={currency === "USD"}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                currency === "USD"
                  ? "bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              $
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            aria-label="Open Cart"
            className="relative flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Cart</span>
            {totalItems > 0 && (
              <span className="text-[10px] font-bold bg-white text-emerald-800 px-1.5 py-0.5 rounded leading-none">
                {totalItems}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-1.5 rounded-lg border border-zinc-200 dark:border-emerald-500/20 text-zinc-700 dark:text-zinc-200 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors cursor-pointer"
            aria-label="Toggle Menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-emerald-950/10 dark:border-emerald-500/15 bg-white dark:bg-[#060b09] px-4 py-3 space-y-1 shadow-lg">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-emerald-500/10"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}

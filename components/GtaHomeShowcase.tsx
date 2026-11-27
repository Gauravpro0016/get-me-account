"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Crosshair,
  ShieldCheck,
  Sparkles,
  MapPin,
  Flame,
  LifeBuoy,
  SearchCheck,
  Zap,
} from "lucide-react";
import { ScrollReveal } from "@/components/ScrollReveal";

interface CharacterProfile {
  id: string;
  chapter: string;
  name: string;
  alias: string;
  location: string;
  image: string;
  accentGradient: string;
  badgeColor: string;
  quote: string;
  bio: string;
  stats: { label: string; value: number }[];
  loadout: string[];
}

const CHARACTERS: CharacterProfile[] = [
  {
    id: "lucia",
    chapter: "CHAPTER 01",
    name: "Lucia Caminos",
    alias: "Vice Beach Strategist",
    location: "Ocean Beach, Leonida",
    image: "/characters/lucia.jpg",
    accentGradient: "from-rose-500 via-fuchsia-500 to-amber-500",
    badgeColor: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
    quote: "Bad luck, I guess. Time to make our own rules in Vice City.",
    bio: "Raised under pressure and sharpest when the stakes peak, Lucia leads high-velocity operations across neon-drenched Ocean Beach with relentless precision and street instinct.",
    stats: [
      { label: "Precision", value: 94 },
      { label: "Street IQ", value: 96 },
      { label: "Agility", value: 91 },
      { label: "Stealth", value: 88 },
    ],
    loadout: ["Custom 9mm Sidearm", "Encrypted Comms", "Sunset Coupe"],
  },
  {
    id: "jason",
    chapter: "CHAPTER 02",
    name: "Jason Duval",
    alias: "Leonida Keys Tactician",
    location: "Port Gellhorn & Keys",
    image: "/characters/jason.jpg",
    accentGradient: "from-cyan-500 via-blue-600 to-indigo-600",
    badgeColor: "bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30",
    quote: "Stick to the plan, watch the mirrors, and never miss the exit.",
    bio: "Calm under crossfire and master of every coastal highway in Leonida, Jason coordinates extraction routes, reconnaissance, and split-second tactical execution.",
    stats: [
      { label: "Driving", value: 97 },
      { label: "Marksmanship", value: 93 },
      { label: "Recon", value: 90 },
      { label: "Composure", value: 95 },
    ],
    loadout: ["Tactical Carbine", "Coastal Interceptor", "Night Optics"],
  },
];

function BulletSvg({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Tracer Tail */}
      <linearGradient id="tracerGrad" x1="0" y1="10" x2="30" y2="10" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#f59e0b" stopOpacity="0" />
        <stop offset="60%" stopColor="#fb7185" stopOpacity="0.6" />
        <stop offset="100%" stopColor="#fde047" stopOpacity="1" />
      </linearGradient>
      <rect x="0" y="7.5" width="28" height="5" rx="2.5" fill="url(#tracerGrad)" />
      {/* Brass Casing / Base */}
      <rect x="26" y="4.5" width="16" height="11" rx="1.5" fill="#d97706" />
      <rect x="28" y="6" width="12" height="3" rx="1" fill="#fcd34d" opacity="0.7" />
      {/* Copper Jacketed Tip */}
      <path d="M42 4.5C50 4.5 58 7 63 10C58 13 50 15.5 42 15.5V4.5Z" fill="#f59e0b" />
      <path d="M44 6C50 6.2 55.5 7.8 59.5 10C55.5 11.2 50 11.5 44 11.5V6Z" fill="#fef08a" opacity="0.75" />
    </svg>
  );
}

export function GtaHomeShowcase() {
  const [scrollPct, setScrollPct] = useState(0);
  const [bulletShotKey, setBulletShotKey] = useState(0);
  const [activeChapter, setActiveChapter] = useState(0);
  const [statsVisible, setStatsVisible] = useState<Record<string, boolean>>({});
  const chapterRefs = useRef<(HTMLElement | null)[]>([]);

  // Smooth scroll progress for the Bullet Trajectory Bar & Character Parallax
  useEffect(() => {
    let rafId = 0;

    const updateScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const pct =
        docHeight > 0
          ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100))
          : 0;
      setScrollPct(pct);

      // Determine active chapter based on scroll position
      let current = 0;
      chapterRefs.current.forEach((el, index) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.top <= window.innerHeight * 0.55) {
          current = index + 1;
        }
      });
      setActiveChapter(current);
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateScroll);
    };

    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Fire a bullet tracer streak whenever the active character chapter advances
  useEffect(() => {
    if (activeChapter > 0) {
      setBulletShotKey((k) => k + 1);
    }
  }, [activeChapter]);

  // Animate stat bars when character cards enter viewport
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.getAttribute("data-char-id");
          if (id && entry.isIntersecting) {
            setStatsVisible((prev) => ({ ...prev, [id]: true }));
          }
        });
      },
      { threshold: 0.25 }
    );

    chapterRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const triggerManualShot = () => {
    setBulletShotKey((k) => k + 1);
  };

  return (
    <div className="relative w-full min-h-screen bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 overflow-x-clip transition-colors duration-300">
      {/* SCROLL-LINKED BULLET TRAJECTORY HUD BAR */}
      <div className="sticky top-16 z-30 w-full bg-white/80 dark:bg-[#0d0f1a]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10 px-4 sm:px-6 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 shrink-0">
            <Crosshair className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" />
            <span className="hidden sm:inline">Leonida Dossier</span>
            <span className="text-blue-700 dark:text-pink-400 font-mono">
              {Math.round(scrollPct)}%
            </span>
          </div>

          {/* Trajectory Rail with GPU-Composited Moving Bullet */}
          <div className="relative flex-1 h-5 flex items-center">
            <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full w-full origin-left bg-gradient-to-r from-amber-500 via-rose-500 to-cyan-500 transition-transform duration-75"
                style={{ transform: `scaleX(${Math.max(0.001, scrollPct / 100)})` }}
              />
            </div>
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none transition-[left] duration-75"
              style={{ left: `${Math.max(3, Math.min(97, scrollPct))}%` }}
            >
              <BulletSvg className="w-9 h-3.5 drop-shadow-[0_0_8px_rgba(245,158,11,0.7)]" />
            </div>
          </div>

          <button
            type="button"
            onClick={triggerManualShot}
            className="px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase tracking-wider hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0 flex items-center gap-1"
          >
            <Flame className="w-3 h-3 text-amber-500" />
            <span>Fire Tracer</span>
          </button>
        </div>
      </div>

      {/* LIVE BULLET FLY-ACROSS OVERLAY ON SCROLL MILESTONES / BUTTON CLICK */}
      {bulletShotKey > 0 && (
        <div
          key={bulletShotKey}
          className="fixed top-28 left-0 right-0 z-40 pointer-events-none overflow-hidden h-14"
        >
          <div className="animate-bullet-fly flex items-center">
            <BulletSvg className="w-16 h-6 drop-shadow-[0_0_16px_rgba(244,63,94,0.85)]" />
          </div>
          <div className="absolute left-8 top-4 animate-shell-eject w-3 h-1.5 rounded-xs bg-amber-400 shadow-sm" />
        </div>
      )}

      {/* 1. CINEMATIC GTA 6 / VICE CITY HERO */}
      <section className="relative px-4 sm:px-6 lg:px-8 pt-10 pb-16 md:pt-14 md:pb-24">
        {/* Adaptive Vice Sunset Glows */}
        <div className="absolute -top-20 left-1/4 w-96 h-96 bg-rose-400/20 dark:bg-rose-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-16 right-1/5 w-96 h-96 bg-cyan-400/20 dark:bg-cyan-500/20 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative z-10">
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold tracking-wide">
              <Sparkles className="w-3.5 h-3.5" />
              <span>LEONIDA • VICE CITY CHARACTER EDITION</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.08]">
              Welcome to{" "}
              <span className="bg-gradient-to-r from-rose-500 via-fuchsia-500 to-cyan-500 bg-clip-text text-transparent">
                Vice City
              </span>{" "}
              &amp; Leonida
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Scroll to unlock character dossiers, live bullet-trajectory telemetry, and Vice skyline key art—all with automatic light &amp; dark theme adaptation and instant access to our verified store.
            </p>

            {/* Primary Navigation CTAs (No products/reviews on home) */}
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1">
              <Link
                href="/products"
                className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-gradient-to-r from-rose-500 via-fuchsia-600 to-blue-600 hover:opacity-95 text-white font-bold text-sm shadow-lg shadow-rose-500/25 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2"
              >
                <span>Open Digital Store</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/orders/lookup"
                className="w-full sm:w-auto px-6 py-3.5 rounded-full bg-white dark:bg-white/10 hover:bg-slate-50 dark:hover:bg-white/15 text-slate-800 dark:text-white border border-slate-200 dark:border-white/15 font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                <SearchCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Track Order</span>
              </Link>
              <Link
                href="/support"
                className="w-full sm:w-auto px-5 py-3.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                <LifeBuoy className="w-4 h-4" />
                <span>Support</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 pt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                100% Buyer Protection
              </span>
              <span className="flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-500" />
                Auto-Theme Adaptive
              </span>
            </div>
          </div>

          {/* Hero Framed Key Art */}
          <div className="lg:col-span-6">
            <div className="relative h-[320px] sm:h-[410px] rounded-3xl overflow-hidden border border-slate-200 dark:border-white/15 shadow-2xl shadow-rose-900/10 dark:shadow-black/60 group">
              <Image
                src="/characters/vice-skyline.jpg"
                alt="Vice City Sunset Duo Key Art"
                fill
                priority
                fetchPriority="high"
                sizes="(max-width: 1024px) 100vw, 50vw"
                quality={82}
                className="object-cover group-hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-white">
                <div>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-cyan-300">
                    State of Leonida • 2026
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                    Lucia &amp; Jason Showcase
                  </h2>
                </div>
                <span className="px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-xs font-bold">
                  Scroll ↓
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SCROLL-ANIMATED GTA 6 CHARACTER CHAPTERS */}
      <section className="px-4 sm:px-6 lg:px-8 pb-20 max-w-7xl mx-auto space-y-20">
        {CHARACTERS.map((char, idx) => {
          const isReversed = idx % 2 === 1;
          const barActive = Boolean(statsVisible[char.id]);
          const parallaxShift = Math.max(-14, Math.min(14, (scrollPct - (idx + 1) * 32) * 0.35));

          return (
            <article
              key={char.id}
              ref={(el) => {
                chapterRefs.current[idx] = el;
              }}
              data-char-id={char.id}
              className="relative rounded-3xl bg-white dark:bg-[#121422] border border-slate-200 dark:border-white/10 p-6 sm:p-10 shadow-xl shadow-slate-900/[0.04] dark:shadow-black/50 overflow-hidden"
            >
              {/* Decorative Bullet Trajectory Divider */}
              <div className="flex items-center gap-3 mb-7">
                <span className={`px-3 py-1 rounded-full text-xs font-bold border ${char.badgeColor}`}>
                  {char.chapter}
                </span>
                <div className="relative flex-1 h-[2px] bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full bg-gradient-to-r ${char.accentGradient} transition-all duration-1000`}
                    style={{ width: barActive ? "100%" : "15%" }}
                  />
                </div>
                <BulletSvg
                  className={`w-10 h-4 transition-transform duration-700 ${
                    barActive ? "translate-x-0 opacity-100" : "-translate-x-8 opacity-30"
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                {/* Character Portrait with Scroll Reveal & Parallax */}
                <ScrollReveal
                  direction={isReversed ? "right" : "left"}
                  className={`lg:col-span-5 ${isReversed ? "lg:order-2" : ""}`}
                >
                  <div
                    className="relative h-[360px] sm:h-[430px] rounded-2xl overflow-hidden border border-slate-200 dark:border-white/15 shadow-lg transition-transform duration-300"
                    style={{ transform: `translate3d(0, ${parallaxShift}px, 0)` }}
                  >
                    <Image
                      src={char.image}
                      alt={`${char.name} — ${char.alias}`}
                      fill
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      quality={80}
                      className="object-cover hover:scale-105 transition-transform duration-700"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent" />
                    <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-black/55 backdrop-blur-md px-3 py-1 rounded-full border border-white/15">
                        <MapPin className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                        {char.location}
                      </span>
                    </div>
                  </div>
                </ScrollReveal>

                {/* Character Dossier & Animated Stat Bars */}
                <ScrollReveal
                  direction={isReversed ? "left" : "right"}
                  delay={100}
                  className={`lg:col-span-7 space-y-6 ${isReversed ? "lg:order-1" : ""}`}
                >
                  <div className="space-y-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-widest text-blue-600 dark:text-cyan-400">
                      {char.alias}
                    </span>
                    <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white">
                      {char.name}
                    </h2>
                    <blockquote className="text-sm sm:text-base italic font-medium text-rose-600 dark:text-rose-300 border-l-2 border-rose-500 pl-3.5 py-0.5">
                      &ldquo;{char.quote}&rdquo;
                    </blockquote>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                      {char.bio}
                    </p>
                  </div>

                  {/* Animated Character Attributes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {char.stats.map((st) => (
                      <div
                        key={st.label}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-700 dark:text-slate-200">{st.label}</span>
                          <span className="font-mono text-blue-600 dark:text-cyan-300">
                            {st.value}/100
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${char.accentGradient} transition-all duration-1000 ease-out`}
                            style={{ width: barActive ? `${st.value}%` : "0%" }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Loadout Tags */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 mr-1">
                      Signature Loadout:
                    </span>
                    {char.loadout.map((item) => (
                      <span
                        key={item}
                        className="px-3 py-1 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </ScrollReveal>
              </div>
            </article>
          );
        })}
      </section>

      {/* 3. BOTTOM CTA BAR (LINKS TO /products, /orders/lookup, /support) */}
      <section className="px-4 sm:px-6 lg:px-8 pb-16 max-w-7xl mx-auto">
        <ScrollReveal direction="zoom">
          <div className="rounded-3xl bg-gradient-to-r from-rose-600 via-fuchsia-600 to-blue-600 p-8 sm:p-10 text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl shadow-rose-500/20">
            <div className="space-y-2 text-center md:text-left">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                Ready for Game Keys, Passes &amp; Instant Delivery?
              </h2>
              <p className="text-sm text-white/95 max-w-xl">
                Browse our dedicated products store on the Products route—backed by 100% buyer protection, automated fulfillment, and MongoDB support.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/products"
                className="px-6 py-3.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 font-bold text-sm shadow-lg transition-all flex items-center gap-2"
              >
                <span>Browse Products</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/support"
                className="px-5 py-3.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-sm transition-all flex items-center gap-2"
              >
                <LifeBuoy className="w-4 h-4" />
                <span>Support Desk</span>
              </Link>
            </div>
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
}

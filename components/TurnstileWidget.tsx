"use client";

import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useTheme } from "@/lib/theme-context";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: (errorCode?: string) => void;
          theme?: "light" | "dark" | "auto";
          size?: "normal" | "compact" | "flexible";
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
    __turnstileScriptPromise?: Promise<void>;
    __turnstilePublicConfigPromise?: Promise<string>;
  }
}

const STATIC_ENABLED_FLAG = (
  process.env.NEXT_PUBLIC_TURNSTILE_ENABLED || ""
)
  .trim()
  .toLowerCase();

const STATIC_SITE_KEY =
  STATIC_ENABLED_FLAG === "false" ||
  STATIC_ENABLED_FLAG === "0" ||
  STATIC_ENABLED_FLAG === "off"
    ? ""
    : (
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
        process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY ||
        ""
      )
        .trim()
        .replace(/^["']|["']$/g, "");

export const isTurnstileClientEnabled = Boolean(STATIC_SITE_KEY);

async function resolveRuntimeSiteKey(): Promise<string> {
  if (
    STATIC_ENABLED_FLAG === "false" ||
    STATIC_ENABLED_FLAG === "0" ||
    STATIC_ENABLED_FLAG === "off"
  ) {
    return "";
  }
  if (STATIC_SITE_KEY) return STATIC_SITE_KEY;
  if (typeof window === "undefined") return "";
  if (window.__turnstilePublicConfigPromise) return window.__turnstilePublicConfigPromise;

  window.__turnstilePublicConfigPromise = fetch("/api/public-config", {
    cache: "no-store",
  })
    .then((r) => r.json())
    .then((d) => {
      if (d?.turnstileEnabled === false) return "";
      return typeof d?.turnstileSiteKey === "string" ? d.turnstileSiteKey.trim() : "";
    })
    .catch(() => "");

  return window.__turnstilePublicConfigPromise;
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (window.__turnstileScriptPromise) return window.__turnstileScriptPromise;

  window.__turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile script failed")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      window.__turnstileScriptPromise = undefined;
      reject(new Error("Failed to load Cloudflare Turnstile"));
    };
    document.head.appendChild(script);
  });

  return window.__turnstileScriptPromise;
}

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  onReadyChange?: (enabled: boolean) => void;
  resetTrigger?: number;
  size?: "normal" | "compact" | "flexible";
  className?: string;
}

export function TurnstileWidget({
  onVerify,
  onExpire,
  onError,
  onReadyChange,
  resetTrigger = 0,
  size = "flexible",
  className = "",
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError, onReadyChange });
  callbacksRef.current = { onVerify, onExpire, onError, onReadyChange };

  const { theme } = useTheme();
  const [siteKey, setSiteKey] = useState<string>("");
  const [mounted, setMounted] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // Resolve site key strictly after mount to avoid SSR/client hydration mismatches
  // and pick up .env.local keys dynamically even without restarting next dev
  useEffect(() => {
    let active = true;
    setMounted(true);

    resolveRuntimeSiteKey().then((resolved) => {
      if (!active) return;
      setSiteKey(resolved);
      if (!resolved) {
        callbacksRef.current.onVerify("");
      }
      callbacksRef.current.onReadyChange?.(Boolean(resolved));
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mounted || !siteKey) return;

    let cancelled = false;
    setLoadFailed(false);

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;

        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {}
          widgetIdRef.current = null;
        }

        containerRef.current.innerHTML = "";
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: theme === "dark" ? "dark" : "light",
          size,
          callback: (token: string) => {
            callbacksRef.current.onVerify(token);
          },
          "expired-callback": () => {
            callbacksRef.current.onVerify("");
            callbacksRef.current.onExpire?.();
          },
          "error-callback": () => {
            callbacksRef.current.onVerify("");
            callbacksRef.current.onError?.();
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          callbacksRef.current.onVerify("");
          callbacksRef.current.onError?.();
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {}
        widgetIdRef.current = null;
      }
    };
  }, [mounted, siteKey, theme, size]);

  useEffect(() => {
    if (!resetTrigger) return;
    callbacksRef.current.onVerify("");
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {}
    }
  }, [resetTrigger]);

  // Keep consistent placeholder div during SSR and first paint so React never hydration-mismatches
  if (!mounted || !siteKey) {
    return <div className={mounted ? "hidden" : "min-h-[65px]"} aria-hidden="true" />;
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>Cloudflare Bot Verification</span>
      </div>
      <div
        ref={containerRef}
        className="min-h-[65px] flex items-center justify-center rounded-xl overflow-hidden"
      />
      {loadFailed && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
          Security widget failed to load. Check your hostname in Cloudflare Turnstile or disable strict blockers.
        </p>
      )}
    </div>
  );
}

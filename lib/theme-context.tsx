"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";
type ThemePreference = "auto" | "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  preference: ThemePreference;
  toggleTheme: () => void;
  setTheme: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>("auto");
  const [theme, setThemeState] = useState<Theme>("light");

  const applyTheme = (t: Theme) => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const body = document.body;

    if (t === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
      root.setAttribute("data-theme", "dark");
      root.style.colorScheme = "dark";
      if (body) {
        body.classList.add("dark");
        body.classList.remove("light");
      }
    } else {
      root.classList.add("light");
      root.classList.remove("dark");
      root.setAttribute("data-theme", "light");
      root.style.colorScheme = "light";
      if (body) {
        body.classList.add("light");
        body.classList.remove("dark");
      }
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    let storedPref: ThemePreference = "auto";
    try {
      const saved = localStorage.getItem("trinitymart_theme_pref");
      if (saved === "light" || saved === "dark" || saved === "auto") {
        storedPref = saved;
      }
    } catch {}

    setPreference(storedPref);

    const resolveAndApply = (pref: ThemePreference) => {
      const resolved: Theme =
        pref === "auto" ? (mediaQuery.matches ? "dark" : "light") : pref;
      setThemeState(resolved);
      applyTheme(resolved);
    };

    resolveAndApply(storedPref);

    const handleSystemChange = (e: MediaQueryListEvent) => {
      try {
        const currentPref = localStorage.getItem("trinitymart_theme_pref");
        if (!currentPref || currentPref === "auto") {
          const next: Theme = e.matches ? "dark" : "light";
          setThemeState(next);
          applyTheme(next);
        }
      } catch {
        const next: Theme = e.matches ? "dark" : "light";
        setThemeState(next);
        applyTheme(next);
      }
    };

    mediaQuery.addEventListener("change", handleSystemChange);
    return () => mediaQuery.removeEventListener("change", handleSystemChange);
  }, []);

  const setTheme = (pref: ThemePreference) => {
    setPreference(pref);
    try {
      localStorage.setItem("trinitymart_theme_pref", pref);
    } catch {}
    if (typeof window !== "undefined") {
      const mediaDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const resolved: Theme = pref === "auto" ? (mediaDark ? "dark" : "light") : pref;
      setThemeState(resolved);
      applyTheme(resolved);
    }
  };

  const toggleTheme = () => {
    const nextPref: ThemePreference =
      preference === "auto" ? (theme === "dark" ? "light" : "dark") : preference === "dark" ? "light" : "dark";
    setTheme(nextPref);
  };

  return (
    <ThemeContext.Provider value={{ theme, preference, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}

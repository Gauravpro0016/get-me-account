"use client";

import React, { useEffect, useRef } from "react";
import { useTheme } from "@/lib/theme-context";

interface Snowflake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
}

interface StarNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  twinkleSpeed: number;
}

interface TrailParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  decay: number;
  color: string;
}

const DARK_TRAIL_COLORS = ["#34d399", "#fbbf24", "#a7f3d0", "#ffffff"];
const LIGHT_TRAIL_COLORS = ["#059669", "#10b981", "#d97706", "#047857"];

export function FestiveCanvasOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { theme } = useTheme();
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // 1. Twinkling Stars & Constellation Network
    const starCount = width < 640 ? 28 : 54;
    const stars: StarNode[] = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.14,
      vy: (Math.random() - 0.5) * 0.14,
      r: 0.9 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.018 + Math.random() * 0.025,
    }));

    // 2. Small Gentle Snowfall
    const flakeCount = width < 640 ? 36 : 62;
    const flakes: Snowflake[] = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.0 + Math.random() * 1.5,
      vy: 0.42 + Math.random() * 0.72,
      vx: (Math.random() - 0.5) * 0.22,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.28 + Math.random() * 0.45,
    }));

    // 3. Mouse Trailing Sparkles
    const trail: TrailParticle[] = [];
    let pointerX = -999;
    let pointerY = -999;
    let lastX = -999;
    let lastY = -999;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointerX = e.clientX;
      pointerY = e.clientY;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (lastX > -900 && dx * dx + dy * dy < 14) return;
      lastX = e.clientX;
      lastY = e.clientY;

      const palette = themeRef.current === "dark" ? DARK_TRAIL_COLORS : LIGHT_TRAIL_COLORS;
      for (let i = 0; i < 2; i++) {
        trail.push({
          x: e.clientX + (Math.random() - 0.5) * 6,
          y: e.clientY + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 0.85 - dx * 0.025,
          vy: 0.2 + Math.random() * 0.6 - dy * 0.02,
          size: 1.4 + Math.random() * 2,
          life: 1,
          decay: 0.03 + Math.random() * 0.02,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
      if (trail.length > 90) {
        trail.splice(0, trail.length - 90);
      }
    };

    const onPointerLeave = () => {
      pointerX = -999;
      pointerY = -999;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let rafId = 0;
    let frame = 0;
    const linkDist = width < 640 ? 95 : 135;
    const linkDistSq = linkDist * linkDist;
    const pointerDistSq = 150 * 150;

    const render = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);

      const isDark = themeRef.current === "dark";
      const snowRgb = isDark ? "255, 255, 255" : "71, 85, 105";
      const starRgb = isDark ? "167, 243, 208" : "5, 150, 105";
      const lineRgb = isDark ? "52, 211, 153" : "16, 185, 129";

      // Advance & draw stars + constellation lines
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.x += s.vx;
        s.y += s.vy;
        if (s.x < 0) s.x = width;
        else if (s.x > width) s.x = 0;
        if (s.y < 0) s.y = height;
        else if (s.y > height) s.y = 0;

        // Constellation links to nearby stars
        for (let j = i + 1; j < stars.length; j++) {
          const s2 = stars[j];
          const dx = s.x - s2.x;
          const dy = s.y - s2.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < linkDistSq) {
            const strength = 1 - Math.sqrt(d2) / linkDist;
            ctx.strokeStyle = `rgba(${lineRgb}, ${(isDark ? 0.22 : 0.16) * strength})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(s2.x, s2.y);
            ctx.stroke();
          }
        }

        // Interactive constellation link to pointer cursor
        if (pointerX > -900) {
          const pdx = s.x - pointerX;
          const pdy = s.y - pointerY;
          const pd2 = pdx * pdx + pdy * pdy;
          if (pd2 < pointerDistSq) {
            const pStrength = 1 - Math.sqrt(pd2) / 150;
            ctx.strokeStyle = `rgba(${lineRgb}, ${(isDark ? 0.34 : 0.24) * pStrength})`;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(pointerX, pointerY);
            ctx.stroke();
          }
        }

        // Twinkling star point (with tiny cross-glint on brightest stars)
        const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(frame * s.twinkleSpeed + s.phase));
        const alpha = (isDark ? 0.85 : 0.55) * twinkle;
        ctx.fillStyle = `rgba(${starRgb}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();

        if (s.r > 1.8 && twinkle > 0.78) {
          const ray = s.r * 2.2 * twinkle;
          ctx.strokeStyle = `rgba(${starRgb}, ${alpha * 0.65})`;
          ctx.lineWidth = 0.65;
          ctx.beginPath();
          ctx.moveTo(s.x - ray, s.y);
          ctx.lineTo(s.x + ray, s.y);
          ctx.moveTo(s.x, s.y - ray);
          ctx.lineTo(s.x, s.y + ray);
          ctx.stroke();
        }
      }

      // Draw & advance small snowfall
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy;
        f.x += f.vx + Math.sin(frame * 0.015 + f.phase) * 0.22;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        else if (f.x < -6) f.x = width + 6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${snowRgb}, ${f.alpha})`;
        ctx.fill();
      }

      // Draw & decay mouse trail particles
      for (let i = trail.length - 1; i >= 0; i--) {
        const p = trail[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;

        if (p.life <= 0) {
          trail.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = p.life * 0.85;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();

        if (p.life > 0.65 && p.size > 2.1) {
          const r = p.size * 1.9 * p.life;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(p.x - r, p.y);
          ctx.lineTo(p.x + r, p.y);
          ctx.moveTo(p.x, p.y - r);
          ctx.lineTo(p.x, p.y + r);
          ctx.stroke();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-20 pointer-events-none"
    />
  );
}

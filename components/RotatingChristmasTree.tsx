"use client";

import React, { useEffect, useRef } from "react";
import { useTheme } from "@/lib/theme-context";

interface TreePoint {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: "needle" | "ornament" | "trunk" | "ribbon";
  color: string;
  phase: number;
}

export function RotatingChristmasTree() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { theme } = useTheme();
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = 420;
    const height = 460;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = "100%";
    canvas.style.maxWidth = `${width}px`;
    canvas.style.height = "auto";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Build larger 3D conical Christmas tree points (pine needles, ornaments, emerald/gold garland, trunk)
    const points: TreePoint[] = [];

    // 1. Dense layered evergreen needles across taller/wider conical height
    const needleCount = 520;
    const needleGreens = ["#064e3b", "#065f46", "#047857", "#059669", "#10b981", "#34d399"];
    for (let i = 0; i < needleCount; i++) {
      const t = i / (needleCount - 1); // 0 = apex, 1 = base
      const tierJitter = Math.sin(t * Math.PI * 14) * 8;
      const radiusAtY = Math.max(3, t * 136 + tierJitter * t);
      const theta = i * 2.39996;
      const y = -168 + t * 298;
      points.push({
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        radius: 2.1 + t * 1.7,
        kind: "needle",
        color: needleGreens[i % needleGreens.length],
        phase: i * 0.17,
      });
    }

    // 2. Crisp emerald-gold garland spiral wrapping the tree
    const ribbonCount = 150;
    for (let i = 0; i < ribbonCount; i++) {
      const t = i / (ribbonCount - 1);
      const theta = t * Math.PI * 11;
      const radiusAtY = 5 + t * 141;
      const y = -160 + t * 288;
      points.push({
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        radius: 2.0,
        kind: "ribbon",
        color: i % 3 === 0 ? "#a7f3d0" : "#fbbf24",
        phase: i * 0.25,
      });
    }

    // 3. Glowing festive ornaments distributed around the boughs
    const ornamentPalette = ["#f43f5e", "#fbbf24", "#34d399", "#38bdf8", "#ffffff"];
    const ornamentCount = 46;
    for (let i = 0; i < ornamentCount; i++) {
      const t = 0.14 + (i / ornamentCount) * 0.82;
      const theta = i * 2.55;
      const radiusAtY = t * 140;
      const y = -164 + t * 294;
      points.push({
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        radius: 4.1 + (i % 2) * 0.9,
        kind: "ornament",
        color: ornamentPalette[i % ornamentPalette.length],
        phase: i * 0.9,
      });
    }

    // 4. Sturdy trunk base
    for (let row = 0; row < 6; row++) {
      const y = 134 + row * 8;
      for (let a = 0; a < 10; a++) {
        const theta = (a / 10) * Math.PI * 2;
        points.push({
          x: Math.cos(theta) * 15,
          y,
          z: Math.sin(theta) * 15,
          radius: 2.7,
          kind: "trunk",
          color: row % 2 === 0 ? "#78350f" : "#92400e",
          phase: row + a,
        });
      }
    }

    let angle = 0;
    let speedBoost = 0;
    let hovering = false;
    let rafId = 0;
    let frame = 0;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const onEnter = () => {
      hovering = true;
    };
    const onLeave = () => {
      hovering = false;
    };
    const onClick = () => {
      speedBoost = 0.085;
    };

    canvas.addEventListener("mouseenter", onEnter);
    canvas.addEventListener("mouseleave", onLeave);
    canvas.addEventListener("click", onClick);

    const drawStar = (cx: number, cy: number, outerR: number, innerR: number, rot: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = "#fbbf24";
      ctx.shadowColor = "rgba(251, 191, 36, 0.9)";
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.restore();
    };

    const render = () => {
      frame++;
      if (!reduced) {
        const baseSpeed = hovering ? 0.022 : 0.011;
        angle += baseSpeed + speedBoost;
        speedBoost *= 0.94;
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2 + 12;
      const fov = 440;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const isDark = themeRef.current === "dark";

      // Subtle green ambient base glow & shadow
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy + 178, 108, 18, 0, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? "rgba(16, 185, 129, 0.14)" : "rgba(5, 150, 105, 0.10)";
      ctx.fill();
      ctx.restore();

      const projected = points.map((p) => {
        const rx = p.x * cos - p.z * sin;
        const rz = p.x * sin + p.z * cos;
        const scale = fov / (fov + rz + 170);
        return {
          px: cx + rx * scale,
          py: cy + p.y * scale,
          depth: rz,
          scale,
          p,
        };
      });

      projected.sort((a, b) => b.depth - a.depth);

      for (let i = 0; i < projected.length; i++) {
        const { px, py, scale, depth, p } = projected[i];
        const depthAlpha = Math.max(0.28, Math.min(1, 0.7 - depth / 280));
        const r = p.radius * scale;

        ctx.save();
        if (p.kind === "ornament") {
          const twinkle = 0.72 + 0.28 * Math.sin(frame * 0.08 + p.phase);
          ctx.globalAlpha = depthAlpha * twinkle;
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = depth < 0 ? 11 : 4;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "ribbon") {
          ctx.globalAlpha = depthAlpha * 0.85;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = depthAlpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Larger golden star topper projected at apex
      const starScale = fov / (fov + 170);
      const starY = cy - 178 * starScale;
      const starSpin = Math.sin(angle) * 0.25;
      drawStar(cx, starY, 16, 6.8, starSpin);

      if (!reduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mouseenter", onEnter);
      canvas.removeEventListener("mouseleave", onLeave);
      canvas.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <div className="relative flex flex-col items-center justify-center select-none w-full max-w-[420px]">
      <canvas
        ref={canvasRef}
        width={420}
        height={460}
        title="Click or hover to spin the tree"
        aria-label="Rotating 3D Christmas Tree"
        className="cursor-pointer w-full h-auto"
      />
    </div>
  );
}

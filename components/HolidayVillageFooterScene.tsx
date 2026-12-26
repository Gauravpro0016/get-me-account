"use client";

import React, { useEffect, useRef } from "react";
import { useTheme } from "@/lib/theme-context";

interface FallingGift {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  boxColor: string;
  ribbonColor: string;
  settled: boolean;
  settledAlpha: number;
  groundY: number;
  parachute: boolean;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

const GIFT_PALETTES = [
  { box: "#ef4444", ribbon: "#fde047" },
  { box: "#10b981", ribbon: "#ffffff" },
  { box: "#f59e0b", ribbon: "#dc2626" },
  { box: "#38bdf8", ribbon: "#fde047" },
];

export function HolidayVillageFooterScene() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = container.clientWidth || window.innerWidth;
    let height = 190;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || window.innerWidth;
      height = window.innerWidth < 640 ? 165 : 195;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);
    window.addEventListener("resize", resize);

    const getSnowGroundY = (x: number, h: number) => {
      return (
        h -
        30 -
        Math.sin(x * 0.0045 + 0.6) * 7 -
        Math.cos(x * 0.011) * 3.5
      );
    };

    const gifts: FallingGift[] = [];
    const smoke: SmokePuff[] = [];

    let sleighX = -140;
    let dropCooldown = 45;
    let frame = 0;
    let rafId = 0;

    const spawnGift = (gx: number, gy: number) => {
      const palette = GIFT_PALETTES[Math.floor(Math.random() * GIFT_PALETTES.length)];
      gifts.push({
        x: gx,
        y: gy,
        vx: (Math.random() - 0.5) * 0.45 + 0.25,
        vy: 0.9 + Math.random() * 0.45,
        size: 8 + Math.random() * 4,
        rot: (Math.random() - 0.5) * 0.25,
        vRot: (Math.random() - 0.5) * 0.025,
        boxColor: palette.box,
        ribbonColor: palette.ribbon,
        settled: false,
        settledAlpha: 1,
        groundY: getSnowGroundY(gx, height) - 4,
        parachute: Math.random() > 0.35,
      });
      if (gifts.length > 28) gifts.shift();
    };

    const drawPineTree = (tx: number, baseY: number, treeH: number, isDark: boolean) => {
      const trunkW = Math.max(3.5, treeH * 0.085);
      const trunkH = treeH * 0.14;
      ctx.fillStyle = isDark ? "#451a03" : "#78350f";
      ctx.fillRect(tx - trunkW / 2, baseY - trunkH, trunkW, trunkH + 2);

      const tiers = 3;
      const tierColors = isDark
        ? ["#064e3b", "#065f46", "#047857"]
        : ["#065f46", "#047857", "#059669"];

      for (let t = 0; t < tiers; t++) {
        const bottom = baseY - trunkH - t * (treeH * 0.22);
        const top = bottom - treeH * (0.42 - t * 0.05);
        const halfW = treeH * (0.36 - t * 0.07);

        ctx.beginPath();
        ctx.moveTo(tx, top);
        ctx.lineTo(tx - halfW, bottom);
        ctx.lineTo(tx + halfW, bottom);
        ctx.closePath();
        ctx.fillStyle = tierColors[t];
        ctx.fill();

        // Crisp snow trim on bough tips
        ctx.beginPath();
        ctx.moveTo(tx, top);
        ctx.lineTo(tx - halfW * 0.45, top + (bottom - top) * 0.4);
        ctx.quadraticCurveTo(tx, top + (bottom - top) * 0.28, tx + halfW * 0.45, top + (bottom - top) * 0.4);
        ctx.closePath();
        ctx.fillStyle = isDark ? "rgba(236, 253, 245, 0.85)" : "rgba(255, 255, 255, 0.92)";
        ctx.fill();
      }
    };

    const drawCottage = (
      hx: number,
      baseY: number,
      w: number,
      h: number,
      isDark: boolean,
      chimneySide: "left" | "right"
    ) => {
      const x = hx - w / 2;
      const wallTop = baseY - h;
      const roofPeak = wallTop - h * 0.56;
      const chimneyX = chimneySide === "right" ? x + w * 0.72 : x + w * 0.16;
      const chimneyTop = wallTop - h * 0.46;

      // Chimney
      ctx.fillStyle = isDark ? "#334155" : "#64748b";
      ctx.fillRect(chimneyX, chimneyTop, w * 0.13, h * 0.46);
      ctx.fillStyle = isDark ? "#e2e8f0" : "#ffffff";
      ctx.fillRect(chimneyX - 1.5, chimneyTop - 2, w * 0.13 + 3, 3.5);

      // Emit gentle chimney smoke every few frames
      if (!reduced && frame % 16 === 0) {
        smoke.push({
          x: chimneyX + w * 0.065,
          y: chimneyTop - 3,
          vx: 0.18 + Math.random() * 0.18,
          vy: -0.35 - Math.random() * 0.2,
          r: 2.2 + Math.random() * 1.8,
          alpha: isDark ? 0.32 : 0.22,
        });
        if (smoke.length > 36) smoke.shift();
      }

      // House walls
      ctx.fillStyle = isDark ? "#13231c" : "#f1f5f9";
      ctx.strokeStyle = isDark ? "rgba(16, 185, 129, 0.22)" : "rgba(15, 23, 42, 0.14)";
      ctx.lineWidth = 1;
      ctx.fillRect(x, wallTop, w, h);
      ctx.strokeRect(x, wallTop, w, h);

      // Cozy Door
      const doorW = w * 0.22;
      const doorH = h * 0.48;
      ctx.fillStyle = "#78350f";
      ctx.fillRect(hx - doorW / 2, baseY - doorH, doorW, doorH);
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(hx + doorW * 0.25, baseY - doorH * 0.45, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Warm lit windows
      const winSize = Math.max(6, w * 0.16);
      const winY = wallTop + h * 0.26;
      const winOffsets = [-w * 0.29, w * 0.29 - winSize];
      for (const ox of winOffsets) {
        const wx = hx + ox;
        ctx.save();
        ctx.fillStyle = "#fbbf24";
        if (isDark) {
          ctx.shadowColor = "rgba(251, 191, 36, 0.85)";
          ctx.shadowBlur = 10;
        }
        ctx.fillRect(wx, winY, winSize, winSize);
        ctx.restore();
        // Window frame crossbars
        ctx.strokeStyle = isDark ? "#78350f" : "#64748b";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(wx + winSize / 2, winY);
        ctx.lineTo(wx + winSize / 2, winY + winSize);
        ctx.moveTo(wx, winY + winSize / 2);
        ctx.lineTo(wx + winSize, winY + winSize / 2);
        ctx.stroke();
      }

      // Pitched Roof + Snow Layer
      ctx.beginPath();
      ctx.moveTo(hx, roofPeak);
      ctx.lineTo(x - 6, wallTop + 3);
      ctx.lineTo(x + w + 6, wallTop + 3);
      ctx.closePath();
      ctx.fillStyle = isDark ? "#064e3b" : "#1e293b";
      ctx.fill();

      // Crisp thick snow cap along roof slopes
      ctx.beginPath();
      ctx.moveTo(hx, roofPeak - 1.5);
      ctx.lineTo(x - 7, wallTop + 2);
      ctx.lineTo(x - 4, wallTop + 6);
      ctx.lineTo(hx, roofPeak + 4);
      ctx.lineTo(x + w + 4, wallTop + 6);
      ctx.lineTo(x + w + 7, wallTop + 2);
      ctx.closePath();
      ctx.fillStyle = isDark ? "#ecfdf5" : "#ffffff";
      ctx.fill();
    };

    const drawSantaSleigh = (sx: number, sy: number, isDark: boolean) => {
      ctx.save();
      ctx.translate(sx, sy);

      // Reindeer (lead + rear) prancing ahead of sleigh
      const reindeerOffsets = [56, 86];
      const gallop = Math.sin(frame * 0.22);

      // Reins line from sleigh to reindeer
      ctx.strokeStyle = isDark ? "rgba(253, 224, 71, 0.55)" : "rgba(180, 83, 9, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, -6);
      ctx.lineTo(86, -8 + gallop * 1.5);
      ctx.stroke();

      reindeerOffsets.forEach((rx, idx) => {
        const legSwing = Math.sin(frame * 0.24 + idx * 1.4) * 3.5;
        const bob = Math.cos(frame * 0.24 + idx * 1.4) * 1.8;
        ctx.save();
        ctx.translate(rx, bob);

        // Body
        ctx.fillStyle = "#92400e";
        ctx.beginPath();
        ctx.ellipse(0, -4, 9, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Neck & head
        ctx.beginPath();
        ctx.moveTo(5, -6);
        ctx.lineTo(10, -14);
        ctx.lineTo(14, -12);
        ctx.lineTo(10, -4);
        ctx.closePath();
        ctx.fill();

        // Antlers
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(9, -14);
        ctx.lineTo(7, -20);
        ctx.moveTo(8, -17);
        ctx.lineTo(11, -19);
        ctx.stroke();

        // Prancing legs
        ctx.strokeStyle = "#78350f";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-5, -1);
        ctx.lineTo(-7 - legSwing, 6);
        ctx.moveTo(5, -1);
        ctx.lineTo(7 + legSwing, 6);
        ctx.stroke();

        // Rudolph glowing red nose on front reindeer
        if (idx === 1) {
          ctx.save();
          ctx.fillStyle = "#ef4444";
          ctx.shadowColor = "#ef4444";
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(14.5, -12, 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      });

      // Golden Sleigh Runners
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-24, 7);
      ctx.lineTo(16, 7);
      ctx.quadraticCurveTo(23, 7, 24, 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, 3);
      ctx.lineTo(-16, 7);
      ctx.moveTo(8, 3);
      ctx.lineTo(8, 7);
      ctx.stroke();

      // Green & Red Gift Sack on back of sleigh
      ctx.fillStyle = "#059669";
      ctx.beginPath();
      ctx.arc(-13, -7, 7, 0, Math.PI * 2);
      ctx.fill();

      // Santa Torso & Head
      ctx.fillStyle = "#dc2626";
      ctx.beginPath();
      ctx.arc(-2, -9, 6.5, 0, Math.PI * 2);
      ctx.fill();
      // Head
      ctx.fillStyle = "#fed7aa";
      ctx.beginPath();
      ctx.arc(0, -17, 4, 0, Math.PI * 2);
      ctx.fill();
      // Beard
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(1.5, -15, 3, 0, Math.PI);
      ctx.fill();
      // Santa Hat
      ctx.fillStyle = "#dc2626";
      ctx.beginPath();
      ctx.moveTo(-4, -19);
      ctx.lineTo(1, -26);
      ctx.lineTo(4, -19);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-4.5, -19.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-4, -20, 8, 2.2);

      // Sleigh Body
      ctx.fillStyle = "#dc2626";
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.lineTo(-18, 4);
      ctx.lineTo(15, 4);
      ctx.quadraticCurveTo(21, -2, 16, -7);
      ctx.lineTo(4, -7);
      ctx.lineTo(-2, -3);
      ctx.lineTo(-16, -6);
      ctx.closePath();
      ctx.fill();

      // Gold Sleigh Trim
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.restore();
    };

    const drawGift = (g: FallingGift) => {
      ctx.save();
      ctx.globalAlpha = g.settled ? g.settledAlpha : 1;
      ctx.translate(g.x, g.y);
      ctx.rotate(g.rot);

      // Optional tiny parachute while airborne
      if (!g.settled && g.parachute) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-g.size * 0.45, -g.size * 0.4);
        ctx.lineTo(-g.size * 0.85, -g.size * 1.2);
        ctx.moveTo(g.size * 0.45, -g.size * 0.4);
        ctx.lineTo(g.size * 0.85, -g.size * 1.2);
        ctx.stroke();

        ctx.fillStyle = "rgba(236, 253, 245, 0.85)";
        ctx.beginPath();
        ctx.arc(0, -g.size * 1.2, g.size * 0.85, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
      }

      const half = g.size / 2;
      ctx.fillStyle = g.boxColor;
      ctx.fillRect(-half, -half, g.size, g.size);

      // Cross ribbon
      ctx.fillStyle = g.ribbonColor;
      ctx.fillRect(-1.2, -half, 2.4, g.size);
      ctx.fillRect(-half, -1.2, g.size, 2.4);

      ctx.restore();
    };

    const render = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);
      const isDark = themeRef.current === "dark";

      // 1. Subtle crescent moon & soft sky glow on top left/right
      ctx.save();
      const moonX = Math.max(70, width * 0.12);
      const moonY = 38;
      ctx.fillStyle = isDark ? "rgba(254, 243, 199, 0.85)" : "rgba(245, 158, 11, 0.28)";
      ctx.beginPath();
      ctx.arc(moonX, moonY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isDark ? "#060b09" : "#f8fbf9";
      ctx.beginPath();
      ctx.arc(moonX + 5, moonY - 2, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. Back snow ridge
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width + 20; x += 20) {
        const y = height - 42 - Math.sin(x * 0.0038 + 2.1) * 9;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = isDark ? "#0b1a14" : "#e6f4ec";
      ctx.fill();

      // 3. Background trees along ridge
      const treeSpecs = [
        { p: 0.05, h: 48 },
        { p: 0.11, h: 64 },
        { p: 0.24, h: 52 },
        { p: 0.31, h: 72 },
        { p: 0.44, h: 56 },
        { p: 0.52, h: 44 },
        { p: 0.66, h: 68 },
        { p: 0.72, h: 50 },
        { p: 0.86, h: 62 },
        { p: 0.94, h: 48 },
      ];

      for (const t of treeSpecs) {
        const tx = width * t.p;
        drawPineTree(tx, getSnowGroundY(tx, height) + 3, t.h, isDark);
      }

      // 4. Smoke puffs behind/above roofs
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.x += p.vx;
        p.y += p.vy;
        p.r += 0.04;
        p.alpha -= 0.004;
        if (p.alpha <= 0) {
          smoke.splice(i, 1);
          continue;
        }
        ctx.fillStyle = isDark
          ? `rgba(226, 232, 240, ${p.alpha})`
          : `rgba(148, 163, 184, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Small Cozy Houses on the snowy ground
      const houses = width < 640
        ? [
            { p: 0.2, w: 46, h: 32, ch: "right" as const },
            { p: 0.76, w: 54, h: 36, ch: "left" as const },
          ]
        : [
            { p: 0.18, w: 52, h: 35, ch: "right" as const },
            { p: 0.58, w: 62, h: 40, ch: "left" as const },
            { p: 0.81, w: 48, h: 32, ch: "right" as const },
          ];

      for (const h of houses) {
        const hx = width * h.p;
        drawCottage(hx, getSnowGroundY(hx, height) + 2, h.w, h.h, isDark, h.ch);
      }

      // 6. Advance Santa Sleigh & Drop Gifts
      if (reduced) {
        drawSantaSleigh(width * 0.45, 52, isDark);
      } else {
        sleighX += width < 640 ? 1.45 : 1.9;
        if (sleighX > width + 140) {
          sleighX = -150;
        }
        const sleighY = 48 + Math.sin(sleighX * 0.012) * 11;

        dropCooldown--;
        if (dropCooldown <= 0 && sleighX > 30 && sleighX < width - 30) {
          spawnGift(sleighX - 10, sleighY + 6);
          dropCooldown = width < 640 ? 52 : 42;
        }

        drawSantaSleigh(sleighX, sleighY, isDark);
      }

      // 7. Foreground Snow Ground
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width + 16; x += 16) {
        ctx.lineTo(x, getSnowGroundY(x, height));
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = isDark ? "#e2f5ea" : "#ffffff";
      ctx.fill();

      // Subtle emerald-snow ground border line
      ctx.strokeStyle = isDark ? "rgba(16, 185, 129, 0.25)" : "rgba(5, 150, 105, 0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= width + 16; x += 16) {
        const gy = getSnowGroundY(x, height);
        if (x === 0) ctx.moveTo(x, gy);
        else ctx.lineTo(x, gy);
      }
      ctx.stroke();

      // 8. Falling Gifts -> land cleanly on snow ground & fade softly
      for (let i = gifts.length - 1; i >= 0; i--) {
        const g = gifts[i];
        if (!g.settled) {
          g.x += g.vx + Math.sin(frame * 0.06 + i) * 0.25;
          g.y += g.vy;
          g.rot += g.vRot;
          g.groundY = getSnowGroundY(g.x, height) - g.size * 0.45;
          if (g.y >= g.groundY) {
            g.y = g.groundY;
            g.settled = true;
            g.rot = 0;
          }
        } else {
          g.settledAlpha -= 0.0055;
          if (g.settledAlpha <= 0) {
            gifts.splice(i, 1);
            continue;
          }
        }
        drawGift(g);
      }

      if (!reduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    const handleCanvasClick = (e: MouseEvent) => {
      if (reduced) return;
      const rect = canvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      spawnGift(clickX, Math.min(clickY, height - 60));
    };

    canvas.addEventListener("click", handleCanvasClick);
    render();

    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("click", handleCanvasClick);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative z-10 w-full overflow-hidden bg-[#f8fbf9] dark:bg-[#060b09] pt-2 select-none"
      aria-label="Holiday village with Santa sleigh dropping gifts over snowy houses and pine trees"
    >
      <canvas
        ref={canvasRef}
        title="Click to drop a festive gift box"
        className="block w-full cursor-pointer"
      />
    </div>
  );
}

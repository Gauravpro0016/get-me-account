import { NextResponse } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";

export const dynamic = "force-dynamic";

export const FAVICON_STORAGE_KEY = "trinitymart_site_favicon";

const DEFAULT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#g)"/>
  <path d="M20 20h24v6H35v20h-6V26h-9z" fill="#ffffff"/>
</svg>`;

export async function GET() {
  try {
    const saved = await mongoStore.get<string>(FAVICON_STORAGE_KEY);
    if (saved && typeof saved === "string") {
      const trimmed = saved.trim();

      // Handle base64 data URI uploaded from Admin
      if (trimmed.startsWith("data:image/")) {
        const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (match) {
          const mime = match[1];
          const buffer = Buffer.from(match[2], "base64");
          return new NextResponse(buffer, {
            status: 200,
            headers: {
              "Content-Type": mime,
              "Cache-Control": "no-store, must-revalidate",
            },
          });
        }
      }

      // Handle external image URL
      if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
        try {
          const upstream = await fetch(trimmed, {
            signal: AbortSignal.timeout(4000),
          });
          if (upstream.ok) {
            const contentType = upstream.headers.get("content-type") || "image/png";
            const arr = await upstream.arrayBuffer();
            return new NextResponse(Buffer.from(arr), {
              status: 200,
              headers: {
                "Content-Type": contentType,
                "Cache-Control": "no-store, must-revalidate",
              },
            });
          }
        } catch {}
      }
    }
  } catch {}

  return new NextResponse(DEFAULT_SVG, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "no-store, must-revalidate",
    },
  });
}

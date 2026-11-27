import { NextResponse } from "next/server";
import { getTurnstileSiteKey, isTurnstileServerEnabled } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export async function GET() {
  const turnstileEnabled = isTurnstileServerEnabled();
  const turnstileSiteKey = turnstileEnabled ? getTurnstileSiteKey() || "" : "";

  return NextResponse.json(
    {
      turnstileSiteKey,
      turnstileEnabled,
    },
    {
      headers: {
        "Cache-Control": "no-store, must-revalidate",
      },
    }
  );
}

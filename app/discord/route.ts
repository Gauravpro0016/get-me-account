import { NextResponse } from "next/server";
import { getDiscordInviteLink } from "@/lib/discord";

export const dynamic = "force-dynamic";

export async function GET() {
  const target = await getDiscordInviteLink();
  return NextResponse.redirect(target, 307);
}

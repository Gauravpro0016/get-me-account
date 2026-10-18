import { NextResponse } from "next/server";
import { getMaintenanceConfig } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const config = await getMaintenanceConfig();
    return NextResponse.json(
      {
        maintenance: config.enabled,
        reason: config.reason || "Store Maintenance",
        updatedAt: config.updatedAt,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3, stale-while-revalidate=5",
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        maintenance: false,
        reason: "Normal operations",
      },
      { status: 200 }
    );
  }
}

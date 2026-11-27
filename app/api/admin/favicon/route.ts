import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { mongoStore } from "@/lib/mongodb-store";
import { FAVICON_STORAGE_KEY } from "@/app/api/favicon/route";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const faviconUrl = await mongoStore.get<string>(FAVICON_STORAGE_KEY);
    return NextResponse.json({
      success: true,
      faviconUrl: faviconUrl || "",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load favicon setting" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const raw = typeof body.faviconUrl === "string" ? body.faviconUrl.trim() : "";

    if (!raw) {
      await mongoStore.del(FAVICON_STORAGE_KEY);
      return NextResponse.json({
        success: true,
        faviconUrl: "",
        message: "Website favicon reset to default.",
      });
    }

    const isValid =
      raw.startsWith("data:image/") ||
      raw.startsWith("https://") ||
      raw.startsWith("http://");

    if (!isValid) {
      return NextResponse.json(
        { error: "Please upload an image file or enter a valid http(s) URL." },
        { status: 400 }
      );
    }

    if (raw.length > 900_000) {
      return NextResponse.json(
        { error: "Favicon image is too large. Please upload an icon smaller than 650 KB." },
        { status: 400 }
      );
    }

    await mongoStore.set(FAVICON_STORAGE_KEY, raw);

    return NextResponse.json({
      success: true,
      faviconUrl: raw,
      message: "Website favicon updated! Refresh or reopen tab to see it everywhere.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save website favicon" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await mongoStore.del(FAVICON_STORAGE_KEY);
    return NextResponse.json({
      success: true,
      faviconUrl: "",
      message: "Website favicon reset to default.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to reset favicon" },
      { status: 500 }
    );
  }
}

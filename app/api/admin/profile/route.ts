import { NextRequest, NextResponse } from "next/server";
import { getAdminProfilePic, setAdminProfilePic } from "@/lib/fulfillment";

export const dynamic = "force-dynamic";

import { verifyAdminAuth } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const profilePic = await getAdminProfilePic();
    return NextResponse.json({
      success: true,
      profilePic: profilePic || "/admin-profile.jpg",
    });
  } catch (error) {
    console.error("Failed to get admin profile pic:", error);
    return NextResponse.json(
      { error: "Failed to get profile pic" },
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
    const profilePic = typeof body.profilePic === "string" ? body.profilePic.trim() : "";

    await setAdminProfilePic(profilePic);

    return NextResponse.json({
      success: true,
      profilePic: profilePic || "/admin-profile.jpg",
      message: "Admin profile picture updated successfully",
    });
  } catch (error) {
    console.error("Failed to update admin profile pic:", error);
    return NextResponse.json(
      { error: "Failed to update profile pic" },
      { status: 500 }
    );
  }
}

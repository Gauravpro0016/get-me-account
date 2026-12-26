import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAuth } from "@/lib/admin-auth";
import {
  ADMIN_EMAIL_TEMPLATE_KEY,
  DEFAULT_EMAIL_TEMPLATE,
  getAdminEmailTemplateConfig,
  mongoStore,
  setAdminEmailTemplateConfig,
} from "@/lib/fulfillment";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const template = await getAdminEmailTemplateConfig();
  return NextResponse.json({ success: true, template, defaults: DEFAULT_EMAIL_TEMPLATE });
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const template = await setAdminEmailTemplateConfig(body);
    return NextResponse.json({
      success: true,
      template,
      message: "Custom email template saved to database.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save email template" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await mongoStore.del(ADMIN_EMAIL_TEMPLATE_KEY).catch(() => {});
  return NextResponse.json({
    success: true,
    template: DEFAULT_EMAIL_TEMPLATE,
    message: "Custom email format reset to defaults.",
  });
}

import { NextRequest, NextResponse } from "next/server";
import { markEmailOpened, getAllOrders, getAdminProfilePic } from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { escapeHtml, sanitizeText } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawOrderId = searchParams.get("orderId");
  const cleanOrderId = sanitizeText(rawOrderId, 80);

  let orderData = null;
  if (cleanOrderId) {
    const userAgent = req.headers.get("user-agent") || undefined;
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      undefined;

    try {
      orderData = await markEmailOpened(cleanOrderId, {
        userAgent,
        ip,
        manual: true,
      });
    } catch (err) {
      console.warn("Error marking receipt confirmed:", err);
    }

    if (!orderData) {
      const history = await getAllOrders();
      orderData = history.find((o) => o.orderId === cleanOrderId) || null;
    }
  }

  const rawProfilePic = (await getAdminProfilePic()) || "/admin-profile.jpg";
  const profilePic = rawProfilePic.startsWith("http://") || rawProfilePic.startsWith("https://") || rawProfilePic.startsWith("data:image/") || rawProfilePic.startsWith("/")
    ? rawProfilePic
    : "/admin-profile.jpg";

  const safeOrderId = escapeHtml(cleanOrderId || "N/A");
  const safeTitle = escapeHtml((orderData as any)?.productName || APP_CONFIG.productName || "Trinitymart Digital Asset");
  const safeAmount = escapeHtml(String(orderData?.amount || APP_CONFIG.price));
  const safeUtr = escapeHtml(orderData?.utr || "CONFIRMED_GATEWAY_TX");
  const safeEmail = orderData?.email ? escapeHtml(orderData.email) : "";

  const discordUrl = escapeHtml(
    process.env.DISCORD_LINK ||
      process.env.NEXT_PUBLIC_DISCORD_LINK ||
      (APP_CONFIG.discordLink?.startsWith("http") ? APP_CONFIG.discordLink : "/discord")
  );

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: https:; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline';" />
  <title>Official Invoice &amp; Delivery Receipt &mdash; Trinitymart</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: linear-gradient(135deg, #070913 0%, #101528 50%, #0b0d1b 100%);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      color: #ffffff;
    }
    .card {
      background: rgba(18, 23, 38, 0.85);
      backdrop-filter: blur(24px);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 24px;
      width: 100%;
      max-width: 480px;
      padding: 36px 28px;
      text-align: center;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(99, 102, 241, 0.15);
    }
    .avatar-wrapper {
      position: relative;
      display: inline-block;
      margin-bottom: 20px;
    }
    .avatar-img {
      width: 90px;
      height: 90px;
      border-radius: 50%;
      object-fit: cover;
      border: 3px solid #6366f1;
      box-shadow: 0 0 25px rgba(99, 102, 241, 0.5);
      background: #0f172a;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(34, 197, 94, 0.15);
      border: 1px solid rgba(34, 197, 94, 0.4);
      color: #4ade80;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      padding: 4px 12px;
      border-radius: 100px;
      margin-bottom: 16px;
    }
    h1 {
      font-size: 24px;
      font-weight: 800;
      margin-bottom: 8px;
      letter-spacing: -0.5px;
      background: linear-gradient(135deg, #ffffff 0%, #cbd5e1 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    p.subtitle {
      font-size: 14px;
      color: #94a3b8;
      line-height: 1.5;
      margin-bottom: 24px;
    }
    .info-box {
      background: rgba(15, 23, 42, 0.7);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 16px;
      padding: 18px 20px;
      margin-bottom: 24px;
      text-align: left;
    }
    .info-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      padding-bottom: 12px;
      margin-bottom: 12px;
    }
    .info-title {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #818cf8;
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 600;
      color: #34d399;
      background: rgba(52, 211, 153, 0.15);
      padding: 2px 8px;
      border-radius: 6px;
    }
    .status-dot {
      width: 6px;
      height: 6px;
      background: #34d399;
      border-radius: 50%;
      animation: pulse 2s infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(0.85); }
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
      font-size: 13px;
    }
    .info-row:last-child {
      margin-bottom: 0;
    }
    .info-label {
      color: #64748b;
      font-size: 12px;
    }
    .info-val {
      color: #e2e8f0;
      font-weight: 600;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .btn-gradient {
      display: block;
      width: 100%;
      background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
      color: #ffffff;
      text-decoration: none;
      font-size: 14px;
      font-weight: 700;
      padding: 14px 24px;
      border-radius: 12px;
      border: none;
      box-shadow: 0 4px 15px rgba(99, 102, 241, 0.4);
      transition: all 0.2s ease;
      cursor: pointer;
      margin-bottom: 12px;
    }
    .btn-gradient:hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 20px rgba(99, 102, 241, 0.6);
    }
    .btn-secondary {
      display: block;
      width: 100%;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.1);
      color: #cbd5e1;
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      padding: 12px 20px;
      border-radius: 12px;
      transition: all 0.2s ease;
      cursor: pointer;
      margin-bottom: 8px;
    }
    .btn-secondary:hover {
      background: rgba(255, 255, 255, 0.12);
    }
    .footer-text {
      margin-top: 24px;
      font-size: 11px;
      color: rgba(255, 255, 255, 0.4);
    }
    @media (max-width: 480px) {
      body { padding: 12px; }
      .card { padding: 28px 18px; border-radius: 20px; }
      h1 { font-size: 22px; }
      p.subtitle { font-size: 13px; margin-bottom: 18px; }
      .info-box { padding: 14px 14px; margin-bottom: 18px; }
      .info-row { font-size: 12px; }
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="avatar-wrapper">
      <img src="${escapeHtml(profilePic)}" class="avatar-img" alt="Trinitymart Admin" />
    </div>

    <div>
      <span class="badge">🛡️ Verified Trinitymart Dispatcher</span>
    </div>

    <h1>Official Invoice &amp; Delivery Verified</h1>
    <p class="subtitle">
      Thank you for choosing Trinitymart! Your delivery receipt is logged and full replacement warranty is active.
    </p>

    <div class="info-box">
      <div class="info-header">
        <span class="info-title">📄 Official Invoice Summary</span>
        <span class="status-pill"><span class="status-dot"></span> Paid &amp; Delivered</span>
      </div>

      <div class="info-row">
        <span class="info-label">Invoice / Order ID</span>
        <span class="info-val" style="color: #38bdf8;">${safeOrderId}</span>
      </div>

      <div class="info-row">
        <span class="info-label">Product Name</span>
        <span class="info-val" style="font-family: inherit;">${safeTitle}</span>
      </div>

      ${safeEmail ? `
      <div class="info-row">
        <span class="info-label">Customer Email</span>
        <span class="info-val" style="font-family: inherit;">${safeEmail}</span>
      </div>` : ""}

      <div class="info-row">
        <span class="info-label">Transaction Reference</span>
        <span class="info-val">${safeUtr}</span>
      </div>

      <div class="info-row">
        <span class="info-label">Amount Paid</span>
        <span class="info-val" style="color: #34d399; font-size: 15px;">₹${safeAmount}</span>
      </div>

      <div class="info-row">
        <span class="info-label">Warranty Status</span>
        <span class="info-val" style="color: #34d399; font-family: inherit;">Lifetime Replacement Active</span>
      </div>

      <div class="info-row">
        <span class="info-label">Verification Time</span>
        <span class="info-val" style="font-size: 11px;">Verified Order Record</span>
      </div>
    </div>

    <button onclick="window.print()" class="btn-gradient">
      🖨️ Print / Save Official Invoice
    </button>

    <a href="${discordUrl}" target="_blank" class="btn-secondary">
      💬 Join 24/7 Discord Support
    </a>

    <a href="/" class="btn-secondary">
      Return to Storefront
    </a>

    <p class="footer-text">
      Trinitymart &bull; Automated Dispatch &bull; 24/7 Customer Support
    </p>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'self'; img-src 'self' data: https:; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline';",
    },
  });
}

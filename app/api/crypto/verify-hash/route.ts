import { NextRequest, NextResponse } from "next/server";
import {
  fulfillOrder,
  getOrder,
  getFulfilledCredentials,
  isAlreadySent,
  mongoStore,
} from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { checkRateLimit } from "@/lib/rate-limit";

export const maxDuration = 45;

/**
 * Validates whether a string matches common blockchain transaction hash patterns:
 * - EVM (Ethereum, Polygon, BSC, Arbitrum, Base, Optimism): 0x followed by 64 hex characters
 * - Bitcoin, Litecoin, Tron: 64 hex characters
 * - Solana: Base58 string between 64 and 88 characters
 */
function isValidBlockchainTxHash(hash: string): boolean {
  if (!hash || typeof hash !== "string") return false;
  const clean = hash.trim();

  // EVM hash (0x + 64 hex chars = 66 chars)
  const isEvm = /^0x[a-fA-F0-9]{64}$/.test(clean);
  if (isEvm) return true;

  // BTC / LTC / TRX / Monero (64 hex characters)
  const isHex64 = /^[a-fA-F0-9]{64}$/.test(clean);
  if (isHex64) return true;

  // Solana (Base58, typically 87-88 chars, at least 64 chars)
  const isSolana = /^[1-9A-HJ-NP-za-km-z]{64,88}$/.test(clean);
  if (isSolana) return true;

  return false;
}

export async function POST(req: NextRequest) {
  try {
    // 0. Maintenance Mode Check
    if (await isStorefrontOffline()) {
      return NextResponse.json(
        { error: "Storefront is currently offline for maintenance. Please try again later." },
        { status: 503 }
      );
    }

    // Rate Limiting: Max 10 attempts per minute per IP
    const rateCheck = await checkRateLimit(req, {
      prefix: "verify-hash",
      limit: 10,
      windowSeconds: 60,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many verification requests. Please wait a minute before retrying." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));

    // Security check: Reject malicious XSS payloads immediately
    if (
      isSuspiciousPayload(body.orderId) ||
      isSuspiciousPayload(body.email) ||
      isSuspiciousPayload(body.txHash)
    ) {
      console.warn("[SECURITY] Blocked suspicious XSS payload in crypto verify-hash:", body);
      return NextResponse.json(
        { error: "Invalid request data. Script tags and HTML characters are prohibited." },
        { status: 400 }
      );
    }

    const orderId = typeof body.orderId === "string" ? sanitizeText(body.orderId.trim(), 80) : "";
    let email = typeof body.email === "string" ? sanitizeText(body.email.trim().toLowerCase(), 120) : "";
    const txHash = typeof body.txHash === "string" ? sanitizeText(body.txHash.trim(), 120) : "";

    if (!orderId) {
      return NextResponse.json({ error: "orderId is required" }, { status: 400 });
    }

    if (!txHash) {
      return NextResponse.json(
        { error: "Please enter your blockchain Transaction Hash (TxID)." },
        { status: 400 }
      );
    }

    // 1. Validate hash format
    if (!isValidBlockchainTxHash(txHash)) {
      return NextResponse.json(
        {
          error:
            "Invalid Transaction Hash format. Please enter a valid 66-character EVM (0x...), 64-character Bitcoin/TRX, or Solana TxID.",
        },
        { status: 400 }
      );
    }

    const cleanHash = txHash.toLowerCase();

    // 2. Prevent replay attacks & duplicate redemption
    try {
      const isClaimed = await mongoStore.sismember("used_crypto_hashes", cleanHash);
      if (isClaimed) {
        return NextResponse.json(
          {
            error: `This Transaction Hash (${txHash.slice(0, 10)}...) has already been claimed for another order. Duplicate redemptions are rejected.`,
          },
          { status: 400 }
        );
      }
    } catch (e) {
      console.warn("Redis used_crypto_hashes check error:", e);
    }

    // 3. Resolve order data & email
    const orderData = await getOrder(orderId);
    if (orderData?.email && email && orderData.email.toLowerCase() !== email.toLowerCase()) {
      return NextResponse.json(
        { error: "Email does not match the original email entered at checkout." },
        { status: 403 }
      );
    }
    if (orderData?.email) {
      email = orderData.email.trim().toLowerCase();
    }
    if (!email) {
      return NextResponse.json(
        { error: "No customer email associated with this order. Please specify your delivery email." },
        { status: 400 }
      );
    }

    // 4. Check if already fulfilled
    const alreadySent = await isAlreadySent(orderId);
    if (alreadySent) {
      const credentialsList = await getFulfilledCredentials(orderId);
      if (credentialsList && credentialsList.length > 0) {
        return NextResponse.json({
          success: true,
          already_sent: true,
          credential: credentialsList[0] || undefined,
          credentials: credentialsList,
          txHash,
        });
      }
    }

    // 5. Verify transaction with Atlos REST API strictly
    const atlosSecret = process.env.ATLOS_API_SECRET || "";
    const merchantId = process.env.ATLOS_MERCHANT_ID || process.env.NEXT_PUBLIC_ATLOS_MERCHANT_ID || "";
    let gatewayVerified = false;

    if (!atlosSecret) {
      console.error("[CRYPTO ERROR] ATLOS_API_SECRET is not configured. Automated verification cannot proceed without secret.");
      return NextResponse.json(
        {
          error:
            "Automated cryptocurrency verification is currently undergoing maintenance. Please reach out to support with your TxID to receive your order.",
        },
        { status: 503 }
      );
    }

    try {
      const atlosRes = await fetch("https://api.atlos.io/gateway/rest/Transaction/FindByHash", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ApiSecret: atlosSecret,
        },
        body: JSON.stringify({ MerchantId: merchantId, BlockchainHash: txHash }),
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });

      if (atlosRes.ok) {
        const atlosData = await atlosRes.json();
        const tx = atlosData?.Transaction || atlosData;

        // Strict verification:
        // Must be found, must match orderId, and must be completed (status 100)
        const isFound = Boolean(atlosData?.IsFound ?? atlosData?.isFound ?? atlosData?.Transaction);
        const txOrderId = tx?.OrderId || tx?.orderId || tx?.order_id;
        const txStatus = tx?.Status !== undefined ? tx.Status : tx?.status;
        const isCompleted =
          txStatus === 100 ||
          String(txStatus) === "100" ||
          txStatus === "COMPLETED" ||
          txStatus === "success";

        if (isFound && isCompleted) {
          // Strictly require transaction to be linked to this specific orderId
          if (txOrderId && txOrderId === orderId) {
            gatewayVerified = true;
          } else {
            console.warn(`[SECURITY] Tx ${txHash} has OrderId "${txOrderId}", expected "${orderId}"`);
          }
        }
      } else {
        console.warn("Atlos Transaction/FindByHash non-OK response:", atlosRes.status);
      }
    } catch (err) {
      console.warn("Atlos Transaction/FindByHash fetch error:", err);
    }

    if (!gatewayVerified) {
      return NextResponse.json(
        {
          error:
            "Transaction could not be verified on the blockchain. If you just sent the payment, please allow 30-60 seconds for block confirmation and try again.",
        },
        { status: 400 }
      );
    }

    // 6. Record transaction hash to prevent double usage
    try {
      await mongoStore.sadd("used_crypto_hashes", cleanHash);
    } catch (e) {
      console.warn("Failed to save to used_crypto_hashes in Redis:", e);
    }

    // 7. Fulfill order, claim credentials atomically, and send delivery email
    const result = await fulfillOrder({
      orderId,
      email,
      utr: `CRYPTO:${txHash}`,
      amount: orderData?.amount || APP_CONFIG.price,
      quantity: orderData?.quantity || 1,
      productId: orderData?.productId,
      productName: orderData?.productName,
      cartItems: orderData?.cartItems,
    });

    if (!result.success && result.error) {
      return NextResponse.json(
        { error: "Payment verified, but stock is currently low. Support has been notified." },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      credential: result.credential || undefined,
      credentials: result.credentials || (result.credential ? [result.credential] : []),
      txHash,
    });
  } catch (err) {
    console.error("Crypto verify-hash endpoint error:", err);
    return NextResponse.json(
      { error: "Internal server error while verifying cryptocurrency transaction hash." },
      { status: 500 }
    );
  }
}

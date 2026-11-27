import { NextRequest, NextResponse } from "next/server";
import {
  fulfillOrder,
  getOrder,
  getFulfilledCredentials,
  isAlreadySent,
  mongoStore,
  startBackgroundOrderWatcher,
  ORDERS_HISTORY_KEY,
  StoredOrder,
} from "@/lib/fulfillment";
import { APP_CONFIG } from "@/lib/config";
import { isStorefrontOffline } from "@/lib/maintenance";
import { isSuspiciousPayload, sanitizeText } from "@/lib/sanitize";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyWithAtlosGateway, probePublicBlockchainTx } from "@/lib/atlos";
import { extendStockLock } from "@/lib/stock-locks";

export const maxDuration = 45;

function isValidBlockchainTxHash(hash: string): boolean {
  if (!hash || typeof hash !== "string") return false;
  const clean = hash.trim();
  return (
    /^0x[a-fA-F0-9]{64}$/.test(clean) ||
    /^[a-fA-F0-9]{64}$/.test(clean) ||
    /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(clean)
  );
}

export async function POST(req: NextRequest) {
  try {
    if (await isStorefrontOffline()) {
      return NextResponse.json(
        { error: "Storefront is currently offline for maintenance. Please try again later." },
        { status: 503 }
      );
    }

    const rateCheck = await checkRateLimit(req, {
      prefix: "verify-hash",
      limit: 12,
      windowSeconds: 60,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many verification requests. Please wait a minute before retrying." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));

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

    // Check if already fulfilled by webhook or background poller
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

    // Query Atlos API authoritatively across Transaction/FindByHash and Transaction/List
    const atlosCheck = await verifyWithAtlosGateway({ orderId, txHash });

    if (atlosCheck.state === "confirmed") {
      try {
        await mongoStore.sadd("used_crypto_hashes", cleanHash);
      } catch (e) {
        console.warn("Failed to record used_crypto_hashes:", e);
      }

      const result = await fulfillOrder({
        orderId,
        email,
        utr: `CRYPTO:${atlosCheck.txid || txHash}`,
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
        txHash: atlosCheck.txid || txHash,
      });
    }

    if (atlosCheck.state === "mempool") {
      await extendStockLock(orderId, 600);
      startBackgroundOrderWatcher(orderId, email, "crypto");
      return NextResponse.json(
        {
          pendingVerification: true,
          status: "mempool_detected",
          message:
            "Transaction detected in mempool! Your stock is locked and credentials will auto-deliver to your email once block confirmations finish.",
        },
        { status: 202 }
      );
    }

    // If Atlos API is unreachable/missing secret, check live public blockchain explorers so valid TXs are attached cleanly
    if (atlosCheck.state === "unavailable") {
      const chainProbe = await probePublicBlockchainTx(txHash);
      if (!chainProbe.found) {
        return NextResponse.json(
          {
            error:
              "Transaction hash was not found on the blockchain yet. Please allow 30-60 seconds for network confirmation and try again.",
          },
          { status: 400 }
        );
      }

      await Promise.allSettled([
        extendStockLock(orderId, 900),
        mongoStore.hset(`order_meta:${orderId}`, {
          pendingTxHash: txHash,
          detectedChain: chainProbe.network || "On-Chain",
          txDetectedAt: new Date().toISOString(),
        }),
        (async () => {
          const history = (await mongoStore.get<StoredOrder[]>(ORDERS_HISTORY_KEY)) || [];
          const idx = history.findIndex((o) => o.orderId === orderId);
          if (idx !== -1) {
            history[idx].utr = `CRYPTO:${txHash}`;
            await mongoStore.set(ORDERS_HISTORY_KEY, history);
          }
        })(),
      ]);

      startBackgroundOrderWatcher(orderId, email, "crypto");

      return NextResponse.json(
        {
          pendingVerification: true,
          status: "pending_settlement",
          chainDetected: chainProbe.network,
          message: `Transaction detected on ${chainProbe.network || "blockchain"} and linked to Order #${orderId}. Your stock is locked and auto-delivery will complete shortly.`,
        },
        { status: 202 }
      );
    }

    // Gateway answered cleanly and tx is not settled for this order yet
    return NextResponse.json(
      {
        error:
          "Transaction could not be confirmed for this order yet. If you just sent the payment, please wait 30-60 seconds for block confirmation and retry.",
      },
      { status: 400 }
    );
  } catch (err) {
    console.error("Crypto verify-hash endpoint error:", err);
    return NextResponse.json(
      { error: "Internal server error while verifying cryptocurrency transaction hash." },
      { status: 500 }
    );
  }
}

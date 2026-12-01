/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { mongoStore } from "@/lib/mongodb-store";

export const ATLOS_CONFIG_STORAGE_KEY = "trinitymart_atlos_config";

declare global {
  var _atlosEnvCache: { merchantId?: string; apiSecret?: string; checkedAt: number } | undefined;
}

function readEnvLocalKey(targetKeys: string[]): string {
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (!fs.existsSync(envPath)) return "";
    const content = fs.readFileSync(envPath, "utf-8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx === -1) continue;
      const k = trimmed.substring(0, idx).trim();
      if (targetKeys.includes(k)) {
        return trimmed.substring(idx + 1).trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {}
  return "";
}

export interface AtlosCredentials {
  merchantId: string;
  apiSecret: string;
  source: "env" | "env_local" | "database" | "none";
}

/**
 * Resolves Atlos Merchant ID & API Secret across process.env, .env.local fallback,
 * and MongoDB gateway settings so production deployments work reliably.
 */
export async function getAtlosCredentials(): Promise<AtlosCredentials> {
  const envSecret = (process.env.ATLOS_API_SECRET || "").trim().replace(/^["']|["']$/g, "");
  const envMerchant = (
    process.env.ATLOS_MERCHANT_ID ||
    process.env.NEXT_PUBLIC_ATLOS_MERCHANT_ID ||
    ""
  )
    .trim()
    .replace(/^["']|["']$/g, "");

  if (envSecret) {
    return {
      merchantId: envMerchant || "ADK7QABYR0",
      apiSecret: envSecret,
      source: "env",
    };
  }

  const now = Date.now();
  if (!global._atlosEnvCache || now - global._atlosEnvCache.checkedAt > 5000) {
    global._atlosEnvCache = {
      apiSecret: readEnvLocalKey(["ATLOS_API_SECRET"]),
      merchantId: readEnvLocalKey(["ATLOS_MERCHANT_ID", "NEXT_PUBLIC_ATLOS_MERCHANT_ID"]),
      checkedAt: now,
    };
  }

  if (global._atlosEnvCache.apiSecret) {
    return {
      merchantId: envMerchant || global._atlosEnvCache.merchantId || "ADK7QABYR0",
      apiSecret: global._atlosEnvCache.apiSecret,
      source: "env_local",
    };
  }

  try {
    const dbConfig = await mongoStore.get<{ merchantId?: string; apiSecret?: string }>(
      ATLOS_CONFIG_STORAGE_KEY
    );
    if (dbConfig?.apiSecret && dbConfig.apiSecret.trim()) {
      return {
        merchantId: envMerchant || dbConfig.merchantId?.trim() || "ADK7QABYR0",
        apiSecret: dbConfig.apiSecret.trim(),
        source: "database",
      };
    }
  } catch {}

  return {
    merchantId: envMerchant || global._atlosEnvCache?.merchantId || "ADK7QABYR0",
    apiSecret: "",
    source: "none",
  };
}

/**
 * Validates Atlos postback HMAC-SHA256 signature.
 */
export function verifyAtlosSignature(rawBody: string, signature: string, apiSecret: string): boolean {
  if (!signature || !apiSecret) return false;
  try {
    const expected = crypto.createHmac("sha256", apiSecret).update(rawBody).digest("hex");
    const sigBuf = Buffer.from(signature.trim(), "hex");
    const expBuf = Buffer.from(expected, "hex");
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

export interface AtlosVerificationResult {
  state: "confirmed" | "mempool" | "not_found" | "unavailable";
  txid?: string;
  /** Aggregated USD amount paid across all settled transactions matching this orderId. */
  amount?: number;
  orderId?: string;
  rawStatus?: string | number;
  reason?: string;
}

function isTxCompletedStatus(status: unknown): boolean {
  const s = String(status ?? "").trim().toLowerCase();
  return s === "100" || s === "completed" || s === "success" || s === "paid";
}

function isTxMempoolStatus(status: unknown): boolean {
  const s = String(status ?? "").trim().toLowerCase();
  return s === "10" || s === "pending_mempool" || s === "mempool";
}

function extractTxHash(tx: any): string | undefined {
  const h = tx?.BlockchainHash || tx?.Txid || tx?.txid || tx?.TransactionHash || tx?.hash;
  return h ? String(h).trim() : undefined;
}

function extractTxOrderId(tx: any): string | undefined {
  const o = tx?.OrderId || tx?.orderId || tx?.order_id;
  return o ? String(o).trim() : undefined;
}

/**
 * Extracts USD paid amount strictly from fiat USD fields (`PaidAmount`, `OrderAmount`).
 * Avoids confusing native crypto coin units (`Amount`, e.g. 0.00014 BTC) with USD total.
 */
function extractTxUsdAmount(tx: any): number | undefined {
  const n = Number(tx?.PaidAmount ?? tx?.OrderAmount);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

async function fetchAtlosJson(url: string, apiSecret: string, body: Record<string, any>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ApiSecret: apiSecret },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(4500),
  });
  const text = await res.text();
  if (!res.ok) {
    return { ok: false as const, status: res.status, data: null };
  }
  try {
    return { ok: true as const, status: res.status, data: text ? JSON.parse(text) : null };
  } catch {
    return { ok: false as const, status: res.status, data: null };
  }
}

/**
 * Authoritatively verifies a crypto order/transaction with Atlos REST endpoints
 * (`https://atlos.io/api/...` with `https://api.atlos.io/gateway/rest/...` mirror).
 *
 * SECURITY RULE:
 * - When `orderId` is provided, every matched Atlos transaction MUST carry `OrderId === orderId`.
 * - When `txHash` is provided, at least one matched completed transaction MUST carry that exact `BlockchainHash`.
 * - Sums USD `PaidAmount` across unique completed transactions for `orderId` to detect partial payments accurately.
 */
export async function verifyWithAtlosGateway(params: {
  orderId?: string;
  txHash?: string;
}): Promise<AtlosVerificationResult> {
  const { orderId, txHash } = params;
  const creds = await getAtlosCredentials();

  if (!creds.apiSecret) {
    return {
      state: "unavailable",
      reason: "ATLOS_API_SECRET is not configured. Save it in Admin Settings -> Atlos Crypto Verification API or environment variables.",
    };
  }

  const cleanOrderLower = orderId ? orderId.trim().toLowerCase() : "";
  const cleanHash = txHash ? txHash.replace(/^CRYPTO:/i, "").trim() : "";
  const cleanHashLower = cleanHash.toLowerCase();

  const requests: Promise<any>[] = [
    fetchAtlosJson("https://atlos.io/api/Transaction/List", creds.apiSecret, {
      MerchantId: creds.merchantId,
      Take: 100,
    }),
    fetchAtlosJson("https://api.atlos.io/gateway/rest/Transaction/List", creds.apiSecret, {
      MerchantId: creds.merchantId,
      Take: 100,
    }),
  ];

  if (cleanHash) {
    requests.push(
      fetchAtlosJson("https://atlos.io/api/Transaction/FindByHash", creds.apiSecret, {
        MerchantId: creds.merchantId,
        BlockchainHash: cleanHash,
      })
    );
  }

  const settled = await Promise.allSettled(requests);
  let anySuccessHttp = false;
  const rawCandidates: any[] = [];

  for (const r of settled) {
    if (r.status !== "fulfilled" || !r.value?.ok || !r.value.data) continue;
    anySuccessHttp = true;
    const d = r.value.data;

    if (d.IsFound && d.Transaction) {
      rawCandidates.push(d.Transaction);
    } else if (Array.isArray(d)) {
      rawCandidates.push(...d);
    } else if (Array.isArray(d.Transactions)) {
      rawCandidates.push(...d.Transactions);
    } else if (Array.isArray(d.transactions)) {
      rawCandidates.push(...d.transactions);
    } else if (Array.isArray(d.items)) {
      rawCandidates.push(...d.items);
    }
  }

  // Deduplicate transactions across mirrored responses by Id or BlockchainHash
  const seenKeys = new Set<string>();
  const matchedCompleted: any[] = [];
  let matchedMempool: any | null = null;
  let hashMatchedCompleted = !cleanHashLower;

  for (const tx of rawCandidates) {
    if (!tx || typeof tx !== "object") continue;
    const tOrder = (extractTxOrderId(tx) || "").toLowerCase();
    const tHash = (extractTxHash(tx) || "").toLowerCase();
    const tMerchant = String(tx.MerchantId || tx.merchantId || "").trim();

    if (tMerchant && creds.merchantId && tMerchant.toLowerCase() !== creds.merchantId.toLowerCase()) {
      continue;
    }

    if (cleanOrderLower && tOrder !== cleanOrderLower) {
      continue;
    }

    const dedupKey = String(tx.Id || tx.id || tHash || `${tOrder}:${tx.TimeSent || Math.random()}`);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const txStatus = tx.Status ?? tx.status;

    if (cleanHashLower && tHash === cleanHashLower) {
      if (isTxCompletedStatus(txStatus)) {
        hashMatchedCompleted = true;
      } else if (isTxMempoolStatus(txStatus) && !matchedMempool) {
        matchedMempool = tx;
      }
    }

    if (isTxCompletedStatus(txStatus)) {
      matchedCompleted.push(tx);
    } else if (isTxMempoolStatus(txStatus) && !matchedMempool && (!cleanHashLower || tHash === cleanHashLower)) {
      matchedMempool = tx;
    }
  }

  if (matchedCompleted.length > 0 && hashMatchedCompleted) {
    let totalUsd = 0;
    let hasUsd = false;
    for (const tx of matchedCompleted) {
      const usd = extractTxUsdAmount(tx);
      if (usd !== undefined) {
        totalUsd += usd;
        hasUsd = true;
      }
    }
    const primaryTx = matchedCompleted[0];
    return {
      state: "confirmed",
      txid: cleanHash || extractTxHash(primaryTx) || undefined,
      amount: hasUsd ? Number(totalUsd.toFixed(2)) : undefined,
      orderId: extractTxOrderId(primaryTx) || orderId,
      rawStatus: primaryTx.Status ?? primaryTx.status,
    };
  }

  if (matchedMempool) {
    return {
      state: "mempool",
      txid: extractTxHash(matchedMempool) || cleanHash || undefined,
      orderId: extractTxOrderId(matchedMempool) || orderId,
      rawStatus: matchedMempool.Status ?? matchedMempool.status,
    };
  }

  if (!anySuccessHttp) {
    return {
      state: "unavailable",
      reason: "Atlos REST verification API is temporarily unreachable. Try again in a moment.",
    };
  }

  return { state: "not_found" };
}

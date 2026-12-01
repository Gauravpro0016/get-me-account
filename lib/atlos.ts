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
  timeSent?: string;
  reason?: string;
}

export interface AtlosTransactionRecord {
  Id?: string;
  id?: string;
  MerchantId?: string;
  merchantId?: string;
  OrderId?: string;
  orderId?: string;
  order_id?: string;
  BlockchainHash?: string;
  Txid?: string;
  txid?: string;
  TransactionHash?: string;
  hash?: string;
  OrderAmount?: number | string;
  PaidAmount?: number | string;
  Amount?: number | string;
  Status?: number | string;
  status?: number | string;
  TimeSent?: string;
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
    signal: AbortSignal.timeout(5000),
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

function extractTransactionsArray(d: any): AtlosTransactionRecord[] {
  if (!d) return [];
  if (d.IsFound && d.Transaction) return [d.Transaction];
  if (Array.isArray(d)) return d;
  if (Array.isArray(d.Transactions)) return d.Transactions;
  if (Array.isArray(d.transactions)) return d.transactions;
  if (Array.isArray(d.items)) return d.items;
  return [];
}

/**
 * Fetches paginated transactions from Atlos (`Transaction/List`) so both old orders
 * and recent orders past the 100-item threshold are always included.
 */
export async function fetchAllAtlosTransactions(params?: {
  txHash?: string;
  maxPages?: number;
}): Promise<{
  ok: boolean;
  merchantId: string;
  transactions: AtlosTransactionRecord[];
  reason?: string;
}> {
  const creds = await getAtlosCredentials();
  if (!creds.apiSecret) {
    return {
      ok: false,
      merchantId: creds.merchantId,
      transactions: [],
      reason: "ATLOS_API_SECRET is not configured. Save it in Admin Settings -> Atlos Crypto Verification API or environment variables.",
    };
  }

  const pageSize = 100;
  const maxPages = Math.max(1, Math.min(10, params?.maxPages ?? 10));
  const cleanHash = params?.txHash ? params.txHash.replace(/^CRYPTO:/i, "").trim() : "";

  const baseRequests: Promise<any>[] = [
    fetchAtlosJson("https://atlos.io/api/Transaction/List", creds.apiSecret, {
      MerchantId: creds.merchantId,
      Skip: 0,
      Take: pageSize,
    }),
    fetchAtlosJson("https://api.atlos.io/gateway/rest/Transaction/List", creds.apiSecret, {
      MerchantId: creds.merchantId,
      Skip: 0,
      Take: pageSize,
    }),
  ];

  if (cleanHash) {
    baseRequests.push(
      fetchAtlosJson("https://atlos.io/api/Transaction/FindByHash", creds.apiSecret, {
        MerchantId: creds.merchantId,
        BlockchainHash: cleanHash,
      })
    );
  }

  const settled = await Promise.allSettled(baseRequests);
  let anySuccessHttp = false;
  let totalCount = 0;
  let workingEndpoint = "https://atlos.io/api/Transaction/List";
  const rawCandidates: AtlosTransactionRecord[] = [];

  for (let i = 0; i < settled.length; i++) {
    const r = settled[i];
    if (r.status !== "fulfilled" || !r.value?.ok || !r.value.data) continue;
    anySuccessHttp = true;
    if (i === 1 && rawCandidates.length === 0) {
      workingEndpoint = "https://api.atlos.io/gateway/rest/Transaction/List";
    }
    const d = r.value.data;
    const count = Number(d?.TotalCount ?? d?.totalCount ?? 0);
    if (Number.isFinite(count) && count > totalCount) {
      totalCount = count;
    }
    rawCandidates.push(...extractTransactionsArray(d));
  }

  // Atlos returns transactions oldest-first (`TimeSent` ascending). When TotalCount > 100,
  // paginate remaining slices (newest pages first) so both old and newest orders are present.
  if (totalCount > pageSize) {
    const totalPages = Math.ceil(totalCount / pageSize);
    const skips: number[] = [];
    for (let p = totalPages - 1; p >= 1 && skips.length < maxPages - 1; p--) {
      skips.push(p * pageSize);
    }

    if (skips.length > 0) {
      const extraPages = await Promise.allSettled(
        skips.map((skip) =>
          fetchAtlosJson(workingEndpoint, creds.apiSecret, {
            MerchantId: creds.merchantId,
            Skip: skip,
            Take: pageSize,
          })
        )
      );
      for (const r of extraPages) {
        if (r.status === "fulfilled" && r.value?.ok && r.value.data) {
          rawCandidates.push(...extractTransactionsArray(r.value.data));
        }
      }
    }
  }

  const deduped: AtlosTransactionRecord[] = [];
  const seenKeys = new Set<string>();
  for (const tx of rawCandidates) {
    if (!tx || typeof tx !== "object") continue;
    const tMerchant = String(tx.MerchantId || tx.merchantId || "").trim();
    if (tMerchant && creds.merchantId && tMerchant.toLowerCase() !== creds.merchantId.toLowerCase()) {
      continue;
    }
    const tOrder = (extractTxOrderId(tx) || "").toLowerCase();
    const tHash = (extractTxHash(tx) || "").toLowerCase();
    const dedupKey = String(tx.Id || tx.id || tHash || `${tOrder}:${tx.TimeSent || ""}`);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    deduped.push(tx);
  }

  return {
    ok: anySuccessHttp,
    merchantId: creds.merchantId,
    transactions: deduped,
    reason: anySuccessHttp
      ? undefined
      : "Atlos REST verification API is temporarily unreachable. Try again in a moment.",
  };
}

/**
 * Evaluates a list of Atlos transactions for an `orderId` and/or `txHash`.
 */
export function matchAtlosTransactions(
  transactions: AtlosTransactionRecord[],
  params: { orderId?: string; txHash?: string; anySuccessHttp?: boolean; unavailableReason?: string }
): AtlosVerificationResult {
  const cleanOrderLower = params.orderId ? params.orderId.trim().toLowerCase() : "";
  const cleanHash = params.txHash ? params.txHash.replace(/^CRYPTO:/i, "").trim() : "";
  const cleanHashLower = cleanHash.toLowerCase();

  const matchedCompleted: AtlosTransactionRecord[] = [];
  let matchedMempool: AtlosTransactionRecord | null = null;
  let hashMatchedCompleted = !cleanHashLower;

  for (const tx of transactions) {
    const tOrder = (extractTxOrderId(tx) || "").toLowerCase();
    const tHash = (extractTxHash(tx) || "").toLowerCase();

    if (cleanOrderLower && tOrder !== cleanOrderLower) {
      continue;
    }
    if (!cleanOrderLower && cleanHashLower && tHash !== cleanHashLower) {
      continue;
    }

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
      orderId: extractTxOrderId(primaryTx) || params.orderId,
      rawStatus: primaryTx.Status ?? primaryTx.status,
      timeSent: primaryTx.TimeSent,
    };
  }

  if (matchedMempool) {
    return {
      state: "mempool",
      txid: extractTxHash(matchedMempool) || cleanHash || undefined,
      orderId: extractTxOrderId(matchedMempool) || params.orderId,
      rawStatus: matchedMempool.Status ?? matchedMempool.status,
      timeSent: matchedMempool.TimeSent,
    };
  }

  if (params.anySuccessHttp === false) {
    return {
      state: "unavailable",
      reason:
        params.unavailableReason ||
        "Atlos REST verification API is temporarily unreachable. Try again in a moment.",
    };
  }

  return { state: "not_found" };
}

/**
 * Fetches all Atlos transactions once and builds a case-insensitive OrderId -> Verification map
 * so batch reconciliation can check every old & pending crypto order in a single sweep.
 */
export async function fetchAtlosOrderMatchMap(): Promise<Map<string, AtlosVerificationResult>> {
  const result = new Map<string, AtlosVerificationResult>();
  const batch = await fetchAllAtlosTransactions();
  if (!batch.ok || batch.transactions.length === 0) return result;

  const byOrder = new Map<string, AtlosTransactionRecord[]>();
  for (const tx of batch.transactions) {
    const oid = extractTxOrderId(tx);
    if (!oid) continue;
    const key = oid.toLowerCase();
    const list = byOrder.get(key) || [];
    list.push(tx);
    byOrder.set(key, list);
  }

  for (const [key, txs] of byOrder.entries()) {
    const matched = matchAtlosTransactions(txs, { orderId: key, anySuccessHttp: true });
    if (matched.state === "confirmed" || matched.state === "mempool") {
      result.set(key, matched);
    }
  }

  return result;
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
  const batch = await fetchAllAtlosTransactions({ txHash: params.txHash });
  if (!batch.ok && batch.reason) {
    return { state: "unavailable", reason: batch.reason };
  }
  return matchAtlosTransactions(batch.transactions, {
    orderId: params.orderId,
    txHash: params.txHash,
    anySuccessHttp: batch.ok,
    unavailableReason: batch.reason,
  });
}

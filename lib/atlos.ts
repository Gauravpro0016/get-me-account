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

function extractTxAmount(tx: any): number | undefined {
  const n = Number(tx?.PaidAmount ?? tx?.OrderAmount ?? tx?.Amount ?? tx?.amount);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Queries Atlos REST endpoints (`Transaction/FindByHash` and `Transaction/List`)
 * to authoritatively verify a crypto order or transaction hash.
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
      reason: "ATLOS_API_SECRET is not configured on the server yet.",
    };
  }

  let gatewayErrored = false;

  // 1. Check by Hash first if txHash is provided
  if (txHash) {
    const cleanHash = txHash.replace(/^CRYPTO:/i, "").trim();
    for (const payload of [
      { MerchantId: creds.merchantId, BlockchainHash: cleanHash },
      { MerchantId: creds.merchantId, TransactionHash: cleanHash },
    ]) {
      try {
        const res = await fetch("https://api.atlos.io/gateway/rest/Transaction/FindByHash", {
          method: "POST",
          headers: { "Content-Type": "application/json", ApiSecret: creds.apiSecret },
          body: JSON.stringify(payload),
          cache: "no-store",
          signal: AbortSignal.timeout(5500),
        });

        if (res.status >= 500) {
          gatewayErrored = true;
          continue;
        }

        if (res.ok) {
          const data = await res.json().catch(() => null);
          const tx = data?.Transaction || data;
          const isFound = Boolean(data?.IsFound ?? data?.isFound ?? data?.Transaction ?? extractTxOrderId(tx));
          const txOrder = extractTxOrderId(tx);
          const txStatus = tx?.Status ?? tx?.status;

          if (isFound && (!orderId || !txOrder || txOrder.toLowerCase() === orderId.toLowerCase())) {
            if (isTxCompletedStatus(txStatus)) {
              return {
                state: "confirmed",
                txid: extractTxHash(tx) || cleanHash,
                amount: extractTxAmount(tx),
                orderId: txOrder || orderId,
                rawStatus: txStatus,
              };
            }
            if (isTxMempoolStatus(txStatus)) {
              return {
                state: "mempool",
                txid: extractTxHash(tx) || cleanHash,
                orderId: txOrder || orderId,
                rawStatus: txStatus,
              };
            }
          }
        }
      } catch {
        gatewayErrored = true;
      }
    }
  }

  // 2. Check Transaction/List for OrderId or Hash fallback
  for (const payload of orderId
    ? [{ MerchantId: creds.merchantId, OrderId: orderId }, { MerchantId: creds.merchantId }]
    : [{ MerchantId: creds.merchantId }]) {
    try {
      const res = await fetch("https://api.atlos.io/gateway/rest/Transaction/List", {
        method: "POST",
        headers: { "Content-Type": "application/json", ApiSecret: creds.apiSecret },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(5500),
      });

      if (res.status >= 500) {
        gatewayErrored = true;
        continue;
      }

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const transactions: any[] = Array.isArray(data)
          ? data
          : data?.Transactions || data?.transactions || data?.items || [];

        const cleanHashLower = txHash ? txHash.replace(/^CRYPTO:/i, "").trim().toLowerCase() : "";
        const cleanOrderLower = orderId ? orderId.trim().toLowerCase() : "";

        const match = transactions.find((t: any) => {
          const tOrder = (extractTxOrderId(t) || "").toLowerCase();
          const tHash = (extractTxHash(t) || "").toLowerCase();
          if (cleanOrderLower && tOrder === cleanOrderLower) return true;
          if (cleanHashLower && tHash === cleanHashLower) {
            return !cleanOrderLower || !tOrder || tOrder === cleanOrderLower;
          }
          return false;
        });

        if (match) {
          const txStatus = match.Status ?? match.status;
          if (isTxCompletedStatus(txStatus)) {
            return {
              state: "confirmed",
              txid: extractTxHash(match) || txHash,
              amount: extractTxAmount(match),
              orderId: extractTxOrderId(match) || orderId,
              rawStatus: txStatus,
            };
          }
          if (isTxMempoolStatus(txStatus)) {
            return {
              state: "mempool",
              txid: extractTxHash(match) || txHash,
              orderId: extractTxOrderId(match) || orderId,
              rawStatus: txStatus,
            };
          }
        }

        // Successfully queried gateway and did not find completed tx
        return { state: "not_found" };
      }
    } catch {
      gatewayErrored = true;
    }
  }

  return {
    state: gatewayErrored ? "unavailable" : "not_found",
    reason: gatewayErrored ? "Atlos gateway API returned an upstream error." : undefined,
  };
}

/**
 * Lightweight read-only public blockchain explorer probe so when Atlos REST API
 * experiences transient 5xx outages or missing secrets, valid broadcasted transactions
 * can still be detected and queued cleanly instead of failing with a maintenance wall.
 */
export async function probePublicBlockchainTx(txHash: string): Promise<{
  found: boolean;
  confirmed: boolean;
  network?: string;
}> {
  const clean = txHash.replace(/^CRYPTO:/i, "").trim();

  // EVM (0x + 64 hex): check popular public JSON-RPCs in parallel
  if (/^0x[a-fA-F0-9]{64}$/.test(clean)) {
    const rpcs: Array<{ network: string; url: string }> = [
      { network: "BSC", url: "https://bsc-dataseed.binance.org" },
      { network: "Polygon", url: "https://polygon-rpc.com" },
      { network: "Base", url: "https://mainnet.base.org" },
      { network: "Arbitrum", url: "https://arb1.arbitrum.io/rpc" },
      { network: "Ethereum", url: "https://cloudflare-eth.com" },
    ];

    const checks = await Promise.allSettled(
      rpcs.map(async (rpc) => {
        const res = await fetch(rpc.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "eth_getTransactionReceipt",
            params: [clean],
          }),
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) return null;
        const json = await res.json();
        if (json?.result) {
          return {
            found: true,
            confirmed: json.result.status === "0x1",
            network: rpc.network,
          };
        }
        return null;
      })
    );

    for (const c of checks) {
      if (c.status === "fulfilled" && c.value?.found) {
        return c.value;
      }
    }
    return { found: false, confirmed: false };
  }

  // 64-hex: Bitcoin (Blockstream) or Tron (TronGrid)
  if (/^[a-fA-F0-9]{64}$/.test(clean)) {
    const [btc, trx] = await Promise.allSettled([
      fetch(`https://blockstream.info/api/tx/${clean}/status`, {
        signal: AbortSignal.timeout(3000),
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`https://api.trongrid.io/wallet/gettransactionbyid?value=${clean}`, {
        signal: AbortSignal.timeout(3000),
      }).then((r) => (r.ok ? r.json() : null)),
    ]);

    if (btc.status === "fulfilled" && btc.value && typeof btc.value.confirmed === "boolean") {
      return { found: true, confirmed: btc.value.confirmed, network: "Bitcoin" };
    }
    if (trx.status === "fulfilled" && trx.value?.txID) {
      return {
        found: true,
        confirmed: trx.value?.ret?.[0]?.contractRet === "SUCCESS",
        network: "Tron",
      };
    }
    return { found: false, confirmed: false };
  }

  // Solana Base58 signature
  if (/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(clean)) {
    try {
      const res = await fetch("https://api.mainnet-beta.solana.com", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getSignatureStatuses",
          params: [[clean]],
        }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const json = await res.json();
        const st = json?.result?.value?.[0];
        if (st) {
          return {
            found: true,
            confirmed: !st.err && (st.confirmationStatus === "finalized" || st.confirmationStatus === "confirmed"),
            network: "Solana",
          };
        }
      }
    } catch {}
  }

  return { found: false, confirmed: false };
}

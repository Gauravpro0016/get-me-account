/* eslint-disable @typescript-eslint/no-explicit-any */
import { mongoStore } from "@/lib/mongodb-store";
import { PRODUCTS as DEFAULT_PRODUCTS, Product } from "@/lib/products";

export const STOCK_LOCKS_KEY = "trinitymart_stock_locks";
export const DEFAULT_LOCK_TTL_SECONDS = 480; // 8 minutes (covers 5m checkout + settlement buffer)

const CUSTOM_PRODUCTS_KEY = "trinitymart_custom_products";
const PRODUCT_OVERRIDES_KEY = "trinitymart_product_overrides";
const DELETED_CREDENTIALS_KEY = "trinitymart_deleted_credentials";
const CLAIMED_CREDENTIALS_KEY = "trinitymart_claimed_credentials";

export interface LockedOrderItem {
  productId: string;
  quantity: number;
}

export interface StockLock {
  orderId: string;
  email?: string;
  paymentMethod: "upi" | "crypto" | string;
  items: LockedOrderItem[];
  createdAt: number;
  expiresAt: number;
}

export type StockLockMap = Record<string, StockLock>;

declare global {
  var _stockScannerTimer: ReturnType<typeof setInterval> | undefined;
  var _lastBgSweepAt: number | undefined;
  var _bgSweepHandler: (() => Promise<void>) | undefined;
  var _stockLockMutexQueue: Promise<unknown> | undefined;
}

async function withStockLockMutex<T>(fn: () => Promise<T>): Promise<T> {
  const prev = global._stockLockMutexQueue || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  global._stockLockMutexQueue = prev.catch(() => {}).then(() => current);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
  }
}

export function buildBlacklistSet(deletedRaw: unknown, claimedRaw: unknown): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(deletedRaw)) {
    for (const d of deletedRaw) {
      if (d && typeof d === "string") set.add(d.trim().toLowerCase());
    }
  }
  if (Array.isArray(claimedRaw)) {
    for (const c of claimedRaw) {
      if (c && typeof c === "string") set.add(c.trim().toLowerCase());
    }
  }
  return set;
}

/**
 * Normalizes order product/cart inputs into per-product lock quantities.
 * Supports multiple items with deduplicated per-product totals and safe bounds.
 */
export function normalizeLockItems(params: {
  productId?: string;
  quantity?: number;
  cartItems?: Array<{ productId?: string; product?: { id?: string }; quantity?: number }>;
}): LockedOrderItem[] {
  const counts = new Map<string, number>();

  if (Array.isArray(params.cartItems) && params.cartItems.length > 0) {
    let totalUnits = 0;
    for (const item of params.cartItems.slice(0, 50)) {
      const rawPid =
        typeof item?.productId === "string"
          ? item.productId
          : typeof item?.product?.id === "string"
          ? item.product.id
          : "";
      const pid = rawPid.trim();
      if (!pid || pid === "cart") continue;
      const rawQ = Number(item?.quantity);
      const q = Math.max(1, Math.min(100, Number.isFinite(rawQ) && rawQ > 0 ? Math.floor(rawQ) : 1));
      const allowedQ = Math.min(q, Math.max(0, 250 - totalUnits));
      if (allowedQ <= 0) break;
      counts.set(pid, Math.min(100, (counts.get(pid) || 0) + allowedQ));
      totalUnits += allowedQ;
    }
  }

  if (counts.size === 0) {
    const pid =
      params.productId && params.productId !== "cart"
        ? params.productId.trim()
        : "discord-nitro-booster";
    const rawQ = Number(params.quantity);
    const q = Math.max(1, Math.min(100, Number.isFinite(rawQ) && rawQ > 0 ? Math.floor(rawQ) : 1));
    counts.set(pid, q);
  }

  return Array.from(counts.entries()).map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Pure helper: prunes expired locks and aggregates active locked quantities per productId.
 */
export function pruneAndCountLocks(
  locksRaw: unknown,
  now: number = Date.now(),
  excludeOrderId?: string
): {
  activeLocks: StockLockMap;
  lockedByProduct: Record<string, number>;
  expiredOrderIds: string[];
} {
  const activeLocks: StockLockMap = {};
  const lockedByProduct: Record<string, number> = {};
  const expiredOrderIds: string[] = [];

  if (!locksRaw || typeof locksRaw !== "object" || Array.isArray(locksRaw)) {
    return { activeLocks, lockedByProduct, expiredOrderIds };
  }

  for (const [id, rawLock] of Object.entries(locksRaw as Record<string, any>)) {
    if (!rawLock || typeof rawLock !== "object") continue;
    const expiresAt = Number(rawLock.expiresAt) || 0;
    if (expiresAt <= now) {
      expiredOrderIds.push(id);
      continue;
    }

    const lock: StockLock = {
      orderId: String(rawLock.orderId || id),
      email: rawLock.email ? String(rawLock.email) : undefined,
      paymentMethod: String(rawLock.paymentMethod || "upi"),
      items: Array.isArray(rawLock.items)
        ? rawLock.items.map((it: any) => ({
            productId: String(it.productId || ""),
            quantity: Math.max(1, Number(it.quantity) || 1),
          }))
        : [],
      createdAt: Number(rawLock.createdAt) || now,
      expiresAt,
    };

    activeLocks[id] = lock;

    if (!excludeOrderId || id !== excludeOrderId) {
      for (const item of lock.items) {
        if (!item.productId) continue;
        lockedByProduct[item.productId] =
          (lockedByProduct[item.productId] || 0) + Math.max(1, item.quantity || 1);
      }
    }
  }

  return { activeLocks, lockedByProduct, expiredOrderIds };
}

function countActiveInventoryForProduct(
  productId: string,
  invRaw: any,
  poolRaw: any,
  customProducts: Product[],
  overrides: Record<string, any>,
  blacklist: Set<string>
): { rawStock: number; productName: string } {
  const override = overrides[productId];
  const customProd = customProducts.find((p) => p.id === productId);
  const defaultProd = DEFAULT_PRODUCTS.find((p) => p.id === productId);
  const productName = override?.name || customProd?.name || defaultProd?.name || productId;

  if (override?.inStock === false) {
    return { rawStock: 0, productName };
  }

  let items: any[] = Array.isArray(invRaw) ? invRaw : [];
  if (items.length === 0 && customProd?.inventory && Array.isArray(customProd.inventory)) {
    items = customProd.inventory;
  }

  let activeInventoryCount = 0;
  if (items.length > 0) {
    activeInventoryCount = items.filter((item) => {
      if (!item || item.claimedAt) return false;
      const itemId = String(item.id || "").trim().toLowerCase();
      const f = item.fields || {};
      const itemEmail = String(f.email || f.id || "").trim().toLowerCase();
      const itemToken = String(f.token || f.key || "").trim().toLowerCase();
      if (itemId && blacklist.has(itemId)) return false;
      if (itemEmail && blacklist.has(itemEmail)) return false;
      if (itemToken && blacklist.has(itemToken)) return false;
      return true;
    }).length;
  }

  if (activeInventoryCount === 0 && productId === "discord-nitro-booster" && Array.isArray(poolRaw)) {
    activeInventoryCount = poolRaw.filter((item: any) => {
      const id = String(item.id || "").trim().toLowerCase();
      const em = String(item.email || "").trim().toLowerCase();
      const tok = String(item.token || "").trim().toLowerCase();
      return !blacklist.has(id) && !blacklist.has(em) && (!tok || !blacklist.has(tok));
    }).length;
  }

  if (activeInventoryCount > 0) {
    const rawStock =
      override?.manualStock === true && typeof override?.stockCount === "number"
        ? Math.max(activeInventoryCount, Number(override.stockCount))
        : activeInventoryCount;
    return { rawStock, productName };
  }

  if (override?.stockCount !== undefined) {
    const count = Math.max(0, Number(override.stockCount) || 0);
    const inStock = override.inStock !== undefined ? Boolean(override.inStock) : count > 0;
    return { rawStock: inStock ? count : 0, productName };
  }

  if (override?.inStock === true) {
    return { rawStock: 1, productName };
  }

  if (defaultProd && typeof defaultProd.stockCount === "number" && defaultProd.stockCount > 0) {
    return { rawStock: defaultProd.inStock ? defaultProd.stockCount : 0, productName };
  }

  return { rawStock: 0, productName };
}

/**
 * Checks whether requested items have enough unlocked stock right now without creating a lock.
 */
export async function checkAvailableStock(
  items: LockedOrderItem[],
  excludeOrderId?: string
): Promise<{
  ok: boolean;
  error?: string;
  shortage?: { productId: string; productName: string; available: number; requested: number };
}> {
  if (!items || items.length === 0) return { ok: true };

  const uniqueProductIds = Array.from(new Set(items.map((i) => i.productId)));
  const invKeys = uniqueProductIds.map((pid) => `trinitymart_inventory_${pid}`);
  const includePool = uniqueProductIds.includes("discord-nitro-booster");
  if (includePool) invKeys.push("credentials_pool");

  const baseKeys = [
    STOCK_LOCKS_KEY,
    CUSTOM_PRODUCTS_KEY,
    PRODUCT_OVERRIDES_KEY,
    DELETED_CREDENTIALS_KEY,
    CLAIMED_CREDENTIALS_KEY,
  ];
  const docs = await mongoStore.mget<any>([...baseKeys, ...invKeys]);
  const [locksRaw, customRaw, overridesRaw, deletedRaw, claimedRaw] = docs;

  const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
  const overrides: Record<string, any> =
    overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
  const blacklist = buildBlacklistSet(deletedRaw, claimedRaw);

  const now = Date.now();
  const { activeLocks, lockedByProduct, expiredOrderIds } = pruneAndCountLocks(
    locksRaw,
    now,
    excludeOrderId
  );

  if (expiredOrderIds.length > 0) {
    mongoStore.set(STOCK_LOCKS_KEY, activeLocks).catch(() => {});
  }

  const poolRaw = includePool ? docs[baseKeys.length + uniqueProductIds.length] : null;

  for (const reqItem of items) {
    const idx = uniqueProductIds.indexOf(reqItem.productId);
    const invRaw = docs[baseKeys.length + idx];
    const { rawStock, productName } = countActiveInventoryForProduct(
      reqItem.productId,
      invRaw,
      poolRaw,
      customProducts,
      overrides,
      blacklist
    );

    const lockedCount = lockedByProduct[reqItem.productId] || 0;
    const available = Math.max(0, rawStock - lockedCount);

    if (available < reqItem.quantity) {
      return {
        ok: false,
        error:
          lockedCount > 0 && rawStock > 0
            ? `"${productName}" only has ${available} unlocked unit(s) right now (${lockedCount} reserved in active buyer checkout). Please retry in a few minutes.`
            : `"${productName}" is currently out of stock (${available} available, ${reqItem.quantity} requested).`,
        shortage: {
          productId: reqItem.productId,
          productName,
          available,
          requested: reqItem.quantity,
        },
      };
    }
  }

  return { ok: true };
}

/**
 * Reserves/locks requested stock for an active checkout order for `ttlSeconds` (default 8m).
 */
export async function acquireStockLock(params: {
  orderId: string;
  email?: string;
  paymentMethod?: string;
  items: LockedOrderItem[];
  ttlSeconds?: number;
}): Promise<{
  ok: boolean;
  error?: string;
  lock?: StockLock;
}> {
  const { orderId, email, paymentMethod = "upi", items, ttlSeconds = DEFAULT_LOCK_TTL_SECONDS } =
    params;

  return await withStockLockMutex(async () => {
    if (!orderId || !items || items.length === 0) {
      return { ok: true };
    }

    const uniqueProductIds = Array.from(new Set(items.map((i) => i.productId)));
    const invKeys = uniqueProductIds.map((pid) => `trinitymart_inventory_${pid}`);
    const includePool = uniqueProductIds.includes("discord-nitro-booster");
    if (includePool) invKeys.push("credentials_pool");

    const baseKeys = [
      STOCK_LOCKS_KEY,
      CUSTOM_PRODUCTS_KEY,
      PRODUCT_OVERRIDES_KEY,
      DELETED_CREDENTIALS_KEY,
      CLAIMED_CREDENTIALS_KEY,
    ];
    const docs = await mongoStore.mget<any>([...baseKeys, ...invKeys]);
    const [locksRaw, customRaw, overridesRaw, deletedRaw, claimedRaw] = docs;

    const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
    const overrides: Record<string, any> =
      overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
    const blacklist = buildBlacklistSet(deletedRaw, claimedRaw);

    const now = Date.now();
    const { activeLocks, lockedByProduct, expiredOrderIds } = pruneAndCountLocks(
      locksRaw,
      now,
      orderId
    );

    const poolRaw = includePool ? docs[baseKeys.length + uniqueProductIds.length] : null;

    for (const reqItem of items) {
      const idx = uniqueProductIds.indexOf(reqItem.productId);
      const invRaw = docs[baseKeys.length + idx];
      const { rawStock, productName } = countActiveInventoryForProduct(
        reqItem.productId,
        invRaw,
        poolRaw,
        customProducts,
        overrides,
        blacklist
      );

      const lockedCount = lockedByProduct[reqItem.productId] || 0;
      const available = Math.max(0, rawStock - lockedCount);

      if (available < reqItem.quantity) {
        if (expiredOrderIds.length > 0) {
          mongoStore.set(STOCK_LOCKS_KEY, activeLocks).catch(() => {});
        }
        return {
          ok: false,
          error:
            lockedCount > 0 && rawStock > 0
              ? `"${productName}" only has ${available} unit(s) left (${lockedCount} currently locked by another buyer in checkout). Please wait a few minutes.`
              : `"${productName}" is currently out of stock.`,
        };
      }
    }

    const newLock: StockLock = {
      orderId,
      email,
      paymentMethod,
      items,
      createdAt: now,
      expiresAt: now + ttlSeconds * 1000,
    };

    activeLocks[orderId] = newLock;
    await mongoStore.set(STOCK_LOCKS_KEY, activeLocks);
    ensureBackgroundStockScanner();

    return { ok: true, lock: newLock };
  });
}

/**
 * Releases a stock lock when an order is fulfilled, cancelled, or expired.
 */
export async function releaseStockLock(orderId: string): Promise<void> {
  if (!orderId) return;
  await withStockLockMutex(async () => {
    try {
      const locksRaw = await mongoStore.get<StockLockMap>(STOCK_LOCKS_KEY);
      if (!locksRaw || typeof locksRaw !== "object") return;
      const { activeLocks, expiredOrderIds } = pruneAndCountLocks(locksRaw, Date.now());
      const hadTarget = Boolean(activeLocks[orderId]);
      if (hadTarget) {
        delete activeLocks[orderId];
      }
      if (hadTarget || expiredOrderIds.length > 0) {
        await mongoStore.set(STOCK_LOCKS_KEY, activeLocks);
      }
    } catch (err) {
      console.warn(`[STOCK LOCK] Failed to release lock for ${orderId}:`, err);
    }
  });
}

/**
 * Extends TTL on an existing stock lock (e.g., when buyer submits TxID or closes tab mid-payment).
 */
export async function extendStockLock(
  orderId: string,
  ttlSeconds: number = DEFAULT_LOCK_TTL_SECONDS
): Promise<void> {
  if (!orderId) return;
  await withStockLockMutex(async () => {
    try {
      const locksRaw = await mongoStore.get<StockLockMap>(STOCK_LOCKS_KEY);
      if (!locksRaw || typeof locksRaw !== "object" || !locksRaw[orderId]) return;
      const now = Date.now();
      const { activeLocks } = pruneAndCountLocks(locksRaw, now);
      if (activeLocks[orderId]) {
        activeLocks[orderId].expiresAt = Math.max(
          activeLocks[orderId].expiresAt,
          now + ttlSeconds * 1000
        );
        await mongoStore.set(STOCK_LOCKS_KEY, activeLocks);
      }
    } catch {}
  });
}

/**
 * Registers the order reconciliation callback from fulfillment.ts without circular imports.
 */
export function registerBackgroundSweepHandler(handler: () => Promise<void>) {
  global._bgSweepHandler = handler;
}

/**
 * Throttled non-blocking background sweep trigger safe for both Node servers and Vercel serverless.
 */
export function triggerBackgroundStockScan(): void {
  const now = Date.now();
  if (global._lastBgSweepAt && now - global._lastBgSweepAt < 20000) {
    return;
  }
  global._lastBgSweepAt = now;

  if (global._bgSweepHandler) {
    void global._bgSweepHandler().catch((err) => {
      console.warn("[STOCK SCANNER] Background sweep error:", err);
    });
  } else {
    void pruneExpiredLocksOnly().catch(() => {});
  }
}

export async function pruneExpiredLocksOnly(): Promise<{ activeCount: number; prunedCount: number }> {
  const locksRaw = await mongoStore.get<StockLockMap>(STOCK_LOCKS_KEY);
  if (!locksRaw || typeof locksRaw !== "object") {
    return { activeCount: 0, prunedCount: 0 };
  }
  const { activeLocks, expiredOrderIds } = pruneAndCountLocks(locksRaw, Date.now());
  if (expiredOrderIds.length > 0) {
    await mongoStore.set(STOCK_LOCKS_KEY, activeLocks);
    console.log(`[STOCK SCANNER] Released ${expiredOrderIds.length} expired stock reservation(s).`);
  }
  return {
    activeCount: Object.keys(activeLocks).length,
    prunedCount: expiredOrderIds.length,
  };
}

/**
 * Starts a periodic background stock & pending-order scanner in persistent Node runtimes.
 */
export function ensureBackgroundStockScanner(): void {
  if (global._stockScannerTimer) return;
  if (typeof setInterval === "undefined") return;

  global._stockScannerTimer = setInterval(async () => {
    try {
      if (global._bgSweepHandler) {
        await global._bgSweepHandler();
      } else {
        const res = await pruneExpiredLocksOnly();
        if (res.activeCount === 0 && global._stockScannerTimer) {
          clearInterval(global._stockScannerTimer);
          global._stockScannerTimer = undefined;
        }
      }
    } catch (err) {
      console.warn("[STOCK SCANNER] Interval error:", err);
    }
  }, 30000);

  if (typeof (global._stockScannerTimer as any).unref === "function") {
    (global._stockScannerTimer as any).unref();
  }
}

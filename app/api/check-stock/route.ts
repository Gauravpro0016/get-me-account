import { NextRequest, NextResponse } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";
import { APP_CONFIG } from "@/lib/config";
import { DELETED_CREDENTIALS_KEY, CLAIMED_CREDENTIALS_KEY } from "@/lib/fulfillment";
import { isSuspiciousPayload, safeString } from "@/lib/sanitize";
import { guardPublicMutationRequest } from "@/lib/rate-limit";
import {
  STOCK_LOCKS_KEY,
  buildBlacklistSet,
  checkAvailableStock,
  normalizeLockItems,
  pruneAndCountLocks,
  triggerBackgroundStockScan,
} from "@/lib/stock-locks";
import { PRODUCTS } from "@/lib/products";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const POOL_KEY = "credentials_pool";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawProd = searchParams.get("productId");
    const rawId = searchParams.get("id");

    if (
      (rawProd && isSuspiciousPayload(rawProd)) ||
      (rawId && isSuspiciousPayload(rawId))
    ) {
      return NextResponse.json({ inStock: false, count: 0 }, { status: 400 });
    }

    const productId = safeString(rawProd || rawId || "", 80);

    if (productId) {
      const [deletedRaw, claimedRaw, locksRaw, invRaw, poolRaw, customRaw, overridesRaw] =
        await mongoStore.mget<any>(
          DELETED_CREDENTIALS_KEY,
          CLAIMED_CREDENTIALS_KEY,
          STOCK_LOCKS_KEY,
          `trinitymart_inventory_${productId}`,
          POOL_KEY,
          "trinitymart_custom_products",
          "trinitymart_product_overrides"
        );

      const blacklist = buildBlacklistSet(deletedRaw, claimedRaw);
      const { activeLocks, lockedByProduct, expiredOrderIds } = pruneAndCountLocks(locksRaw);
      if (expiredOrderIds.length > 0 || Object.keys(activeLocks).length > 0) {
        triggerBackgroundStockScan();
      }
      const locked = lockedByProduct[productId] || 0;

      let inv: any[] | null = Array.isArray(invRaw) ? invRaw : null;
      if ((!inv || inv.length === 0) && productId === "discord-nitro-booster" && Array.isArray(poolRaw)) {
        const cleanPool = poolRaw.filter((item: any) => {
          const id = String(item.id || "").trim().toLowerCase();
          const em = String(item.email || "").trim().toLowerCase();
          const tok = String(item.token || "").trim().toLowerCase();
          return !blacklist.has(id) && !blacklist.has(em) && (!tok || !blacklist.has(tok));
        });
        const available = Math.max(0, cleanPool.length - locked);
        return NextResponse.json(
          { inStock: available > 0, count: available, lockedCount: locked, productId },
          { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
        );
      }

      if (!inv || inv.length === 0) {
        const customProducts = Array.isArray(customRaw) ? customRaw : [];
        const prod = customProducts.find((p: any) => p.id === productId);
        if (prod && Array.isArray(prod.inventory) && prod.inventory.length > 0) {
          inv = prod.inventory;
        }
      }

      const overrides = overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
      const override = overrides[productId];

      let activeCount = 0;
      if (inv && inv.length > 0) {
        activeCount = inv.filter((item) => {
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

      let rawStock = 0;
      if (override?.inStock === false) {
        rawStock = 0;
      } else if (activeCount > 0) {
        rawStock =
          override?.manualStock && typeof override?.stockCount === "number"
            ? Math.max(activeCount, Number(override.stockCount))
            : activeCount;
      } else if (override?.stockCount !== undefined) {
        const count = Math.max(0, Number(override.stockCount) || 0);
        const isIn = override.inStock !== undefined ? Boolean(override.inStock) : count > 0;
        rawStock = isIn ? count : 0;
      } else if (override?.inStock === true) {
        rawStock = 1;
      } else {
        const defaultProd = PRODUCTS.find((p) => p.id === productId);
        if (defaultProd && defaultProd.stockCount > 0 && defaultProd.inStock) {
          rawStock = defaultProd.stockCount;
        }
      }

      const available = Math.max(0, rawStock - locked);
      return NextResponse.json(
        {
          inStock: available > 0,
          count: available,
          lockedCount: locked,
          productId,
        },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      );
    }

    const [deletedRaw, claimedRaw, locksRaw, pool, nitroInv, overrides] =
      await mongoStore.mget<any>(
        DELETED_CREDENTIALS_KEY,
        CLAIMED_CREDENTIALS_KEY,
        STOCK_LOCKS_KEY,
        POOL_KEY,
        "trinitymart_inventory_discord-nitro-booster",
        "trinitymart_product_overrides"
      );

    const blacklist = buildBlacklistSet(deletedRaw, claimedRaw);
    const { activeLocks, lockedByProduct, expiredOrderIds } = pruneAndCountLocks(locksRaw);
    if (expiredOrderIds.length > 0 || Object.keys(activeLocks).length > 0) {
      triggerBackgroundStockScan();
    }

    const poolClean = (Array.isArray(pool) ? pool : []).filter((item: any) => {
      const id = String(item.id || "").trim().toLowerCase();
      const em = String(item.email || "").trim().toLowerCase();
      const tok = String(item.token || "").trim().toLowerCase();
      return !blacklist.has(id) && !blacklist.has(em) && (!tok || !blacklist.has(tok));
    });

    const invClean = (Array.isArray(nitroInv) ? nitroInv : []).filter((item: any) => {
      if (!item || item.claimedAt) return false;
      const itemId = String(item.id || "").trim().toLowerCase();
      const f = item.fields || {};
      const itemEmail = String(f.email || f.id || "").trim().toLowerCase();
      const itemToken = String(f.token || f.key || "").trim().toLowerCase();
      return !blacklist.has(itemId) && !blacklist.has(itemEmail) && (!itemToken || !blacklist.has(itemToken));
    });

    let totalBoosterCount = Math.max(poolClean.length, invClean.length);
    if (totalBoosterCount === 0 && overrides && overrides["discord-nitro-booster"]?.stockCount !== undefined) {
      totalBoosterCount = Number(overrides["discord-nitro-booster"].stockCount) || 0;
    }

    const lockedNitro = lockedByProduct["discord-nitro-booster"] || 0;
    const availableNitro = Math.max(0, totalBoosterCount - lockedNitro);

    const activePrice =
      overrides && overrides["discord-nitro-booster"]?.price !== undefined
        ? Number(overrides["discord-nitro-booster"].price)
        : APP_CONFIG.price;

    return NextResponse.json(
      {
        inStock: availableNitro > 0,
        count: availableNitro,
        lockedCount: lockedNitro,
        price: activePrice,
        currencySymbol: APP_CONFIG.currencySymbol,
        productName: APP_CONFIG.productName,
        discordLink: APP_CONFIG.discordLink,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        inStock: false,
        count: 0,
        price: APP_CONFIG.price,
        currencySymbol: APP_CONFIG.currencySymbol,
        productName: APP_CONFIG.productName,
        discordLink: APP_CONFIG.discordLink,
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  }
}

/**
 * POST /api/check-stock — Batch stock check for multi-item carts.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const guard = await guardPublicMutationRequest<{
      items?: Array<{ productId?: string; product?: { id?: string }; quantity?: number }>;
    }>(req, rawBody, {
      prefix: "check-stock-batch",
      limit: 60,
      windowSeconds: 60,
    });

    if (!guard.ok) {
      return NextResponse.json({ allInStock: false, error: guard.error }, { status: guard.status });
    }

    const rawItems = Array.isArray(guard.body.items) ? guard.body.items : [];
    const normalized = normalizeLockItems({ cartItems: rawItems });
    const stockCheck = await checkAvailableStock(normalized);

    return NextResponse.json(
      {
        allInStock: stockCheck.ok,
        error: stockCheck.error || null,
        shortage: stockCheck.shortage || null,
        checkedItems: normalized,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch {
    return NextResponse.json(
      { allInStock: false, error: "Failed to check multi-item stock availability." },
      { status: 500 }
    );
  }
}

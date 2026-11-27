import { NextResponse } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";
import { Product, PRODUCTS as DEFAULT_PRODUCTS, mergeCatalogProducts } from "@/lib/products";
import { DELETED_CREDENTIALS_KEY, CLAIMED_CREDENTIALS_KEY } from "@/lib/fulfillment";
import { describeMongoError } from "@/lib/mongodb-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const CUSTOM_PRODUCTS_KEY = "trinitymart_custom_products";
const REMOVED_PRODUCTS_KEY = "trinitymart_removed_product_ids";
const PRODUCT_OVERRIDES_KEY = "trinitymart_product_overrides";
const REVIEWS_REDIS_KEY = "trinitymart_reviews";

function buildBlacklistSet(deleted: string[] | null, claimed: string[] | null): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(deleted)) {
    for (const d of deleted) {
      if (d && typeof d === "string") set.add(d.trim().toLowerCase());
    }
  }
  if (Array.isArray(claimed)) {
    for (const c of claimed) {
      if (c && typeof c === "string") set.add(c.trim().toLowerCase());
    }
  }
  return set;
}

export async function GET() {
  try {
    // 1. Fetch catalog metadata & blacklists in ONE single MongoDB mget round trip
    const [customRaw, removedRaw, overridesRaw, reviewsRaw, deletedRaw, claimedRaw] =
      await mongoStore.mget<any>(
        CUSTOM_PRODUCTS_KEY,
        REMOVED_PRODUCTS_KEY,
        PRODUCT_OVERRIDES_KEY,
        REVIEWS_REDIS_KEY,
        DELETED_CREDENTIALS_KEY,
        CLAIMED_CREDENTIALS_KEY
      );

    const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
    const removedIds: string[] = Array.isArray(removedRaw) ? removedRaw : [];
    const overrides: Record<string, any> =
      overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
    const allReviews: any[] = Array.isArray(reviewsRaw) ? reviewsRaw : [];
    const blacklist = buildBlacklistSet(deletedRaw, claimedRaw);

    // Merge custom and default products uniquely by id, filtering out removed products
    const merged = mergeCatalogProducts(customProducts, DEFAULT_PRODUCTS, removedIds);

    // 2. Fetch ALL live inventories (+ credentials_pool fallback if needed) in ONE batched mget
    const hasNitro = merged.some((p) => p.id === "discord-nitro-booster");
    const invKeys = merged.map((p) => `trinitymart_inventory_${p.id}`);
    if (hasNitro) invKeys.push("credentials_pool");

    const invDocs = invKeys.length > 0 ? await mongoStore.mget<any[]>(invKeys) : [];
    const poolDoc = hasNitro ? invDocs[merged.length] : null;

    const inventories = merged.map((prod, idx) => {
      const inv = invDocs[idx];
      if (inv && Array.isArray(inv)) {
        return inv.filter((item) => {
          if (!item || item.claimedAt) return false;
          const itemId = String(item.id || "").trim().toLowerCase();
          const f = item.fields || {};
          const itemEmail = String(f.email || f.id || "").trim().toLowerCase();
          const itemToken = String(f.token || f.key || "").trim().toLowerCase();
          if (itemId && blacklist.has(itemId)) return false;
          if (itemEmail && blacklist.has(itemEmail)) return false;
          if (itemToken && blacklist.has(itemToken)) return false;
          return true;
        });
      }

      if (prod.id === "discord-nitro-booster" && Array.isArray(poolDoc) && poolDoc.length > 0) {
        const cleanPool = poolDoc.filter((item: any) => {
          const id = String(item.id || "").trim().toLowerCase();
          const em = String(item.email || "").trim().toLowerCase();
          const tok = String(item.token || "").trim().toLowerCase();
          return !blacklist.has(id) && !blacklist.has(em) && (!tok || !blacklist.has(tok));
        });

        if (cleanPool.length > 0) {
          const migrated = cleanPool.map((item: any) => ({
            id: item.id || `inv-nitro-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fields: {
              id: item.email || item.id || "DiscordNitroUser",
              email: item.email,
              password: item.discordPassword || item.password || item.emailPassword,
              emailPassword: item.emailPassword,
              token: item.token,
              domain: item.domain || "Outlook.com",
            },
            addedAt: item.addedAt || new Date().toISOString(),
          }));
          mongoStore.set(`trinitymart_inventory_${prod.id}`, migrated).catch(() => {});
          return migrated;
        }
      }

      return Array.isArray(inv) ? inv : [];
    });

    const all = merged.map((prod, idx) => {
      const p = { ...prod };
      const override = overrides[p.id];
      if (override) {
        Object.assign(p, override);
      }
      if (!p.badge || p.badge === "None") p.badge = undefined;
      if (!p.customLogoUrl) p.customLogoUrl = undefined;
      if (!p.customBgUrl) p.customBgUrl = undefined;

      const inv = inventories[idx] || [];
      const activeInventory = inv.filter((item) => !item.claimedAt);

      if (override?.inStock === false) {
        p.inStock = false;
        p.stockCount = 0;
      } else if (activeInventory.length > 0) {
        p.stockCount =
          override?.manualStock === true && typeof override?.stockCount === "number"
            ? Math.max(activeInventory.length, Number(override.stockCount))
            : activeInventory.length;
        p.inStock = true;
      } else if (override?.stockCount !== undefined) {
        p.stockCount = Math.max(0, Number(override.stockCount));
        p.inStock =
          override?.inStock !== undefined ? Boolean(override.inStock) : p.stockCount > 0;
      } else if (override?.inStock === true) {
        p.inStock = true;
        p.stockCount = Math.max(1, p.stockCount || 1);
      } else if (typeof prod.stockCount === "number" && prod.stockCount > 0) {
        p.stockCount = prod.stockCount;
        p.inStock = prod.inStock ?? true;
      } else {
        p.stockCount = 0;
        p.inStock = false;
      }

      // Security: Strip raw credentials before sending to public buyers
      delete (p as any).inventory;

      const prodReviews = allReviews.filter((r) => r.productId === p.id);
      if (prodReviews.length > 0) {
        p.reviews = prodReviews;
        p.reviewsCount = prodReviews.length;
        const totalRating = prodReviews.reduce(
          (sum: number, r: any) => sum + (Number(r.rating) || 5),
          0
        );
        p.rating = Number((totalRating / prodReviews.length).toFixed(1));
      } else {
        p.reviews = [];
        p.reviewsCount = 0;
        p.rating = 5.0;
      }

      return p;
    });

    return NextResponse.json(
      {
        products: all,
        total: all.length,
        removedIds,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err) {
    const detailed = describeMongoError(err);
    console.error("GET /api/products error:", detailed);
    return NextResponse.json(
      {
        products: [],
        total: 0,
        error: "Unable to connect to catalog database right now. Please try again shortly.",
      },
      { status: 503 }
    );
  }
}

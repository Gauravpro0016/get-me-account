import { NextResponse } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";
import { Product, PRODUCTS as DEFAULT_PRODUCTS, mergeCatalogProducts } from "@/lib/products";
import { getBlacklist } from "@/lib/fulfillment";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";



const CUSTOM_PRODUCTS_KEY = "trinitymart_custom_products";
const REMOVED_PRODUCTS_KEY = "trinitymart_removed_product_ids";
const PRODUCT_OVERRIDES_KEY = "trinitymart_product_overrides";
const REVIEWS_REDIS_KEY = "trinitymart_reviews";

export async function GET() {
  try {
    let customProducts: Product[] = [];
    let removedIds: string[] = [];
    let overrides: Record<string, any> = {};
    let allReviews: any[] = [];

    try {
      customProducts = (await mongoStore.get<Product[]>(CUSTOM_PRODUCTS_KEY)) || [];
    } catch {
      customProducts = [];
    }

    try {
      removedIds = (await mongoStore.get<string[]>(REMOVED_PRODUCTS_KEY)) || [];
    } catch {
      removedIds = [];
    }

    try {
      overrides = (await mongoStore.get<Record<string, any>>(PRODUCT_OVERRIDES_KEY)) || {};
    } catch {
      overrides = {};
    }

    try {
      allReviews = (await mongoStore.get<any[]>(REVIEWS_REDIS_KEY)) || [];
    } catch {
      allReviews = [];
    }

    // Merge custom and default products uniquely by id, filtering out any that were removed
    const merged = mergeCatalogProducts(customProducts, DEFAULT_PRODUCTS, removedIds);

    const blacklist = await getBlacklist();

    // Fetch live inventory for all active products in parallel
    const inventories = await Promise.all(
      merged.map(async (prod) => {
        try {
          let inv = await mongoStore.get<any[]>(`trinitymart_inventory_${prod.id}`);
          if (inv && Array.isArray(inv)) {
            // Filter out any blacklisted or deleted credentials
            const cleanInv = inv.filter((item) => {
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
            return cleanInv;
          }

          // Auto-sync nitro booster from credentials_pool only if clean items exist
          if (prod.id === "discord-nitro-booster") {
            const pool = (await mongoStore.get<any[]>("credentials_pool")) || [];
            if (Array.isArray(pool) && pool.length > 0) {
              const cleanPool = pool.filter((item: any) => {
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
                await mongoStore.set(`trinitymart_inventory_${prod.id}`, migrated);
                return migrated;
              }
            }
          }

          return Array.isArray(inv) ? inv : [];
        } catch {
          return [];
        }
      })
    );

    // Apply database overrides, real stock counts, and real reviews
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

      // Stock resolution prioritizing live database inventory, then admin overrides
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
          override?.inStock !== undefined
            ? Boolean(override.inStock)
            : p.stockCount > 0;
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

      // Real reviews from database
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
        // If no real reviews in database, set to 0 reviews and rating 5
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
    console.error("GET /api/products error:", err);
    return NextResponse.json(
      {
        products: [],
        total: 0,
        error: "Failed to load products catalog",
      },
      { status: 500 }
    );
  }
}

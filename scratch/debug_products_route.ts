import { mongoStore } from "../lib/mongodb-store";
import { PRODUCTS as DEFAULT_PRODUCTS } from "../lib/products";
import { getBlacklist } from "../lib/fulfillment";

async function debugProductsRoute() {
  const redis = mongoStore;
  const CUSTOM_PRODUCTS_KEY = "trinitymart_custom_products";
  const REMOVED_PRODUCTS_KEY = "trinitymart_removed_product_ids";
  const PRODUCT_OVERRIDES_KEY = "trinitymart_product_overrides";
  const REVIEWS_REDIS_KEY = "trinitymart_reviews";

  const customProducts = (await redis.get<any[]>(CUSTOM_PRODUCTS_KEY)) || [];
  const removedIds = (await redis.get<string[]>(REMOVED_PRODUCTS_KEY)) || [];
  const overrides = (await redis.get<Record<string, any>>(PRODUCT_OVERRIDES_KEY)) || {};
  const allReviews = (await redis.get<any[]>(REVIEWS_REDIS_KEY)) || [];

  console.log("Overrides from Redis:", Object.keys(overrides));
  console.log("netflix override:", overrides["netflix-premium-key"]);

  const merged = [...customProducts, ...DEFAULT_PRODUCTS].filter(
    (p) => !removedIds.includes(p.id)
  );

  const blacklist = await getBlacklist();

  const inventories = await Promise.all(
    merged.map(async (prod) => {
      try {
        let inv = await redis.get<any[]>(`trinitymart_inventory_${prod.id}`);
        return Array.isArray(inv) ? inv : [];
      } catch {
        return [];
      }
    })
  );

  const all = merged.map((prod, idx) => {
    const p = { ...prod };
    const override = overrides[p.id];
    if (override) {
      Object.assign(p, override);
    }

    const inv = inventories[idx] || [];
    const activeInventory = inv.filter((item) => !item.claimedAt);

    if (p.id === "netflix-premium-key") {
      console.log("DEBUG netflix-premium-key:");
      console.log("  prod.stockCount:", prod.stockCount);
      console.log("  override:", override);
      console.log("  activeInventory.length:", activeInventory.length);
      console.log("  override?.inStock:", override?.inStock);
      console.log("  override?.stockCount:", override?.stockCount);
    }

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

    if (p.id === "netflix-premium-key") {
      console.log("  Result: inStock =", p.inStock, ", stockCount =", p.stockCount);
    }

    return p;
  });
}

debugProductsRoute().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });

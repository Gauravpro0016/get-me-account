import { NextRequest, NextResponse } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";
import { APP_CONFIG } from "@/lib/config";
import { getBlacklist } from "@/lib/fulfillment";
import { isSuspiciousPayload } from "@/lib/sanitize";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";



const POOL_KEY = "credentials_pool";

// Public endpoint — returns stock availability and public store config
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId") || searchParams.get("id");

    if (productId && isSuspiciousPayload(productId)) {
      return NextResponse.json({ inStock: false, count: 0 }, { status: 400 });
    }

    const blacklist = await getBlacklist();

    if (productId) {
      try {
        let inv = await mongoStore.get<any[]>(`trinitymart_inventory_${productId}`);
        if ((!inv || inv.length === 0) && productId === "discord-nitro-booster") {
          const pool = await mongoStore.get<any[]>(POOL_KEY);
          if (Array.isArray(pool) && pool.length > 0) {
            const cleanPool = pool.filter((item: any) => {
              const id = String(item.id || "").trim().toLowerCase();
              const em = String(item.email || "").trim().toLowerCase();
              const tok = String(item.token || "").trim().toLowerCase();
              return !blacklist.has(id) && !blacklist.has(em) && (!tok || !blacklist.has(tok));
            });

            return NextResponse.json(
              {
                inStock: cleanPool.length > 0,
                count: cleanPool.length,
                productId,
              },
              {
                headers: {
                  "Cache-Control": "no-store, no-cache, must-revalidate",
                },
              }
            );
          }
        }
        // If inventory was empty, check custom products
        if (!inv || inv.length === 0) {
          try {
            const customProducts = (await mongoStore.get<any[]>("trinitymart_custom_products")) || [];
            const prod = customProducts.find((p) => p.id === productId);
            if (prod && Array.isArray(prod.inventory) && prod.inventory.length > 0) {
              inv = prod.inventory;
            }
          } catch {}
        }

        const overrides = (await mongoStore.get<Record<string, any>>("trinitymart_product_overrides")) || {};
        const override = overrides[productId];

        let activeCount = 0;
        if (inv && Array.isArray(inv) && inv.length > 0) {
          const active = inv.filter((item) => {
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
          activeCount = active.length;
        }

        if (activeCount > 0) {
          if (override?.inStock === false) {
            return NextResponse.json(
              { inStock: false, count: 0, productId },
              { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
            );
          }
          return NextResponse.json(
            {
              inStock: true,
              count: override?.manualStock && typeof override?.stockCount === "number"
                ? Math.max(activeCount, Number(override.stockCount))
                : activeCount,
              productId,
            },
            { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
          );
        }

        // If no credentials in inventory, check overrides
        if (override) {
          if (override.inStock === false) {
            return NextResponse.json(
              { inStock: false, count: 0, productId },
              { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
            );
          }
          if (override.stockCount !== undefined) {
            const count = Math.max(0, Number(override.stockCount) || 0);
            return NextResponse.json(
              {
                inStock: override.inStock !== undefined ? Boolean(override.inStock) : count > 0,
                count,
                productId,
              },
              { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
            );
          }
          if (override.inStock === true) {
            return NextResponse.json(
              { inStock: true, count: 1, productId },
              { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
            );
          }
        }

        // Check default product definition
        const defaultProd = (await import("@/lib/products")).PRODUCTS.find((p) => p.id === productId);
        if (defaultProd && defaultProd.stockCount > 0) {
          return NextResponse.json(
            {
              inStock: defaultProd.inStock,
              count: defaultProd.stockCount,
              productId,
            },
            { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
          );
        }

        // If no inventory found for this specific product, return 0 stock!
        return NextResponse.json(
          {
            inStock: false,
            count: 0,
            productId,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate",
            },
          }
        );
      } catch (e) {
        console.warn("Failed to check product inventory:", e);
        return NextResponse.json(
          {
            inStock: false,
            count: 0,
            productId,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate",
            },
          }
        );
      }
    }

    let totalBoosterCount = 0;
    let activePrice = APP_CONFIG.price;
    try {
      const [pool, nitroInv, overrides] = await Promise.all([
        mongoStore.get<any[]>(POOL_KEY),
        mongoStore.get<any[]>("trinitymart_inventory_discord-nitro-booster"),
        mongoStore.get<Record<string, any>>("trinitymart_product_overrides"),
      ]);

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

      totalBoosterCount = Math.max(poolClean.length, invClean.length);
      if (totalBoosterCount === 0 && overrides && overrides["discord-nitro-booster"]?.stockCount !== undefined) {
        totalBoosterCount = Number(overrides["discord-nitro-booster"].stockCount) || 0;
      }

      if (overrides && overrides["discord-nitro-booster"]?.price !== undefined) {
        activePrice = Number(overrides["discord-nitro-booster"].price);
      }
    } catch (e) {
      console.warn("Failed calculating default stock count:", e);
    }

    return NextResponse.json(
      {
        inStock: totalBoosterCount > 0,
        count: totalBoosterCount,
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

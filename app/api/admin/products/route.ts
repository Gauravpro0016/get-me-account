import { NextRequest, NextResponse } from "next/server";
import { mongoStore } from "@/lib/mongodb-store";
import { Product, InventoryItem, PRODUCTS as DEFAULT_PRODUCTS, mergeCatalogProducts } from "@/lib/products";
import {
  DELETED_CREDENTIALS_KEY,
  CLAIMED_CREDENTIALS_KEY,
  markCredentialDeleted,
} from "@/lib/fulfillment";
import { sendDiscordRestockNotification } from "@/lib/discord";
import { sendTelegramRestockNotification } from "@/lib/telegram";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { describeMongoError } from "@/lib/mongodb-client";
import {
  STOCK_LOCKS_KEY,
  pruneAndCountLocks,
  triggerBackgroundStockScan,
} from "@/lib/stock-locks";

export const dynamic = "force-dynamic";

const CUSTOM_PRODUCTS_KEY = "trinitymart_custom_products";
const REMOVED_PRODUCTS_KEY = "trinitymart_removed_product_ids";
const PRODUCT_OVERRIDES_KEY = "trinitymart_product_overrides";
const REVIEWS_REDIS_KEY = "trinitymart_reviews";
export const INVENTORY_KEY = (id: string) => `trinitymart_inventory_${id}`;

async function checkAdminAuth(req: NextRequest): Promise<boolean> {
  const auth = await verifyAdminAuth(req);
  return auth.authenticated;
}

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

// GET: Returns all active products and removed products with live database stock, overrides, and reviews
export async function GET(req: NextRequest) {
  if (!(await checkAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // 1. Batch all catalog + blacklist + active stock locks into ONE MongoDB mget
    const [customRaw, removedRaw, overridesRaw, reviewsRaw, deletedRaw, claimedRaw, locksRaw] =
      await mongoStore.mget<any>(
        CUSTOM_PRODUCTS_KEY,
        REMOVED_PRODUCTS_KEY,
        PRODUCT_OVERRIDES_KEY,
        REVIEWS_REDIS_KEY,
        DELETED_CREDENTIALS_KEY,
        CLAIMED_CREDENTIALS_KEY,
        STOCK_LOCKS_KEY
      );

    const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
    const removedIds: string[] = Array.isArray(removedRaw) ? removedRaw : [];
    const overrides: Record<string, any> =
      overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
    const allReviews: any[] = Array.isArray(reviewsRaw) ? reviewsRaw : [];
    const blacklist = buildBlacklistSet(deletedRaw, claimedRaw);
    const { activeLocks, lockedByProduct, expiredOrderIds } = pruneAndCountLocks(locksRaw);
    if (expiredOrderIds.length > 0 || Object.keys(activeLocks).length > 0) {
      triggerBackgroundStockScan();
    }

    const initialMerged = mergeCatalogProducts(customProducts, DEFAULT_PRODUCTS);

    // 2. Batch all product inventory keys (+ credentials_pool) into ONE MongoDB mget
    const hasNitro = initialMerged.some((p) => p.id === "discord-nitro-booster");
    const invKeys = initialMerged.map((p) => INVENTORY_KEY(p.id));
    if (hasNitro) invKeys.push("credentials_pool");

    const invDocs = invKeys.length > 0 ? await mongoStore.mget<any[]>(invKeys) : [];
    const poolDoc = hasNitro ? invDocs[initialMerged.length] : null;

    const inventories: InventoryItem[][] = initialMerged.map((prod, idx) => {
      const inv = invDocs[idx];
      if (inv && Array.isArray(inv)) {
        const activeOnly = inv.filter((item) => {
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

        if (activeOnly.length !== inv.length) {
          mongoStore.set(INVENTORY_KEY(prod.id), activeOnly).catch(() => {});
        }
        return activeOnly;
      }

      if (prod.inventory && Array.isArray(prod.inventory) && prod.inventory.length > 0) {
        const cleanCustomInv = prod.inventory.filter((item) => {
          if (!item || item.claimedAt) return false;
          const itemId = String(item.id || "").trim().toLowerCase();
          const f = item.fields || {};
          const itemEmail = String(f.email || f.id || "").trim().toLowerCase();
          const itemToken = String(f.token || f.key || "").trim().toLowerCase();
          return (
            !blacklist.has(itemId) &&
            !blacklist.has(itemEmail) &&
            (!itemToken || !blacklist.has(itemToken))
          );
        });
        mongoStore.set(INVENTORY_KEY(prod.id), cleanCustomInv).catch(() => {});
        return cleanCustomInv;
      }

      if (prod.id === "discord-nitro-booster" && Array.isArray(poolDoc) && poolDoc.length > 0) {
        const cleanPool = poolDoc.filter((item: any) => {
          const id = String(item.id || "").trim().toLowerCase();
          const em = String(item.email || "").trim().toLowerCase();
          const tok = String(item.token || "").trim().toLowerCase();
          return !blacklist.has(id) && !blacklist.has(em) && (!tok || !blacklist.has(tok));
        });

        if (cleanPool.length > 0) {
          const migrated: InventoryItem[] = cleanPool.map((item: any) => ({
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
          mongoStore.set(INVENTORY_KEY(prod.id), migrated).catch(() => {});
          return migrated;
        }
      }

      return Array.isArray(inv) ? inv : [];
    });

    const merged = initialMerged.map((prod, idx) => {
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
      p.inventory = activeInventory;

      let rawCount = 0;
      let rawInStock = false;

      if (override?.inStock === false) {
        rawCount = 0;
        rawInStock = false;
      } else if (activeInventory.length > 0) {
        rawCount =
          override?.manualStock === true && typeof override?.stockCount === "number"
            ? Math.max(activeInventory.length, Number(override.stockCount))
            : activeInventory.length;
        rawInStock = true;
      } else if (override?.stockCount !== undefined) {
        rawCount = Math.max(0, Number(override.stockCount));
        rawInStock =
          override?.inStock !== undefined ? Boolean(override.inStock) : rawCount > 0;
      } else if (override?.inStock === true) {
        rawInStock = true;
        rawCount = Math.max(1, prod.stockCount || 1);
      } else if (typeof prod.stockCount === "number" && prod.stockCount > 0) {
        rawCount = prod.stockCount;
        rawInStock = prod.inStock ?? true;
      }

      const locked = lockedByProduct[p.id] || 0;
      const availableCount = rawInStock ? Math.max(0, rawCount - locked) : 0;
      p.stockCount = availableCount;
      p.inStock = availableCount > 0;
      (p as any).lockedStockCount = locked;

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

    const activeProducts = merged.filter((p) => !removedIds.includes(p.id));
    const removedProducts = merged.filter((p) => removedIds.includes(p.id));

    return NextResponse.json({
      success: true,
      customProducts,
      allProducts: activeProducts,
      removedProducts,
      removedIds,
    });
  } catch (err) {
    const detailed = describeMongoError(err);
    console.error("GET /api/admin/products error:", detailed);
    return NextResponse.json(
      { error: `Failed to retrieve products: ${detailed}` },
      { status: 503 }
    );
  }
}

// POST: Add a new custom product with minimal DB round trips
export async function POST(req: NextRequest) {
  if (!(await checkAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      name,
      category,
      price,
      originalPrice,
      badge,
      deliveryType,
      shortDescription,
      description,
      features,
      customFields,
      initialStock,
      bannerGradient,
      iconType,
      customLogoUrl,
      logoSize,
      customBgUrl,
      bgSize,
    } = body;

    if (!name || !price) {
      return NextResponse.json(
        { error: "Product name and price are required" },
        { status: 400 }
      );
    }

    const baseSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "product";
    const slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;

    const stockItems = Array.isArray(initialStock) ? initialStock : [];

    const newProduct: Product = {
      id: slug,
      name: name.trim(),
      category: category || "Gaming",
      badge: badge || undefined,
      price: Number(price),
      originalPrice: Number(originalPrice) || Number(price),
      rating: 5.0,
      reviewsCount: 0,
      shortDescription:
        shortDescription || `Genuine ${name} with instant automated delivery.`,
      description:
        description ||
        `Get instant access to ${name}. Includes authentic credentials and full replacement warranty.`,
      features:
        Array.isArray(features) && features.length > 0
          ? features
          : [
              "100% Genuine Digital License",
              "Instant Automated Delivery",
              "Full Replacement Warranty",
              "24/7 Discord Live Support",
            ],
      deliveryType: deliveryType || "Instant Account ID + Pass",
      warranty: "Full Replacement Warranty",
      inStock: stockItems.length > 0,
      stockCount: stockItems.length,
      tags: [category?.toLowerCase() || "digital", "gaming", "keys"],
      bannerGradient: bannerGradient || "from-blue-600/25 via-cyan-950/40 to-zinc-900",
      iconType: iconType || "key",
      customLogoUrl: customLogoUrl || undefined,
      logoSize: logoSize || "medium",
      customBgUrl: customBgUrl || undefined,
      bgSize: bgSize || "cover",
      reviews: [],
      customFields:
        Array.isArray(customFields) && customFields.length > 0
          ? customFields
          : [
              { id: "id", name: "Account ID / Login", type: "text" },
              { id: "password", name: "Password", type: "password" },
            ],
      inventory: stockItems.map((item: any, idx: number) => ({
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
        fields: typeof item === "object" ? item : { token: String(item) },
        addedAt: new Date().toISOString(),
      })),
      isCustom: true,
    };

    // Single batched read before parallel write
    const hasStock = Boolean(newProduct.inventory && newProduct.inventory.length > 0);
    const readKeys = hasStock
      ? [CUSTOM_PRODUCTS_KEY, DELETED_CREDENTIALS_KEY, CLAIMED_CREDENTIALS_KEY]
      : [CUSTOM_PRODUCTS_KEY];

    const [existingRaw, deletedRaw, claimedRaw] = await mongoStore.mget<any>(readKeys);
    const existing: Product[] = Array.isArray(existingRaw) ? existingRaw : [];
    const updated = [newProduct, ...existing];

    const writeOps: Promise<any>[] = [mongoStore.set(CUSTOM_PRODUCTS_KEY, updated)];

    if (hasStock && newProduct.inventory) {
      writeOps.push(mongoStore.set(INVENTORY_KEY(slug), newProduct.inventory));

      const idsToUnblacklist = new Set<string>();
      for (const item of newProduct.inventory) {
        if (item.id) idsToUnblacklist.add(item.id.trim().toLowerCase());
        const f = (item as any).fields || {};
        if (f.id) idsToUnblacklist.add(String(f.id).trim().toLowerCase());
        if (f.email) idsToUnblacklist.add(String(f.email).trim().toLowerCase());
        if (f.token) idsToUnblacklist.add(String(f.token).trim().toLowerCase());
      }

      if (idsToUnblacklist.size > 0) {
        if (Array.isArray(deletedRaw) && deletedRaw.length > 0) {
          const filtered = deletedRaw.filter(
            (d: string) => d && !idsToUnblacklist.has(String(d).trim().toLowerCase())
          );
          if (filtered.length !== deletedRaw.length) {
            writeOps.push(mongoStore.set(DELETED_CREDENTIALS_KEY, filtered));
          }
        }
        if (Array.isArray(claimedRaw) && claimedRaw.length > 0) {
          const filtered = claimedRaw.filter(
            (c: string) => c && !idsToUnblacklist.has(String(c).trim().toLowerCase())
          );
          if (filtered.length !== claimedRaw.length) {
            writeOps.push(mongoStore.set(CLAIMED_CREDENTIALS_KEY, filtered));
          }
        }
      }

      const newProductImage =
        (newProduct.customBgUrl?.startsWith("http") ? newProduct.customBgUrl : undefined) ||
        (newProduct.customLogoUrl?.startsWith("http") ? newProduct.customLogoUrl : undefined);

      sendDiscordRestockNotification({
        productName: newProduct.name,
        productId: newProduct.id,
        category: newProduct.category,
        unitsAdded: newProduct.inventory.length,
        totalStock: newProduct.inventory.length,
        price: newProduct.price,
        productImage: newProductImage,
        customLogoUrl: newProduct.customLogoUrl,
      }).catch((err) => {
        console.error("[DISCORD] Failed to send restock alert for new product:", err);
      });

      sendTelegramRestockNotification({
        productName: newProduct.name,
        productId: newProduct.id,
        unitsAdded: newProduct.inventory.length,
        totalStock: newProduct.inventory.length,
        price: newProduct.price,
        productImage: newProductImage,
      }).catch((err) => {
        console.error("[TELEGRAM] Failed to send restock alert for new product:", err);
      });
    }

    await Promise.all(writeOps);

    return NextResponse.json({
      success: true,
      product: newProduct,
      totalCustom: updated.length,
    });
  } catch (err: any) {
    const detailed = describeMongoError(err);
    console.error("POST /api/admin/products error:", detailed);
    return NextResponse.json(
      { error: detailed || "Failed to create custom product" },
      { status: 503 }
    );
  }
}

// DELETE: Remove ANY product (custom or default) from store
export async function DELETE(req: NextRequest) {
  if (!(await checkAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Product id is required" }, { status: 400 });
    }

    const [existingCustomRaw, removedRaw] = await mongoStore.mget<any>(
      CUSTOM_PRODUCTS_KEY,
      REMOVED_PRODUCTS_KEY
    );

    const existingCustom: Product[] = Array.isArray(existingCustomRaw) ? existingCustomRaw : [];
    const removedIds: string[] = Array.isArray(removedRaw) ? [...removedRaw] : [];
    const filteredCustom = existingCustom.filter((p) => p.id !== id);

    const writeOps: Promise<any>[] = [];
    if (filteredCustom.length !== existingCustom.length) {
      writeOps.push(mongoStore.set(CUSTOM_PRODUCTS_KEY, filteredCustom));
    }
    if (!removedIds.includes(id)) {
      removedIds.push(id);
      writeOps.push(mongoStore.set(REMOVED_PRODUCTS_KEY, removedIds));
    }

    if (writeOps.length > 0) {
      await Promise.all(writeOps);
    }

    return NextResponse.json({
      success: true,
      deletedId: id,
      totalRemoved: removedIds.length,
    });
  } catch (err) {
    const detailed = describeMongoError(err);
    console.error("DELETE /api/admin/products error:", detailed);
    return NextResponse.json(
      { error: `Failed to remove product: ${detailed}` },
      { status: 503 }
    );
  }
}

// PUT: Add inventory/credentials, update price/stock, edit product, or restore a removed product
export async function PUT(req: NextRequest) {
  if (!(await checkAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { id, price, inStock, newStockItem, restore } = body;

    if (!id) {
      return NextResponse.json({ error: "Product id is required" }, { status: 400 });
    }

    if (restore) {
      const removedRaw = await mongoStore.get<string[]>(REMOVED_PRODUCTS_KEY);
      const removedIds: string[] = Array.isArray(removedRaw) ? removedRaw : [];
      const filtered = removedIds.filter((item) => item !== id);
      await mongoStore.set(REMOVED_PRODUCTS_KEY, filtered);

      return NextResponse.json({
        success: true,
        restoredId: id,
        remainingRemoved: filtered.length,
      });
    }

    // Handle full product edit in ONE batched read + ONE parallel write
    if (body.action === "edit") {
      const {
        name,
        category,
        price: editPrice,
        originalPrice: editOrigPrice,
        stockCount: editStock,
        inStock: editInStock,
        badge: editBadge,
        deliveryType: editDelivery,
        warranty: editWarranty,
        shortDescription: editShortDesc,
        description: editDesc,
        features: editFeatures,
        customFields: editCustomFields,
        bannerGradient,
        iconType,
        customLogoUrl,
        logoSize,
        customBgUrl,
        bgSize,
      } = body;

      const [customRaw, overridesRaw] = await mongoStore.mget<any>(
        CUSTOM_PRODUCTS_KEY,
        PRODUCT_OVERRIDES_KEY
      );

      const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
      const overrides: Record<string, any> =
        overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};

      const writeOps: Promise<any>[] = [];

      const customIndex = customProducts.findIndex((p) => p.id === id);
      if (customIndex !== -1) {
        const prod = { ...customProducts[customIndex] };
        if (name) prod.name = String(name).trim();
        if (category) prod.category = String(category);
        if (editPrice !== undefined) prod.price = Number(editPrice);
        if (editOrigPrice !== undefined) prod.originalPrice = Number(editOrigPrice);
        if (editStock !== undefined) prod.stockCount = Math.max(0, Number(editStock));
        if (editInStock !== undefined) prod.inStock = Boolean(editInStock);
        if (editBadge !== undefined)
          prod.badge = editBadge === "None" || !editBadge ? undefined : editBadge;
        if (editDelivery) prod.deliveryType = editDelivery;
        if (editWarranty) prod.warranty = editWarranty;
        if (editShortDesc !== undefined) prod.shortDescription = String(editShortDesc).trim();
        if (editDesc !== undefined) prod.description = String(editDesc).trim();
        if (Array.isArray(editFeatures)) prod.features = editFeatures;
        if (Array.isArray(editCustomFields)) prod.customFields = editCustomFields;
        if (bannerGradient) prod.bannerGradient = String(bannerGradient);
        if (iconType) prod.iconType = String(iconType);
        if (customLogoUrl !== undefined)
          prod.customLogoUrl = customLogoUrl ? String(customLogoUrl).trim() : undefined;
        if (logoSize !== undefined) prod.logoSize = logoSize;
        if (customBgUrl !== undefined)
          prod.customBgUrl = customBgUrl ? String(customBgUrl).trim() : undefined;
        if (bgSize !== undefined) prod.bgSize = bgSize;

        customProducts[customIndex] = prod;
        writeOps.push(mongoStore.set(CUSTOM_PRODUCTS_KEY, customProducts));
      }

      const existingOverride = overrides[id] || {};
      const newOverride: Record<string, any> = {
        ...existingOverride,
        id,
        ...(name ? { name: String(name).trim() } : {}),
        ...(category ? { category: String(category) } : {}),
        ...(editPrice !== undefined ? { price: Number(editPrice) } : {}),
        ...(editOrigPrice !== undefined ? { originalPrice: Number(editOrigPrice) } : {}),
        ...(editStock !== undefined || editInStock !== undefined
          ? (() => {
              const count =
                editStock !== undefined
                  ? Math.max(0, Number(editStock))
                  : existingOverride.stockCount || 0;
              const isAvail = editInStock !== undefined ? Boolean(editInStock) : count > 0;
              return {
                stockCount: isAvail ? (count > 0 ? count : 1) : 0,
                inStock: isAvail,
                manualStock: true,
              };
            })()
          : {}),
        badge: editBadge === "None" ? "" : editBadge || existingOverride.badge || "",
        ...(editDelivery ? { deliveryType: editDelivery } : {}),
        ...(editWarranty ? { warranty: editWarranty } : {}),
        ...(editShortDesc !== undefined ? { shortDescription: String(editShortDesc).trim() } : {}),
        ...(editDesc !== undefined ? { description: String(editDesc).trim() } : {}),
        ...(Array.isArray(editFeatures) ? { features: editFeatures } : {}),
        ...(Array.isArray(editCustomFields) ? { customFields: editCustomFields } : {}),
        ...(bannerGradient ? { bannerGradient: String(bannerGradient) } : {}),
        ...(iconType ? { iconType: String(iconType) } : {}),
        ...(customLogoUrl !== undefined
          ? { customLogoUrl: customLogoUrl ? String(customLogoUrl).trim() : "" }
          : {}),
        ...(logoSize !== undefined ? { logoSize } : {}),
        ...(customBgUrl !== undefined
          ? { customBgUrl: customBgUrl ? String(customBgUrl).trim() : "" }
          : {}),
        ...(bgSize !== undefined ? { bgSize } : {}),
        updatedAt: new Date().toISOString(),
      };

      overrides[id] = newOverride;
      writeOps.push(mongoStore.set(PRODUCT_OVERRIDES_KEY, overrides));

      await Promise.all(writeOps);

      return NextResponse.json({
        success: true,
        message: `Product "${name || id}" updated successfully in database`,
        updatedProduct: newOverride,
      });
    }

    // Handle deleting an individual stock credential item
    if (body.action === "delete_stock_item") {
      const { inventoryItemId } = body;
      if (!inventoryItemId) {
        return NextResponse.json({ error: "inventoryItemId is required" }, { status: 400 });
      }

      const [invRaw, overridesRaw, customRaw, poolRaw] = await mongoStore.mget<any>(
        INVENTORY_KEY(id),
        PRODUCT_OVERRIDES_KEY,
        CUSTOM_PRODUCTS_KEY,
        "credentials_pool"
      );

      const inventory: InventoryItem[] = Array.isArray(invRaw) ? invRaw : [];
      const targetItem = inventory.find((item) => item.id === inventoryItemId);
      const updatedInventory = inventory.filter((item) => item.id !== inventoryItemId);
      const activeCount = updatedInventory.filter((item) => !item.claimedAt).length;

      const writeOps: Promise<any>[] = [mongoStore.set(INVENTORY_KEY(id), updatedInventory)];

      const identifiersToBlacklist = [inventoryItemId];
      if (targetItem?.fields?.email) identifiersToBlacklist.push(targetItem.fields.email);
      if (targetItem?.fields?.id) identifiersToBlacklist.push(targetItem.fields.id);
      if (targetItem?.fields?.token) identifiersToBlacklist.push(targetItem.fields.token);
      writeOps.push(markCredentialDeleted(identifiersToBlacklist));

      if (Array.isArray(poolRaw) && poolRaw.length > 0) {
        const filteredPool = poolRaw.filter(
          (c: any) =>
            c.id !== inventoryItemId &&
            (!targetItem?.fields?.email ||
              (c.email !== targetItem.fields.email && c.id !== targetItem.fields.email)) &&
            (!targetItem?.fields?.id ||
              (c.email !== targetItem.fields.id && c.id !== targetItem.fields.id))
        );
        if (filteredPool.length !== poolRaw.length) {
          writeOps.push(mongoStore.set("credentials_pool", filteredPool));
        }
      }

      const overrides: Record<string, any> =
        overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
      overrides[id] = {
        ...(overrides[id] || {}),
        id,
        stockCount: activeCount,
        inStock: activeCount > 0,
        updatedAt: new Date().toISOString(),
      };
      writeOps.push(mongoStore.set(PRODUCT_OVERRIDES_KEY, overrides));

      const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
      const cIdx = customProducts.findIndex((p) => p.id === id);
      if (cIdx !== -1) {
        customProducts[cIdx].inventory = updatedInventory;
        customProducts[cIdx].stockCount = activeCount;
        customProducts[cIdx].inStock = activeCount > 0;
        writeOps.push(mongoStore.set(CUSTOM_PRODUCTS_KEY, customProducts));
      }

      await Promise.all(writeOps);

      return NextResponse.json({
        success: true,
        message: "Credential removed from database",
        inventory: updatedInventory,
        stockCount: activeCount,
        inStock: activeCount > 0,
      });
    }

    // Handle adding stock credentials (single item or bulk array)
    const itemsToAdd: Record<string, string>[] = [];
    if (Array.isArray(body.stockItems) && body.stockItems.length > 0) {
      itemsToAdd.push(...body.stockItems);
    } else if (newStockItem && typeof newStockItem === "object") {
      itemsToAdd.push(newStockItem);
    }

    if (itemsToAdd.length > 0) {
      const readKeys = [
        INVENTORY_KEY(id),
        PRODUCT_OVERRIDES_KEY,
        CUSTOM_PRODUCTS_KEY,
        DELETED_CREDENTIALS_KEY,
        CLAIMED_CREDENTIALS_KEY,
      ];
      if (id === "discord-nitro-booster") readKeys.push("credentials_pool");

      const [invRaw, overridesRaw, customRaw, deletedRaw, claimedRaw, poolRaw] =
        await mongoStore.mget<any>(readKeys);

      const inventory: InventoryItem[] = Array.isArray(invRaw) ? invRaw : [];
      const overrides: Record<string, any> =
        overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
      const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];

      const nowIso = new Date().toISOString();
      const newItems: InventoryItem[] = itemsToAdd.map((fields, idx) => ({
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
        fields,
        addedAt: nowIso,
      }));

      const updatedInventory = [...inventory, ...newItems];
      const activeCount = updatedInventory.filter((item) => !item.claimedAt).length;

      overrides[id] = {
        ...(overrides[id] || {}),
        id,
        stockCount: activeCount,
        inStock: activeCount > 0,
        updatedAt: nowIso,
      };

      const writeOps: Promise<any>[] = [
        mongoStore.set(INVENTORY_KEY(id), updatedInventory),
        mongoStore.set(PRODUCT_OVERRIDES_KEY, overrides),
      ];

      const cIdx = customProducts.findIndex((p) => p.id === id);
      if (cIdx !== -1) {
        customProducts[cIdx].inventory = updatedInventory;
        customProducts[cIdx].stockCount = activeCount;
        customProducts[cIdx].inStock = activeCount > 0;
        writeOps.push(mongoStore.set(CUSTOM_PRODUCTS_KEY, customProducts));
      }

      if (id === "discord-nitro-booster") {
        const pool = Array.isArray(poolRaw) ? poolRaw : [];
        const additions = newItems.map((item) => ({
          id: item.id,
          email: item.fields?.email || item.fields?.id || "NitroUser",
          emailPassword: item.fields?.emailPassword,
          discordPassword: item.fields?.discordPassword,
          password: item.fields?.password,
          token: item.fields?.token,
          domain: item.fields?.domain,
          twoFactorKey: item.fields?.twoFactorKey || item.fields?.pin,
          keyweb: item.fields?.keyweb,
          addedAt: item.addedAt,
        }));
        writeOps.push(mongoStore.set("credentials_pool", [...pool, ...additions]));
      }

      const idsToUnblacklist = new Set<string>();
      for (const item of newItems) {
        if (item.id) idsToUnblacklist.add(item.id.trim().toLowerCase());
        const f = item.fields || {};
        if (f.id) idsToUnblacklist.add(String(f.id).trim().toLowerCase());
        if (f.email) idsToUnblacklist.add(String(f.email).trim().toLowerCase());
        if (f.token) idsToUnblacklist.add(String(f.token).trim().toLowerCase());
        if (f.key) idsToUnblacklist.add(String(f.key).trim().toLowerCase());
        if (f.login) idsToUnblacklist.add(String(f.login).trim().toLowerCase());
      }

      if (idsToUnblacklist.size > 0) {
        if (Array.isArray(deletedRaw) && deletedRaw.length > 0) {
          const filtered = deletedRaw.filter(
            (d: string) => d && !idsToUnblacklist.has(String(d).trim().toLowerCase())
          );
          if (filtered.length !== deletedRaw.length) {
            writeOps.push(mongoStore.set(DELETED_CREDENTIALS_KEY, filtered));
          }
        }
        if (Array.isArray(claimedRaw) && claimedRaw.length > 0) {
          const filtered = claimedRaw.filter(
            (c: string) => c && !idsToUnblacklist.has(String(c).trim().toLowerCase())
          );
          if (filtered.length !== claimedRaw.length) {
            writeOps.push(mongoStore.set(CLAIMED_CREDENTIALS_KEY, filtered));
          }
        }
      }

      await Promise.all(writeOps);

      let targetName = id;
      let targetCategory = "Digital Goods";
      let targetPrice: number | string | undefined = overrides[id]?.price;

      const defaultProd = DEFAULT_PRODUCTS.find((p) => p.id === id);
      if (defaultProd) {
        targetName = defaultProd.name;
        targetCategory = defaultProd.category;
        if (targetPrice === undefined) targetPrice = defaultProd.price;
      }
      const customProd = customProducts.find((p) => p.id === id);
      if (customProd) {
        targetName = customProd.name;
        targetCategory = customProd.category;
        if (targetPrice === undefined) targetPrice = customProd.price;
      }
      if (overrides[id]?.name) targetName = overrides[id].name;
      if (overrides[id]?.category) targetCategory = overrides[id].category;

      let targetImage: string | undefined = undefined;
      if (customProd?.customBgUrl?.startsWith("http")) targetImage = customProd.customBgUrl;
      else if (customProd?.customLogoUrl?.startsWith("http")) targetImage = customProd.customLogoUrl;
      else if (overrides[id]?.customBgUrl?.startsWith("http")) targetImage = overrides[id].customBgUrl;
      else if (overrides[id]?.customLogoUrl?.startsWith("http")) targetImage = overrides[id].customLogoUrl;
      else if (defaultProd?.customLogoUrl?.startsWith("http")) targetImage = defaultProd.customLogoUrl;

      sendDiscordRestockNotification({
        productName: targetName,
        productId: id,
        category: targetCategory,
        unitsAdded: newItems.length,
        totalStock: activeCount,
        price: targetPrice,
        productImage: targetImage,
      }).catch((err) => {
        console.error("[DISCORD] Failed to send restock alert:", err);
      });

      sendTelegramRestockNotification({
        productName: targetName,
        productId: id,
        unitsAdded: newItems.length,
        totalStock: activeCount,
        price: targetPrice,
        productImage: targetImage,
      }).catch((err) => {
        console.error("[TELEGRAM] Failed to send restock alert:", err);
      });

      return NextResponse.json({
        success: true,
        message: `Successfully added ${newItems.length} credential(s) to database! Total available: ${activeCount}.`,
        inventory: updatedInventory,
        stockCount: activeCount,
        inStock: activeCount > 0,
      });
    }

    if (price !== undefined || inStock !== undefined) {
      const [overridesRaw, customRaw] = await mongoStore.mget<any>(
        PRODUCT_OVERRIDES_KEY,
        CUSTOM_PRODUCTS_KEY
      );
      const overrides: Record<string, any> =
        overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};
      const existing = overrides[id] || {};
      const newInStock = inStock !== undefined ? Boolean(inStock) : existing.inStock;
      overrides[id] = {
        ...existing,
        id,
        ...(price !== undefined ? { price: Number(price) } : {}),
        ...(inStock !== undefined ? { inStock: newInStock } : {}),
        ...(inStock === true && (!existing.stockCount || existing.stockCount <= 0)
          ? { stockCount: 1, manualStock: true }
          : {}),
        ...(inStock === false ? { stockCount: 0 } : {}),
        updatedAt: new Date().toISOString(),
      };

      const writeOps: Promise<any>[] = [mongoStore.set(PRODUCT_OVERRIDES_KEY, overrides)];

      const customProducts: Product[] = Array.isArray(customRaw) ? customRaw : [];
      const cIdx = customProducts.findIndex((p) => p.id === id);
      if (cIdx !== -1) {
        if (price !== undefined) customProducts[cIdx].price = Number(price);
        if (inStock !== undefined) customProducts[cIdx].inStock = Boolean(inStock);
        writeOps.push(mongoStore.set(CUSTOM_PRODUCTS_KEY, customProducts));
      }

      await Promise.all(writeOps);

      return NextResponse.json({
        success: true,
        message: "Product updated successfully",
      });
    }

    return NextResponse.json({
      success: true,
      message: "Product state unchanged",
    });
  } catch (err: any) {
    const detailed = describeMongoError(err);
    console.error("PUT /api/admin/products error:", detailed);
    return NextResponse.json(
      { error: detailed || "Failed to update product" },
      { status: 503 }
    );
  }
}

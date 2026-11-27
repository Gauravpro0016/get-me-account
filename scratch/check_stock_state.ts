import { mongoStore } from "../lib/mongodb-store";
import { PRODUCTS as DEFAULT_PRODUCTS } from "../lib/products";

async function main() {
  const redis = mongoStore;
  
  console.log("=== CHECKING STOCK STATE IN MONGODB ===");
  
  const overrides = await redis.get<Record<string, any>>("trinitymart_product_overrides") || {};
  console.log("\n1. Product Overrides:");
  console.log(JSON.stringify(overrides, null, 2));

  const customProds = await redis.get<any[]>("trinitymart_custom_products") || [];
  console.log(`\n2. Custom Products Count: ${customProds.length}`);
  customProds.forEach((p: any) => {
    console.log(` - ${p.id} (${p.name}): inStock=${p.inStock}, stockCount=${p.stockCount}, inv=${p.inventory?.length || 0}`);
  });

  const pool = await redis.get<any[]>("credentials_pool") || [];
  console.log(`\n3. Credentials Pool Count: ${pool.length}`);

  console.log("\n4. Inventories for default products:");
  for (const prod of DEFAULT_PRODUCTS) {
    const inv = await redis.get<any[]>(`trinitymart_inventory_${prod.id}`);
    const override = overrides[prod.id];
    console.log(` - ${prod.id} (${prod.name}):`);
    console.log(`    Default: inStock=${prod.inStock}, stockCount=${prod.stockCount}`);
    console.log(`    DB Inv: ${inv ? inv.length : "null"}`);
    console.log(`    Override: inStock=${override?.inStock}, stockCount=${override?.stockCount}, manualStock=${override?.manualStock}`);
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });

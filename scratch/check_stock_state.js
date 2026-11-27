const { MongoClient } = require("mongodb");
const dns = require("dns");
try { dns.setServers(["8.8.8.8", "1.1.1.1"]); } catch {}

const uri = "mongodb://gauravpro0016_db_user:EIRJVdaPUxTexNO1@ac-tpt4kh4-shard-00-00.xpkxje0.mongodb.net:27017,ac-tpt4kh4-shard-00-01.xpkxje0.mongodb.net:27017,ac-tpt4kh4-shard-00-02.xpkxje0.mongodb.net:27017/trinitymart?ssl=true&replicaSet=atlas-gzaab9-shard-0&authSource=admin&retryWrites=true&w=majority";

async function main() {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db("trinitymart");
  const col = db.collection("trinitymart_kv");

  console.log("=== CHECKING STOCK & INVENTORY DETAILS ===");
  const docs = await col.find({}).toArray();
  for (const doc of docs) {
    const k = doc._id;
    if (k.startsWith("trinitymart_inventory_") || k === "trinitymart_product_overrides" || k === "credentials_pool" || k === "trinitymart_custom_products") {
      let preview = doc.value;
      if (typeof preview === "string") {
        try { preview = JSON.parse(preview); } catch {}
      }
      if (Array.isArray(preview)) {
        console.log(`[KEY] ${k}: Array(${preview.length})`);
        if (preview.length > 0 && preview.length <= 5) {
          console.log(JSON.stringify(preview, null, 2));
        } else if (preview.length > 5) {
          console.log(`  Sample item:`, JSON.stringify(preview[0]));
        }
      } else {
        console.log(`[KEY] ${k}:`, JSON.stringify(preview, null, 2));
      }
    }
  }
  await client.close();
}

main().catch(console.error);

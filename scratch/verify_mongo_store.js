const fs = require('fs');
const path = require('path');
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}

const envPath = path.resolve(__dirname, '..', '.env.local');
if (fs.existsSync(envPath)) {
  const env = fs.readFileSync(envPath, 'utf-8');
  env.split(/\r?\n/).forEach(l => {
    const m = l.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (m) {
      let val = (m[2] || '').trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[m[1]] = val;
    }
  });
}

const { MongoClient } = require('mongodb');

async function test() {
  console.log("=== Testing MongoDB Connection & Keys ===");
  const uri = process.env.MONGODB_URI;
  console.log("URI found:", uri ? "Yes (hidden)" : "No");

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db();
  const col = db.collection('trinitymart_kv');

  const docs = await col.find({}).toArray();
  console.log(`Found ${docs.length} keys in collection trinitymart_kv:`);
  for (const doc of docs) {
    const summary = Array.isArray(doc.value) 
      ? `Array(${doc.value.length})` 
      : typeof doc.value === 'object' && doc.value !== null 
        ? `Object(${Object.keys(doc.value).length} keys)` 
        : String(doc.value).slice(0, 40);
    console.log(` - Key: "${doc._id}" [${doc.type}] -> ${summary}`);
  }

  await client.close();
  console.log("=== All MongoDB Checks Passed! ===");
}

test().catch(err => {
  console.error("Test failed:", err);
  process.exit(1);
});

/**
 * Trinitymart Database Migration to MongoDB
 * 
 * Usage:
 *   node scratch/migrate_to_mongodb.js [MONGODB_URI]
 * 
 * Automatically:
 * 1. Connects to MongoDB.
 * 2. Attempts to pull live data from Upstash Redis if unblocked.
 * 3. If Upstash is suspended, safely falls back to local seed data
 *    (credentials-pool.json, default products, coupons, and inventory).
 */

const fs = require('fs');
const path = require('path');
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}
const { MongoClient } = require('mongodb');
let UpstashRedis = null;
try {
  UpstashRedis = require('@upstash/redis').Redis;
} catch {}

// Load environment variables from .env.local
function loadEnv() {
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
}

loadEnv();

const mongoUri = process.argv[2] || process.env.MONGODB_URI || process.env.MONGO_URI;

if (!mongoUri) {
  console.error(`
[ERROR] Missing MongoDB Connection URI.
Please provide your MongoDB connection string:
  node scratch/migrate_to_mongodb.js "mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/trinitymart?retryWrites=true&w=majority"
Or add MONGODB_URI to your .env.local file.
`);
  process.exit(1);
}

async function run() {
  console.log('=== Trinitymart MongoDB Migration ===');
  console.log(`Connecting to MongoDB...`);

  const client = new MongoClient(mongoUri);
  await client.connect();
  const db = client.db();
  const collection = db.collection('trinitymart_kv');

  // Ensure TTL index
  await collection.createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, sparse: true, background: true }
  );
  console.log('✓ Connected to MongoDB. Indexes verified.');

  // Try to connect to Upstash Redis to see if we can get previous data
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  let migratedFromUpstash = false;

  if (upstashUrl && upstashToken) {
    try {
      console.log(`Testing Upstash Redis connection (${upstashUrl})...`);
      const upstash = new UpstashRedis({ url: upstashUrl, token: upstashToken });
      const ping = await upstash.ping();
      console.log(`✓ Upstash Redis is active (${ping}). Extracting all live data...`);

      const keys = await upstash.keys('*');
      console.log(`Found ${keys.length} keys in Upstash Redis.`);

      let count = 0;
      for (const key of keys) {
        try {
          const type = await upstash.type(key);
          const ttl = await upstash.ttl(key);
          const expiresAt = ttl > 0 ? new Date(Date.now() + ttl * 1000) : undefined;
          let value = null;

          if (type === 'string') {
            value = await upstash.get(key);
          } else if (type === 'hash') {
            value = await upstash.hgetall(key);
          } else if (type === 'set') {
            value = await upstash.smembers(key);
          } else if (type === 'list') {
            value = await upstash.lrange(key, 0, -1);
          } else {
            value = await upstash.get(key);
          }

          const updateDoc = {
            $set: {
              value,
              type,
              updatedAt: new Date(),
              ...(expiresAt ? { expiresAt } : {}),
            },
          };
          if (!expiresAt) {
            updateDoc.$unset = { expiresAt: '' };
          }

          await collection.updateOne({ _id: key }, updateDoc, { upsert: true });
          console.log(`  ✓ Transferred [${type}] ${key}`);
          count++;
        } catch (e) {
          console.warn(`  ✗ Failed key ${key}:`, e.message || e);
        }
      }

      console.log(`\n🎉 Successfully migrated ${count} keys from Upstash to MongoDB!`);
      migratedFromUpstash = true;
    } catch (err) {
      console.warn(`\n[NOTE] Could not fetch directly from Upstash: ${err.message || err}`);
      console.log('Proceeding to restore data from local repository backup...');
    }
  }

  // If Upstash was suspended or empty, seed from local repository data
  if (!migratedFromUpstash) {
    console.log('\n--- Seeding from Local Repository Backups ---');

    // 1. Credentials Pool
    const poolPath = path.resolve(__dirname, '..', 'credentials-pool.json');
    let pool = [];
    if (fs.existsSync(poolPath)) {
      try {
        pool = JSON.parse(fs.readFileSync(poolPath, 'utf-8'));
        console.log(`Found ${pool.length} accounts in credentials-pool.json`);
      } catch (e) {
        console.warn('Could not parse credentials-pool.json:', e.message);
      }
    }

    if (pool.length > 0) {
      await collection.updateOne(
        { _id: 'credentials_pool' },
        { $set: { value: pool, type: 'string', updatedAt: new Date() } },
        { upsert: true }
      );
      console.log('✓ Restored credentials_pool into MongoDB');

      // 2. Nitro Inventory
      const converted = pool.map(item => ({
        id: item.id || `inv-nitro-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fields: {
          id: item.email || item.id || 'DiscordNitroUser',
          email: item.email,
          password: item.discordPassword || item.password || item.emailPassword,
          emailPassword: item.emailPassword,
          token: item.token,
          domain: item.domain || 'outlook.com',
        },
        addedAt: item.addedAt || new Date().toISOString(),
      }));

      await collection.updateOne(
        { _id: 'trinitymart_inventory_discord-nitro-booster' },
        { $set: { value: converted, type: 'string', updatedAt: new Date() } },
        { upsert: true }
      );
      console.log(`✓ Restored trinitymart_inventory_discord-nitro-booster with ${converted.length} stock items`);

      // 3. Product overrides
      const overrides = {
        'discord-nitro-booster': {
          id: 'discord-nitro-booster',
          stockCount: converted.length,
          inStock: converted.length > 0,
          updatedAt: new Date().toISOString(),
        },
      };

      await collection.updateOne(
        { _id: 'trinitymart_product_overrides' },
        { $set: { value: overrides, type: 'string', updatedAt: new Date() } },
        { upsert: true }
      );
      console.log('✓ Restored trinitymart_product_overrides');
    }

    // 4. Default Coupons
    const defaultCoupons = [
      {
        id: 'coup_welcome10',
        code: 'WELCOME10',
        discountType: 'percentage',
        discountValue: 10,
        minOrderAmount: 0,
        maxDiscountAmount: 100,
        maxUses: 500,
        usedCount: 0,
        active: true,
        createdAt: new Date().toISOString(),
        description: 'Welcome discount - 10% off for all customers',
      },
      {
        id: 'coup_trinity5',
        code: 'TRINITY5',
        discountType: 'flat',
        discountValue: 5,
        minOrderAmount: 10,
        maxUses: 1000,
        usedCount: 0,
        active: true,
        createdAt: new Date().toISOString(),
        description: 'Flat ₹5 discount on orders of ₹10 or more',
      },
    ];

    await collection.updateOne(
      { _id: 'trinitymart_coupons' },
      { $set: { value: defaultCoupons, type: 'string', updatedAt: new Date() } },
      { upsert: true }
    );
    console.log('✓ Restored default coupons (WELCOME10, TRINITY5)');
  }

  // Summary
  const allDocs = await collection.find({}).toArray();
  console.log(`\n==============================================`);
  console.log(`🎉 MongoDB Setup Complete! Total keys in MongoDB: ${allDocs.length}`);
  console.log(`Keys stored:`, allDocs.map(d => d._id));
  console.log(`==============================================\n`);

  await client.close();
}

run().catch(err => {
  console.error('[FATAL ERROR]:', err);
  process.exit(1);
});

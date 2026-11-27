/**
 * Upstash Redis Database Migration Script
 * 
 * Transfers all keys, values, and data types from Old Database to New Database.
 * 
 * Usage:
 *   node scratch/migrate_database.js <NEW_REST_URL> <NEW_REST_TOKEN> [OLD_REST_URL] [OLD_REST_TOKEN]
 * 
 * If OLD credentials are omitted, it reads them from .env.local.
 */

const fs = require('fs');
const path = require('path');
const { Redis } = require('@upstash/redis');

// Load .env.local if present
function loadEnv() {
  const envPath = path.resolve(__dirname, '..', '.env.local');
  if (fs.existsSync(envPath)) {
    const env = fs.readFileSync(envPath, 'utf-8');
    env.split('\n').forEach(l => {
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

const args = process.argv.slice(2);
const newUrl = args[0] || process.env.NEW_UPSTASH_REDIS_REST_URL;
const newToken = args[1] || process.env.NEW_UPSTASH_REDIS_REST_TOKEN;
const oldUrl = args[2] || process.env.UPSTASH_REDIS_REST_URL;
const oldToken = args[3] || process.env.UPSTASH_REDIS_REST_TOKEN;

if (!newUrl || !newToken) {
  console.error(`
Usage:
  node scratch/migrate_database.js <NEW_URL> <NEW_TOKEN> [OLD_URL] [OLD_TOKEN]

Or define in environment:
  NEW_UPSTASH_REDIS_REST_URL=...
  NEW_UPSTASH_REDIS_REST_TOKEN=...
`);
  process.exit(1);
}

const oldRedis = new Redis({ url: oldUrl, token: oldToken });
const newRedis = new Redis({ url: newUrl, token: newToken });

async function migrate() {
  console.log('--- Database Migration Starting ---');
  console.log(`Source DB: ${oldUrl}`);
  console.log(`Destination DB: ${newUrl}`);

  // Test target DB connectivity
  try {
    const pingRes = await newRedis.ping();
    console.log(`Destination DB connected successfully: ${pingRes}`);
  } catch (err) {
    console.error(`Failed to connect to Destination DB:`, err.message || err);
    process.exit(1);
  }

  // Test source DB connectivity
  let allKeys = [];
  try {
    allKeys = await oldRedis.keys('*');
    console.log(`Found ${allKeys.length} keys in source database.`);
  } catch (err) {
    console.error(`
[ERROR] Source database could not be read:
${err.message || err}

If your source database is suspended due to bandwidth limits, Upstash blocks API requests.
To unblock:
1. Log into https://console.upstash.com
2. Click your database and enable "Auto Upgrade" / Pay As You Go or temporarily upgrade.
3. Re-run this migration script to transfer all data.
`);
    process.exit(1);
  }

  if (allKeys.length === 0) {
    console.log('No keys found to migrate.');
    return;
  }

  console.log(`\nMigrating ${allKeys.length} keys...`);
  let successCount = 0;
  let failCount = 0;

  for (const key of allKeys) {
    try {
      const type = await oldRedis.type(key);
      const ttl = await oldRedis.ttl(key);

      if (type === 'string') {
        const val = await oldRedis.get(key);
        if (ttl > 0) {
          await newRedis.set(key, val, { ex: ttl });
        } else {
          await newRedis.set(key, val);
        }
      } else if (type === 'hash') {
        const hash = await oldRedis.hgetall(key);
        if (hash && Object.keys(hash).length > 0) {
          await newRedis.hset(key, hash);
          if (ttl > 0) await newRedis.expire(key, ttl);
        }
      } else if (type === 'set') {
        const members = await oldRedis.smembers(key);
        if (members && members.length > 0) {
          await newRedis.sadd(key, ...members);
          if (ttl > 0) await newRedis.expire(key, ttl);
        }
      } else if (type === 'list') {
        const items = await oldRedis.lrange(key, 0, -1);
        if (items && items.length > 0) {
          await newRedis.del(key);
          await newRedis.rpush(key, ...items);
          if (ttl > 0) await newRedis.expire(key, ttl);
        }
      } else {
        // Fallback for json / other objects stored via upstash get
        const raw = await oldRedis.get(key);
        if (raw !== null) {
          if (ttl > 0) {
            await newRedis.set(key, raw, { ex: ttl });
          } else {
            await newRedis.set(key, raw);
          }
        }
      }

      console.log(`✓ Migrated [${type}] ${key}`);
      successCount++;
    } catch (err) {
      console.error(`✗ Failed migrating ${key}:`, err.message || err);
      failCount++;
    }
  }

  console.log('\n--- Migration Finished ---');
  console.log(`Successfully migrated: ${successCount} keys`);
  if (failCount > 0) {
    console.log(`Failed: ${failCount} keys`);
  }
}

migrate().catch(console.error);

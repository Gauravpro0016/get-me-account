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

async function test() {
  console.log("=== Testing Admin Orders Internal Logic ===");
  try {
    const { redis } = require('../lib/redis');
    console.log("Testing redis.get('trinitymart_orders_history')...");
    const orders = await redis.get('trinitymart_orders_history');
    console.log("Orders retrieved:", orders);

    console.log("Testing redis.smembers('admin_active_sessions')...");
    const sessions = await redis.smembers('admin_active_sessions');
    console.log("Sessions retrieved:", sessions);
  } catch (err) {
    console.error("Caught error in test:", err);
  }
}

test();

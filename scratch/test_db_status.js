const fs = require('fs');
const env = fs.readFileSync('.env.local', 'utf-8');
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

const { Redis } = require('@upstash/redis');
const r = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

async function test() {
  try {
    const ping = await r.ping();
    console.log('PING SUCCESS:', ping);
    const keys = await r.keys('*');
    console.log('KEYS FOUND:', keys);
  } catch (err) {
    console.error('ERROR CONNECTING:', err.message || err);
  }
}

test();

import { mongoStore as redis } from '../lib/mongodb-store';
import { getKvCollection, getMongoClient } from '../lib/mongodb-client';
import {
  getAllOrders,
  getOrderById,
  recordNewOrder,
  getBlacklist,
} from '../lib/fulfillment';
import {
  createAdminSession,
  getAllAdminSessions,
  destroyAdminSession,
} from '../lib/admin-auth';
import { getMaintenanceConfig } from '../lib/maintenance';
import { getAllCoupons, validateCoupon } from '../lib/coupons';

async function runTests() {
  console.log('========================================================');
  console.log('🧪 RUNNING COMPREHENSIVE TRINITYMART DATABASE TEST SUITE');
  console.log('========================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void>) {
    try {
      process.stdout.write(`Testing: ${name}... `);
      await fn();
      console.log('✅ PASSED');
      passed++;
    } catch (err: any) {
      console.log(`❌ FAILED: ${err.message || err}`);
      console.error(err);
      failed++;
    }
  }

  // 1. Basic Connection
  await test('MongoDB Connection & ping', async () => {
    const res = await redis.ping();
    if (res !== 'PONG') throw new Error(`Expected PONG, got ${res}`);
  });

  // 2. Set & Get (String)
  await test('Redis set & get (string)', async () => {
    await redis.set('test_str', 'hello world');
    const val = await redis.get<string>('test_str');
    if (val !== 'hello world') throw new Error(`Expected 'hello world', got '${val}'`);
    await redis.del('test_str');
  });

  // 3. Set & Get (JSON Object & Array)
  await test('Redis set & get (object & array)', async () => {
    const obj = { foo: 'bar', num: 42, active: true };
    await redis.set('test_obj', obj);
    const retrievedObj = await redis.get<typeof obj>('test_obj');
    if (retrievedObj?.foo !== 'bar' || retrievedObj?.num !== 42) {
      throw new Error(`Object mismatch: ${JSON.stringify(retrievedObj)}`);
    }

    const arr = [1, 2, 'three', { four: 4 }];
    await redis.set('test_arr', arr);
    const retrievedArr = await redis.get<any[]>('test_arr');
    if (retrievedArr?.length !== 4 || retrievedArr[2] !== 'three') {
      throw new Error(`Array mismatch: ${JSON.stringify(retrievedArr)}`);
    }

    await redis.del('test_obj', 'test_arr');
  });

  // 4. Set with Options (NX, XX, EX)
  await test('Redis set options (NX, XX, EX)', async () => {
    await redis.del('test_opt');

    // NX on non-existent key -> should succeed
    const res1 = await redis.set('test_opt', 'first', { nx: true });
    if (res1 !== 'OK') throw new Error(`Expected OK for NX on missing key, got ${res1}`);

    // NX on existing key -> should return null
    const res2 = await redis.set('test_opt', 'second', { nx: true });
    if (res2 !== null) throw new Error(`Expected null for NX on existing key, got ${res2}`);

    // XX on existing key -> should succeed
    const res3 = await redis.set('test_opt', 'updated', { xx: true });
    if (res3 !== 'OK') throw new Error(`Expected OK for XX on existing key, got ${res3}`);

    // EX expiration
    await redis.set('test_ex', 'temporary', { ex: 5 });
    const ttl = await redis.ttl('test_ex');
    if (ttl <= 0 || ttl > 5) throw new Error(`Expected TTL between 1 and 5, got ${ttl}`);

    await redis.del('test_opt', 'test_ex');
  });

  // 5. Incr & Expire
  await test('Redis incr & expire', async () => {
    await redis.del('test_counter');
    const v1 = await redis.incr('test_counter');
    if (v1 !== 1) throw new Error(`Expected 1, got ${v1}`);
    const v2 = await redis.incr('test_counter');
    if (v2 !== 2) throw new Error(`Expected 2, got ${v2}`);

    await redis.expire('test_counter', 60);
    const ttl = await redis.ttl('test_counter');
    if (ttl <= 0 || ttl > 60) throw new Error(`Expected TTL > 0 and <= 60, got ${ttl}`);

    await redis.del('test_counter');
  });

  // 6. Hashes (hset, hgetall, hincrby)
  await test('Redis hashes (hset, hgetall, hincrby)', async () => {
    await redis.del('test_hash');
    await redis.hset('test_hash', { field1: 'val1', counter: 10 });
    const hash = await redis.hgetall<any>('test_hash');
    if (hash?.field1 !== 'val1' || hash?.counter !== 10) {
      throw new Error(`Hash mismatch: ${JSON.stringify(hash)}`);
    }

    const newCounter = await redis.hincrby('test_hash', 'counter', 5);
    if (newCounter !== 15) throw new Error(`Expected 15, got ${newCounter}`);

    const updatedHash = await redis.hgetall<any>('test_hash');
    if (updatedHash?.counter !== 15) {
      throw new Error(`Updated hash mismatch: ${JSON.stringify(updatedHash)}`);
    }

    await redis.del('test_hash');
  });

  // 7. Sets (sadd, sismember, smembers, srem)
  await test('Redis sets (sadd, sismember, smembers, srem)', async () => {
    await redis.del('test_set');
    await redis.sadd('test_set', 'apple', 'banana', 'cherry');

    const isMember = await redis.sismember('test_set', 'banana');
    if (isMember !== 1) throw new Error(`Expected banana to be member (1), got ${isMember}`);

    const isNotMember = await redis.sismember('test_set', 'grape');
    if (isNotMember !== 0) throw new Error(`Expected grape NOT member (0), got ${isNotMember}`);

    const members = await redis.smembers<string[]>('test_set');
    if (members.length !== 3 || !members.includes('apple')) {
      throw new Error(`Expected 3 members, got ${JSON.stringify(members)}`);
    }

    await redis.srem('test_set', 'banana');
    const membersAfterRem = await redis.smembers<string[]>('test_set');
    if (membersAfterRem.includes('banana') || membersAfterRem.length !== 2) {
      throw new Error(`srem failed, members: ${JSON.stringify(membersAfterRem)}`);
    }

    await redis.del('test_set');
  });

  // 8. Wildcard Keys
  await test('Redis keys wildcard pattern', async () => {
    await redis.set('pattern:a', '1');
    await redis.set('pattern:b', '2');
    await redis.set('other:c', '3');

    const matched = await redis.keys('pattern:*');
    if (!matched.includes('pattern:a') || !matched.includes('pattern:b') || matched.includes('other:c')) {
      throw new Error(`Pattern matching failed: ${JSON.stringify(matched)}`);
    }

    await redis.del('pattern:a', 'pattern:b', 'other:c');
  });

  // 9. Feature: Maintenance Mode
  await test('Feature: Maintenance Mode config', async () => {
    const config = await getMaintenanceConfig();
    if (typeof config.enabled !== 'boolean') {
      throw new Error(`Expected boolean enabled, got ${config.enabled}`);
    }
  });

  // 10. Feature: Coupons
  await test('Feature: Coupons list & validation', async () => {
    const coupons = await getAllCoupons();
    if (!Array.isArray(coupons)) throw new Error('Expected array of coupons');

    // Test validating default coupon WELCOME10 if present
    const res = await validateCoupon('WELCOME10', 100);
    if (!res.valid && coupons.length > 0) {
      console.log(` (Note: WELCOME10 validation: ${res.error}) `);
    }
  });

  // 11. Feature: Products & Inventory
  await test('Feature: Products & Live Inventory lookup', async () => {
    const { GET } = await import('../app/api/products/route');
    const res = await GET();
    const data = await res.json();
    if (!data.products || !Array.isArray(data.products) || data.products.length === 0) {
      throw new Error(`Expected products array, got ${data?.products?.length}`);
    }
    const nitro = data.products.find((p: any) => p.id === 'discord-nitro-booster');
    if (!nitro) throw new Error('Default product discord-nitro-booster not found');
    console.log(` (Nitro stock: ${nitro.stockCount}, inStock: ${nitro.inStock}) `);
  });

  // 12. Feature: Blacklist
  await test('Feature: Credentials blacklist check', async () => {
    const bl = await getBlacklist();
    if (!(bl instanceof Set)) throw new Error('Expected Set for blacklist');
  });

  // 13. Feature: Admin Sessions
  await test('Feature: Admin Sessions creation & lookup', async () => {
    const mockReq = {
      headers: new Headers({
        'user-agent': 'TestRunner/1.0',
        'x-forwarded-for': '127.0.0.1',
      }),
      cookies: {
        get: () => undefined,
      },
    } as any;

    const session = await createAdminSession(mockReq);
    if (!session || !session.id) throw new Error('Failed to create admin session');

    const allSessions = await getAllAdminSessions();
    const found = allSessions.find((s) => s.id === session.id);
    if (!found) throw new Error('Created session not found in getAllAdminSessions');

    await destroyAdminSession(session.id);
    const allAfter = await getAllAdminSessions();
    if (allAfter.some((s) => s.id === session.id)) {
      throw new Error('Session still present after destroyAdminSession');
    }
  });

  // 14. Feature: Orders History
  await test('Feature: Orders History lookup', async () => {
    const orders = await getAllOrders();
    if (!Array.isArray(orders)) throw new Error('Expected array of orders');
    console.log(` (Total orders in DB: ${orders.length}) `);
  });

  console.log('\n========================================================');
  console.log(`🏁 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('========================================================\n');

  const client = await getMongoClient();
  await client.close();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

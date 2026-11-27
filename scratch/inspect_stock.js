const { MongoClient } = require('mongodb');
const fs = require('fs');

const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/MONGODB_URI=([^\r\n]+)/);
const uri = m[1].replace(/['"]/g, '');
const client = new MongoClient(uri);

async function inspect() {
  await client.connect();
  const db = client.db('trinitymart');
  const docs = await db.collection('trinitymart_kv').find({
    _id: { $regex: 'inventory|override|pool|product' }
  }).toArray();

  for (const d of docs) {
    console.log(`\n=================== Key: "${d._id}" ===================`);
    console.log(JSON.stringify(d.value, null, 2));
  }
  await client.close();
}

inspect().catch(console.error);

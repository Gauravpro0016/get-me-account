const fs = require('fs');
const path = require('path');

function getFiles(dir, files = []) {
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of items) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (item.name !== 'node_modules' && item.name !== '.next' && item.name !== '.git') {
        getFiles(full, files);
      }
    } else if (item.name.endsWith('.ts') || item.name.endsWith('.tsx') || item.name.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

const files = [...getFiles(path.resolve('app')), ...getFiles(path.resolve('lib'))];
const methodCalls = new Map();

for (const f of files) {
  const content = fs.readFileSync(f, 'utf8');
  // Match redis.xxx(
  const matches = content.matchAll(/redis\.([a-zA-Z0-9_]+)\s*\(/g);
  for (const m of matches) {
    const method = m[1];
    if (!methodCalls.has(method)) methodCalls.set(method, []);
    methodCalls.get(method).push(path.relative(process.cwd(), f));
  }
}

console.log('All redis methods called in app/ and lib/:');
for (const [method, fileList] of methodCalls.entries()) {
  console.log(`- ${method}: called in ${new Set(fileList).size} files`);
}

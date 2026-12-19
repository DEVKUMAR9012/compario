import { readdirSync, statSync } from 'node:fs';

const assets = new URL('../dist/assets/', import.meta.url);
const chunks = readdirSync(assets)
  .filter(name => name.endsWith('.js'))
  .map(name => ({ name, bytes: statSync(new URL(name, assets)).size }))
  .sort((a, b) => b.bytes - a.bytes);

if (!chunks.length) throw new Error('No JS chunks found. Run npm run build first.');
console.log('Largest JS chunk', chunks[0]);
const oversized = chunks.filter(chunk => chunk.bytes >= 400_000);
if (oversized.length) {
  console.error('Each JS chunk must be under 400 kB before compression.', oversized);
  process.exitCode = 1;
}

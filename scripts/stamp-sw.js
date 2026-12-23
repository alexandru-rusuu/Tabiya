// Gives a deployed copy of the site its service-worker version and the hash of every file, so that an update only
// downloads what changed. Run by the Pages workflow: node scripts/stamp-sw.js _site <version>
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , dir, version] = process.argv;
if (!dir || !/^[\w.-]+$/.test(version || '')) throw new Error('Usage: node scripts/stamp-sw.js <folder> <version>');

const hashes = {};
for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  const path = join(f.parentPath, f.name).slice(join(dir, '/').length).replaceAll('\\', '/');
  if (!f.isFile() || path === 'sw.js' || path.startsWith('.') || path.startsWith('assets/voice/')) continue;
  hashes[path] = createHash('sha256').update(readFileSync(join(dir, path))).digest('base64url').slice(0, 10);
}

const file = join(dir, 'sw.js');
let src = readFileSync(file, 'utf8');
for (const [from, to] of [["const VERSION = 'dev';", `const VERSION = '${version}';`], ['const HASHES = {};', `const HASHES = ${JSON.stringify(hashes)};`]]) {
  if (!src.includes(from)) throw new Error(`sw.js has no "${from}"`);
  src = src.replace(from, () => to);
}
writeFileSync(file, src);
console.log(`sw.js is version ${version}, ${Object.keys(hashes).length} files hashed`);

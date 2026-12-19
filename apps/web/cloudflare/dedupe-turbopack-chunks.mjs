// Turbopack writes one copy of the shared module graph per route entry (the copies differ only in
// their sourceMappingURL comment), so the OpenNext server bundle holds the same code dozens of
// times. Run after `next build` and before OpenNext bundles .next: each duplicate chunk becomes a
// one-line re-export of the first copy. Chunk loading is by module id, so a re-exported chunk
// installs exactly the factories the original would have. Only the Cloudflare build runs this;
// Vercel serves the untouched .next output.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// OpenNext copies traced files from the standalone output, so that is the tree that must be rewritten.
const chunkRoots = ['.next/standalone/apps/web/.next/server/chunks', '.next/server/chunks'].map(
  (path) => join(appDir, path),
);
const REEXPORT = /^module\.exports=require\("[^"]+"\);\n$/;
const SOURCE_MAP_COMMENT = /\/\/# sourceMappingURL=.*$/m;

function listChunks(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listChunks(path));
    else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.includes('[turbopack]')) {
      files.push(path);
    }
  }
  return files.sort();
}

let rewritten = 0;
let savedBytes = 0;
for (const chunksDir of chunkRoots.filter((dir) => existsSync(dir))) {
  const firstByHash = new Map();
  for (const path of listChunks(chunksDir)) {
    const body = readFileSync(path, 'latin1');
    if (REEXPORT.test(body)) continue;
    const hash = createHash('sha256').update(body.replace(SOURCE_MAP_COMMENT, '')).digest('hex');
    const original = firstByHash.get(hash);
    if (!original) {
      firstByHash.set(hash, path);
      continue;
    }
    const specifier = relative(dirname(path), original).replaceAll('\\', '/');
    const reexport = `module.exports=require(${JSON.stringify(specifier.startsWith('.') ? specifier : `./${specifier}`)});\n`;
    writeFileSync(path, reexport);
    rewritten += 1;
    savedBytes += body.length - reexport.length;
  }
}
process.stdout.write(
  `dedupe-turbopack-chunks: replaced ${rewritten} duplicate chunk files, ${(savedBytes / 1024 / 1024).toFixed(1)} MiB across ${chunkRoots.length} output trees\n`,
);

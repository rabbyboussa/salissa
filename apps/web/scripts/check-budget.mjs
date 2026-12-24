// Budget de performance : JavaScript initial < 200 Ko compressé (gzip).
// "Initial" = scripts référencés par index.html, plus leurs imports statiques (modulepreload).
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const BUDGET_BYTES = 200 * 1024;
const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const initial = [...new Set(refs)];
if (initial.length === 0) {
  console.error('Aucun script initial trouvé dans dist/index.html');
  process.exit(1);
}
let total = 0;
for (const file of initial) {
  const size = gzipSync(readFileSync(join(dist, file))).length;
  total += size;
  console.log(`  ${file}: ${(size / 1024).toFixed(1)} Ko gzip`);
}
const all = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')).length;
console.log(
  `JS initial : ${(total / 1024).toFixed(1)} Ko gzip (budget ${BUDGET_BYTES / 1024} Ko), ${all} fichiers JS au total`,
);
if (total > BUDGET_BYTES) {
  console.error('Budget dépassé.');
  process.exit(1);
}

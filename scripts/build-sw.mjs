// فهرست فایل‌های آفلاین و نسخهٔ کش را می‌سازد. پس از هر تغییر اجرا کنید: npm run build:sw
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = ['index.html', 'manifest.webmanifest', ...['src', 'styles', 'assets', 'vendor'].flatMap((d) => walk(join(root, d)).map((p) => relative(root, p)))]
  .filter((f) => /\.(html|webmanifest|js|css|svg|png|woff2)$/.test(f)).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
const version = hash.digest('hex').slice(0, 12);
const template = readFileSync(join(root, 'scripts/sw.template.js'), 'utf8');
writeFileSync(join(root, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...files.map((f) => './' + f)])));
console.log(`sw.js: ${files.length} فایل، نسخهٔ ${version}`);

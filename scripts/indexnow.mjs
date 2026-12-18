// Tell IndexNow search engines (Bing, Yandex, Seznam, Naver…) about new or changed pages.
// Run AFTER a deploy is live:   node scripts/indexnow.mjs          (pages whose lastmod is today)
//                              node scripts/indexnow.mjs --all    (every page in the sitemap)
//                              node scripts/indexnow.mjs 2026-12-18  (pages changed on that date)
// The key file static/<key>.txt must be live at https://alienweb.in/<key>.txt.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const keyFile = readdirSync(join(ROOT, 'static')).find(f => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error('No IndexNow key file (32 hex characters + .txt) in static/');
const key = keyFile.slice(0, -4), arg = process.argv[2] || new Date().toISOString().slice(0, 10);
const xml = readFileSync(join(ROOT, 'public/sitemap.xml'), 'utf8');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].filter(m => arg === '--all' || m[2] === arg).map(m => m[1]);
if (!urls.length) { console.log(`No pages with lastmod ${arg}. Nothing sent.`); process.exit(0); }
const host = new URL(urls[0]).host;
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/${keyFile}`, urlList: urls.slice(0, 10000) }),
});
console.log(`IndexNow: sent ${urls.length} URL(s) → HTTP ${res.status} ${res.statusText}`, (await res.text()).slice(0, 300));

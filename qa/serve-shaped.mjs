// Static server for an exported web build that behaves like the Cloudflare edge (gzip for the types CF compresses,
// same content types, no-cache sw.js) and shapes the link like a slow phone network: one shared downlink of
// KBPS kbit/s plus RTT ms per request (defaults: Lighthouse "slow 4G", 1.6 Mbit/s, 150 ms). QA only.
// Usage: node qa/serve-shaped.mjs <dir> <port>   env: KBPS=1600 RTT=150 (KBPS=0 = unshaped)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const root = path.resolve(process.argv[2] || 'dist-web'); const port = Number(process.argv[3] || 8090);
const KBPS = Number(process.env.KBPS ?? 1600), RTT = Number(process.env.RTT ?? 150);
const types = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.css': 'text/css', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.gltf': 'model/gltf+json', '.xml': 'application/xml', '.ktx2': 'image/ktx2' };
const COMPRESS = new Set(['text/html', 'application/javascript', 'application/json', 'text/css', 'image/svg+xml', 'application/wasm', 'application/manifest+json', 'text/plain', 'font/ttf', 'model/gltf+json', 'application/xml']);
const gz = new Map();
// shared downlink: a byte budget that refills at KBPS; every response streams through it in 16 KB slices
let avail = 0, lastT = Date.now(); const rate = (KBPS * 1000) / 8 / 1000; // bytes per ms
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const queue = []; let pumping = false;
async function pump() { if (pumping) return; pumping = true; while (queue.length) { const now = Date.now(); avail = Math.min(avail + (now - lastT) * rate, 32768); lastT = now; const j = queue[0]; if (avail >= Math.min(j.n, 16384)) { avail -= Math.min(j.n, 16384); queue.shift(); j.go(); } else await wait(4); } pumping = false; }
const take = (n) => new Promise((go) => { queue.push({ n, go }); pump(); });
const bytes = { n: 0, byPath: {} };
http.createServer(async (req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/__bytes') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(bytes)); return; }
  if (p === '/__bytes/reset') { bytes.n = 0; bytes.byPath = {}; res.end('ok'); return; }
  if (p.startsWith('/supabase.co/')) { res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'application/json' }); return res.end('null'); }
  let f = path.join(root, p); if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = fs.existsSync(f + '.html') ? f + '.html' : path.join(root, 'index.html');
  const type = types[path.extname(f)] || 'application/octet-stream';
  const stt = fs.statSync(f); const etag = `"${stt.size.toString(16)}-${Math.round(stt.mtimeMs).toString(16)}"`;
  if (req.headers['if-none-match'] === etag) { if (KBPS > 0) await wait(RTT); res.writeHead(304, { ETag: etag }); return res.end(); }
  let body = fs.readFileSync(f); const h = { ETag: etag, 'Content-Type': type, 'Cache-Control': /sw\.js$|index\.html$/.test(f) ? 'no-cache' : f.includes('/_expo/') || f.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' };
  if (COMPRESS.has(type) && /gzip/.test(req.headers['accept-encoding'] || '')) { if (!gz.has(f)) gz.set(f, zlib.gzipSync(body, { level: 9 })); body = gz.get(f); h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = body.length;
  if (KBPS > 0) await wait(RTT);
  bytes.n += body.length; bytes.byPath[p] = (bytes.byPath[p] || 0) + body.length;
  res.writeHead(200, h);
  if (KBPS <= 0) return res.end(body);
  for (let i = 0; i < body.length; i += 16384) { const s = body.subarray(i, i + 16384); await take(s.length); if (!res.write(s)) await new Promise((r) => res.once('drain', r)); }
  res.end();
}).listen(port, () => console.log(`serving ${root} on http://127.0.0.1:${port} (${KBPS ? KBPS + ' kbit/s, ' + RTT + ' ms' : 'unshaped'})`));

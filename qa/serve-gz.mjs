// rr-gfx load measurements: qa/serve.mjs + gzip for text/js/json/wasm, as the Cloudflare preview serves them (GLB/KTX2/WebP/HDR stay raw)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const root = path.resolve(process.argv[2] || 'dist-web'); const port = Number(process.argv[3] || 8180);
const types = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.css': 'text/css', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2' };
const gz = new Set(['.html', '.js', '.json', '.css', '.svg', '.txt', '.webmanifest', '.wasm', '.ttf']); const cache = new Map();
http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p.startsWith('/supabase.co/') || p.startsWith('/rest/')) { res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'application/json' }); return res.end('null'); }
  let f = path.join(root, p); if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = fs.existsSync(path.join(f, 'index.html')) ? path.join(f, 'index.html') : path.join(root, 'index.html');
  const ext = path.extname(f); const h = { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': 'no-cache' };
  let body = fs.readFileSync(f);
  if (gz.has(ext) && /gzip/.test(req.headers['accept-encoding'] || '')) { const k = f + fs.statSync(f).mtimeMs; if (!cache.has(k)) cache.set(k, zlib.gzipSync(body, { level: 6 })); body = cache.get(k); h['content-encoding'] = 'gzip'; }
  h['content-length'] = body.length; res.writeHead(200, h); res.end(body);
}).listen(port, '127.0.0.1', () => console.log('serve-gz', root, port));

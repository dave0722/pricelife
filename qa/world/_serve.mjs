// tiny static server that mimics Cloudflare assets for QA: gzip for text, _headers cache rules, no SPA fallback needed for /
import http from 'http'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const root = process.argv[2] || '/workspace/world-preview-web'; const port = Number(process.argv[3] || 8191);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.css': 'text/css', '.txt': 'text/plain', '.xml': 'application/xml' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; let f = path.join(root, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { if (fs.existsSync(f + '.html')) f += '.html'; else { res.writeHead(404); res.end('nf'); return; } }
  const ext = path.extname(f); const h = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  if (/^\/(_expo|assets|world)\//.test(p)) h['Cache-Control'] = 'public, max-age=31536000, immutable'; else h['Cache-Control'] = 'no-cache';
  let buf = fs.readFileSync(f); if (/\.(js|html|json|webmanifest|css|wasm)$/.test(ext) && /gzip/.test(req.headers['accept-encoding'] || '')) { buf = zlib.gzipSync(buf, { level: 6 }); h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = buf.length; res.writeHead(200, h); res.end(buf);
}).listen(port, '127.0.0.1', () => console.log('serving', root, port));

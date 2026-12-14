// Netlify-like static server for measuring the production build: gzip for text assets, the cache headers from
// dist-web/_headers (immutable hashed assets, no-cache index/sw/manifest) and SPA fallback.  node qa/serve-prod.mjs dist-web 8095
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const root = path.resolve(process.argv[2] || 'dist-web'); const port = Number(process.argv[3] || 8095);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.css': 'text/css' };
const gz = new Map();
function cacheFor(p) { if (/^\/(sw\.js|index\.html|manifest\.webmanifest)$/.test(p) || p === '/') return 'no-cache'; if (p.startsWith('/_expo/') || p.startsWith('/assets/')) return 'public, max-age=31536000, immutable'; return 'public, max-age=0, must-revalidate'; }
http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); let f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { f = path.join(root, 'index.html'); p = '/index.html'; }
  const ext = path.extname(f); const type = types[ext] || 'application/octet-stream';
  const text = /^(text|application\/(javascript|json|manifest))|svg/.test(type);
  const h = { 'Content-Type': type, 'Cache-Control': cacheFor(p), 'X-Content-Type-Options': 'nosniff' };
  if (text && /gzip/.test(req.headers['accept-encoding'] || '')) {
    if (!gz.has(f)) gz.set(f, zlib.gzipSync(fs.readFileSync(f), { level: 9 }));
    res.writeHead(200, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); return res.end(gz.get(f));
  }
  res.writeHead(200, h); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log(`prod-like server: ${root} on http://localhost:${port}`));

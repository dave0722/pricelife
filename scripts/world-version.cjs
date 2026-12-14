// content hash of every World / Road 3D asset: becomes ?v= on their URLs (EXPO_PUBLIC_WORLD_V) and names the service-worker asset cache
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const h = crypto.createHash('sha1');
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { h.update(path.relative('public', p)); h.update(fs.readFileSync(p)); } } })('public/world');
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { h.update(path.relative('public', p)); h.update(fs.readFileSync(p)); } } })('public/road');
process.stdout.write(h.digest('hex').slice(0, 10));

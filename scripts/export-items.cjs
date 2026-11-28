// Dumps the item DB to qa/items.json (used by E2E tests and the content review sheet).
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/game/items.ts'), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const m = { exports: {} };
new Function('module', 'exports', 'require', js)(m, m.exports, require);
fs.mkdirSync(path.join(__dirname, '../qa'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../qa/items.json'), JSON.stringify(m.exports.ITEMS, null, 1));
// CSV for the admin verification workflow
const rows = [['id', 'name', 'price_usd', 'price_type', 'basis', 'difficulty', 'category', 'status', 'verified_on', 'source_url_to_fill']];
for (const i of m.exports.ITEMS) rows.push([i.id, i.name, i.price, i.priceType, i.basis, i.difficulty, i.category, i.status, i.verifiedOn || '', '']);
fs.mkdirSync(path.join(__dirname, '../docs'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../docs/price-verification-sheet.csv'), rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n') + '\n');
console.log('items:', m.exports.ITEMS.length);

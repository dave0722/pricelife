// Regenerates docs/PRIVACY.md, docs/TERMS.md and docs/CREDITS.md from src/legal/texts.ts (single source of truth).
const fs = require('fs'); const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/legal/texts.ts'), 'utf8');
const consts = {}; for (const m of src.matchAll(/export const (\w+) = '([^']*)';/g)) consts[m[1]] = m[2];
const tmpl = (name) => src.match(new RegExp('export const ' + name + ' = `([\\s\\S]*?)`;'))[1].replace(/\$\{(\w+)\}/g, (_, k) => consts[k]);
for (const [name, file] of [['PRIVACY', 'PRIVACY.md'], ['TERMS', 'TERMS.md'], ['CREDITS', 'CREDITS.md']]) {
  const [title, ...rest] = tmpl(name).split('\n');
  fs.writeFileSync(path.join(__dirname, '../docs', file), `<!-- Generated from src/legal/texts.ts by scripts/sync-legal.cjs. Edit the source, not this file. DRAFT: lawyer review required before launch. -->\n# ${title}\n\n${rest.join('\n').replace(/^• /gm, '- ').replace(/^(\d+\. .+)$/gm, '## $1')}\n`);
}
console.log('legal docs synced');

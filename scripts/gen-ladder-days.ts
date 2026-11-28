/** Writes the frozen ladder table (src/game/ladderDays.json); then run scripts/gen-ladder-sql.py for the server copy.
 *  Usage: npx tsx scripts/gen-ladder-days.ts [--start YYYY-MM-DD] [to=2027-12-31]
 *  --start sets Daily Ladder #1 (default: the current `from`). Run only before the migration ships; never edit past days. */
import fs from 'fs';
import path from 'path';
import { generateLadders, LADDER_START } from '../src/game/ladderRules';
const args = process.argv.slice(2);
const si = args.indexOf('--start');
const start = si >= 0 ? args.splice(si, 2)[1] : LADDER_START;
if (!/^\d{4}-\d{2}-\d{2}$/.test(start ?? '')) throw new Error('--start needs YYYY-MM-DD');
const to = args[0] ?? '2027-12-31';
const ladders = generateLadders(start, to);
const root = path.resolve(__dirname, '..');
fs.writeFileSync(path.join(root, 'src/game/ladderDays.json'), '{"from":"' + start + '","days":[\n' + ladders.map((l) => JSON.stringify(l.ids)).join(',\n') + '\n]}\n');
console.log(ladders.length, 'ladders', start, '..', to);

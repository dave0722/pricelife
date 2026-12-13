#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const checks = [];
function file(rel) { const p = path.join(root, rel); if (!fs.existsSync(p)) throw new Error(`Missing required file: ${rel}`); return fs.readFileSync(p, 'utf8'); }
function check(name, fn) { try { fn(); checks.push({ name, ok: true }); } catch (e) { checks.push({ name, ok: false, error: e.message }); } }
function includes(source, needle, label) { if (!source.includes(needle)) throw new Error(`Expected ${label || needle}`); }
const scene = file('src/road/scene.ts');
const world = file('src/road/world.ts');
const roadScreen = file('src/screens/RoadScreen.tsx');
const audioMap = file('src/ui/assets.ts');
check('Milestone reports and historical documentation gap are accounted for', () => { for (const n of [1, ...Array.from({ length: 19 }, (_, i) => i + 3)]) file(`PRICE-LIFE-MILESTONE-${n}.md`); const gap = file('PRICE-LIFE-MILESTONE-2-STATUS.md'); includes(gap, 'does not contain a `PRICE-LIFE-MILESTONE-2.md`'); });
check('Road scene background lifecycle pauses and resumes', () => { includes(scene, "addEventListener('visibilitychange', onVisibility)"); includes(scene, "removeEventListener('visibilitychange', onVisibility)"); includes(scene, 'document.hidden'); includes(scene, 'cancelAnimationFrame(raf)'); });
check('Rain cycle and road wetness are connected', () => { includes(scene, 'weather'); includes(world, 'wetnessU'); includes(world, 'rainTarget'); });
check('District weather profiles exist', () => { for (const zone of ['backroads', "'road-town'", 'suburbs', 'coast', 'uptown', "'road-city'", 'checkpoint', 'island', 'riches']) includes(world, `${zone}:`, `weather profile for ${zone}`); });
check('Traffic and intersection details remain in world generator', () => { for (const term of ['CAR_KINDS', 'crosswalk', 'delineator', 'traffic signal', 'vehicle']) includes(world.toLowerCase(), term.toLowerCase()); });
check('Original road audio assets and mappings are valid WAV files', () => { for (const rel of ['assets/sfx/road-engine.wav', 'assets/sfx/road-turbo.wav']) { const p = path.join(root, rel); if (!fs.existsSync(p)) throw new Error(`Missing ${rel}`); const b = fs.readFileSync(p); if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE' || b.toString('ascii', 12, 16) !== 'fmt ' || b.toString('ascii', 36, 40) !== 'data') throw new Error(`${rel} is not a valid PCM WAV container`); } includes(audioMap, 'road-engine.wav'); includes(audioMap, 'road-turbo.wav'); includes(roadScreen, "sfx('turbo')"); includes(roadScreen, "sfx('engine')"); });
check('Existing storage/game modules remain present', () => { file('src/store/storage.ts'); file('src/store/game.ts'); });
check('Package manifest and lockfile are consistent', () => { const p = JSON.parse(file('package.json')); const l = JSON.parse(file('package-lock.json')); if (p.name !== l.name || p.version !== l.version) throw new Error('package.json and package-lock.json name/version differ'); if (l.lockfileVersion !== 3) throw new Error(`Unexpected lockfile version ${l.lockfileVersion}`); for (const k of ['test', 'typecheck', 'build:web', 'validate:road']) if (!p.scripts[k]) throw new Error(`Missing package script: ${k}`); });
const failed = checks.filter(x => !x.ok);
for (const c of checks) process.stdout.write(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.error ? ` — ${c.error}` : ''}\n`);
process.stdout.write(`\n${checks.length - failed.length}/${checks.length} checks passed.\n`);
if (failed.length) process.exitCode = 1;

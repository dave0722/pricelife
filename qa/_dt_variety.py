
p='/workspace/wt-rr-gfx/src/road/downtown/downtown.ts'; s=open(p).read()
SH="['neon-alley-bar-front-green-tile', 'neon-alley-bar-front-plaster', 'neon-alley-bar-front-plaster-and-tin', 'izakaya-front', 'noodle-shop', 'general-store', 'karaoke-building']"
pairs=[
("  'concrete-overpass': 4,", "  'apartment-block': 8, 'hospital-building': 4, 'police-station': 4, 'fire-station': 4, 'glass-tower-plant-floor': 24, 'glass-tower-terrace-floor': 24, /* t1102u: more distinct tevy CC0 buildings */\n  'neon-alley-bar-front-green-tile': 14, 'neon-alley-bar-front-plaster': 14, 'neon-alley-bar-front-plaster-and-tin': 14, 'izakaya-front': 14, 'noodle-shop': 14, 'general-store': 10, 'karaoke-building': 10,\n  'hatchback': 10, 'classic-coupe': 8, 'pickup-truck': 8, 'family-minivan': 8, 'bus-stop': 10,\n  'concrete-overpass': 4,"),
("const CARS = ['suv', 'city-taxi', 'delivery-van', 'city-taxi', 'suv', 'police-car', 'city-bus'];", "const CARS = ['suv', 'city-taxi', 'delivery-van', 'hatchback', 'classic-coupe', 'pickup-truck', 'family-minivan', 'city-taxi', 'suv', 'police-car', 'city-bus'];"),
("const big = /tower|building|block|garage|skyscraper|storefront|neon-alley/.test(name);", "const big = /tower|building|block|garage|skyscraper|storefront|neon-alley|station|izakaya|noodle|store/.test(name);"),
("const FAR_OK = /^(road|dash|edge|curb|walk|xstreet|zebra|neon|brand|pool|str)$|tower|building|block|garage|skyscraper|storefront|neon-alley|", "const FAR_OK = /^(road|dash|edge|curb|walk|xstreet|zebra|neon|brand|pool|str)$|tower|building|block|garage|skyscraper|storefront|neon-alley|station|izakaya|noodle|store|"),
("if (sm.emissiveMap) { sm.emissiveIntensity = 2.2; m.name = 'dtwin';", "if (sm.emissiveMap) { sm.emissiveIntensity = 1.3; m.name = 'dtwin';"),
("float lvl = wh < 0.42 ? 0.03 : (wh < 0.7 ? 0.3 : 1.0);\\nvec3 tint = wh > 0.86 ? vec3(0.62, 0.86, 1.3) : (wh > 0.78 ? vec3(1.2, 0.55, 1.25) : vec3(1.2, 0.9, 0.62));",
 "float lvl = wh < 0.62 ? 0.0 : (wh < 0.86 ? 0.16 : 0.75); /* t1102u: mostly unlit offices, a few warm lit rooms, rare cool screens */\\nvec3 tint = wh > 0.96 ? vec3(0.75, 0.9, 1.15) : vec3(1.15, 0.86, 0.6);"),
("out.push({ k: 'glass-tower-office-floor', x: cx, y: y - fl.min.y, z: cz, ry, s: 1 }); y += fl.size.y;",
 "const fk = i > 1 && R() < 0.12 && has('glass-tower-terrace-floor') ? 'glass-tower-terrace-floor' : i > 1 && R() < 0.1 && has('glass-tower-plant-floor') ? 'glass-tower-plant-floor' : 'glass-tower-office-floor'; const fd = kinds[fk] ?? fl; out.push({ k: fk, x: cx, y: y - fd.min.y, z: cz, ry, s: 1 }); y += fd.size.y;"),
("} else if (pick < 0.22 && has('glass-tower-office-floor')", "} else if (pick < 0.16 && has('glass-tower-office-floor')"),
("} else if (pick < 0.36) w = place('office-tower'", "} else if (pick < 0.26) w = place('office-tower'"),
("else if (pick < 0.48) w = place('skyscraper-kit'", "else if (pick < 0.34) w = place('skyscraper-kit'"),
("else if (pick < 0.58) { w = place('pencil-building'", "else if (pick < 0.41) { w = place('pencil-building'"),
("else if (pick < 0.7) { w = place('mixed-tenant-block'", "else if (pick < 0.48) { w = place('mixed-tenant-block'"),
("else if (pick < 0.8) w = place('corner-shop-block', 1);", "else if (pick < 0.53) w = place('corner-shop-block', 1);"),
("else if (pick < 0.88) w = place('korean-apartment-tower'", "else if (pick < 0.58) w = place('korean-apartment-tower'"),
("else if (pick < 0.94) w = place('neon-alley-bar-front-tin', 1.15);", "else if (pick < 0.62) w = place('neon-alley-bar-front-tin', 1.15);"),
("else w = place('parking-garage', 0.6, 2);", "else if (pick < 0.66) w = place('parking-garage', 0.6, 2);\n        else if (pick < 0.71 && has('apartment-block')) w = place('apartment-block', 1);\n        else if (pick < 0.75 && has('hospital-building')) w = place('hospital-building', 0.75);\n        else if (pick < 0.79 && has('police-station')) w = place('police-station', 0.8);\n        else if (pick < 0.82 && has('fire-station')) w = place('fire-station', 0.8);\n        else { const SH = "+SH+".filter(has); const n = 1 + Math.floor(R() * 3); const z1 = z; for (let i = 0; i < n && SH.length; i++) { const ww = place(SH[Math.floor(R() * SH.length)], 1.1); z -= ww; w += ww; } z = z1; } // a row of distinct small shop fronts"),
("else if (f < 0.86 && has('fire-hydrant')) out.push({ k: 'fire-hydrant', x: sd * (ROAD + 0.9), y: 0.2, z: fz, ry, s: 1 });", "else if (f < 0.86 && has('fire-hydrant')) out.push({ k: 'fire-hydrant', x: sd * (ROAD + 0.9), y: 0.2, z: fz, ry, s: 1 });\n        else if (has('bus-stop')) out.push({ k: 'bus-stop', x: sd * (ROAD + 1.4), y: 0.2, z: fz, ry, s: 1 });"),
("const HD_SET = new Set<string>([", "const HD_SET = new Set<string>(['apartment-block', 'hospital-building', 'police-station', 'fire-station', "),
]
for a,b in pairs:
    if a not in s: print('MISSING', a[:70]); continue
    s=s.replace(a,b,1)
open(p,'w').write(s); print('ok')

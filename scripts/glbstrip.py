# keep only some animations in a GLB and repack its binary buffer (drops unreferenced data)
import json, struct, sys
src, dst, keep = sys.argv[1], sys.argv[2], sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3] else []
b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
bin0 = b[20 + jl + 8:]
j['animations'] = [a for a in j.get('animations', []) if a['name'].split('|')[-1] in keep]
import os
if os.environ.get('NOMESH'):  # animations only: drop meshes / skins / materials, keep the node tree the clips drive
    for n in j['nodes']: n.pop('mesh', None); n.pop('skin', None)
    for k in ['meshes', 'skins', 'materials', 'textures', 'images', 'samplers']: j.pop(k, None)
    j['meshes'] = []
if not j['animations']: j.pop('animations')
used = set()
def acc(i): used.add(i)
for m in j['meshes']:
    for p in m['primitives']:
        for v in p['attributes'].values(): acc(v)
        if 'indices' in p: acc(p['indices'])
        for t in p.get('targets', []):
            for v in t.values(): acc(v)
for s in j.get('skins', []):
    if 'inverseBindMatrices' in s: acc(s['inverseBindMatrices'])
for a in j.get('animations', []):
    for sm in a['samplers']: acc(sm['input']); acc(sm['output'])
amap = {}; accs = []
for i in sorted(used): amap[i] = len(accs); accs.append(j['accessors'][i])
bvs_used = sorted({a['bufferView'] for a in accs if 'bufferView' in a} | {im['bufferView'] for im in j.get('images', []) if 'bufferView' in im})
bmap = {}; out = bytearray(); nbv = []
for i in bvs_used:
    bv = dict(j['bufferViews'][i]); data = bin0[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
    while len(out) % 4: out += b'\0'
    bv['byteOffset'] = len(out); out += data; bmap[i] = len(nbv); nbv.append(bv)
for a in accs:
    if 'bufferView' in a: a['bufferView'] = bmap[a['bufferView']]
for im in j.get('images', []):
    if 'bufferView' in im: im['bufferView'] = bmap[im['bufferView']]
j['accessors'] = accs; j['bufferViews'] = nbv; j['buffers'] = [{'byteLength': len(out)}]
for m in j.get('meshes', []):
    for p in m['primitives']:
        p['attributes'] = {k: amap[v] for k, v in p['attributes'].items()}
        if 'indices' in p: p['indices'] = amap[p['indices']]
        if 'targets' in p: p['targets'] = [{k: amap[v] for k, v in t.items()} for t in p['targets']]
for s in j.get('skins', []):
    if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = amap[s['inverseBindMatrices']]
for a in j.get('animations', []):
    for sm in a['samplers']: sm['input'] = amap[sm['input']]; sm['output'] = amap[sm['output']]
while len(out) % 4: out += b'\0'
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
if not j['meshes']: j.pop('meshes')
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + out
open(dst, 'wb').write(glb); print(dst, len(glb))


import json,struct,sys
def js(p):
    b=open(p,'rb').read()
    if p.endswith('.gltf'): return json.loads(b)
    n=struct.unpack('<I',b[12:16])[0]; return json.loads(b[20:20+n])
for p in sys.argv[1:]:
    j=js(p); sk=j.get('skins',[])
    names=[j['nodes'][i].get('name') for i in (sk[0]['joints'] if sk else [])]
    print(p.split('/')[-1], 'joints',len(names), names[:60])
    print('  anims', [a.get('name') for a in j.get('animations',[])][:40])
    if not sk: print('  nodes', [n.get('name') for n in j['nodes']][:40])


import json,struct,sys,glob,os
def stat(p):
    b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n])
    tris=0
    for m in j.get('meshes',[]):
        for pr in m['primitives']:
            if 'indices' in pr: tris+=j['accessors'][pr['indices']]['count']//3
            else: tris+=j['accessors'][pr['attributes']['POSITION']]['count']//3
    imgs=len(j.get('images',[])); mats=len(j.get('materials',[]))
    ext=','.join(j.get('extensionsUsed',[])).replace('KHR_','').replace('EXT_','')
    return tris,imgs,mats,ext
for d in sys.argv[1:]:
    for p in sorted(glob.glob(d+'/*.glb')):
        t,i,m,e=stat(p); print(f"{os.path.basename(p)[:34]:34} tris={t:7d} img={i:2d} mat={m:2d} {os.path.getsize(p)//1024:5d}KB {e}")

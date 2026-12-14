
import json,subprocess,os,concurrent.futures as cf
items={i['slug']:i for i in json.load(open('/workspace/rr-runner/gfx-src/tevy-models.json'))['models']}
B=['apartment-block','karaoke-building','noodle-shop','general-store','police-station','fire-station','hospital-building','neon-alley-bar-front-green-tile','neon-alley-bar-front-plaster','neon-alley-bar-front-plaster-and-tin','glass-tower-plant-floor','glass-tower-terrace-floor','izakaya-front']
V=['hatchback','classic-coupe','pickup-truck','family-minivan','bus-stop']
root='/workspace/wt-rr-gfx/public/road/'
jobs=[]
for s in B+V:
    i=items.get(s)
    if not i: print('MISSING',s); continue
    v=i['version']
    jobs.append((f'https://tevy.dev/models/{s}/v{v}/lod2.glb', root+f'gfx/{s}.glb'))
    if s in B: jobs.append((f'https://tevy.dev/models/{s}/v{v}/lod1.glb', root+f'gfx-hd/{s}.glb'))
    meta={k:i.get(k) for k in ['slug','name','category','license','version','dimensions']}; meta.update(source=f'https://tevy.dev/models/{s}', file=f'/models/{s}/v{v}/lod2.glb', lod=2)
    json.dump(meta,open(root+f'gfx/{s}.meta.json','w'),indent=1)
def get(j):
    u,p=j; r=subprocess.run(['curl','-sfL','-o',p,u]); return (u, r.returncode, os.path.getsize(p) if os.path.exists(p) else 0)
with cf.ThreadPoolExecutor(8) as ex:
    for u,rc,sz in ex.map(get,jobs):
        if rc or sz<1000: print('FAIL',u,rc,sz)
print('done',len(jobs))

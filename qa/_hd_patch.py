
import shutil,os
root='/workspace/wt-rr-gfx/'
src='/workspace/rr-assets/tevy/'
HD={'office-tower':1,'pencil-building':1,'skyscraper-kit':1,'mixed-tenant-block':1,'korean-apartment-tower':1,'parking-garage':1,'corner-shop-block':1,'billboard-tower':1,'glass-tower-crown':0,'glass-tower-lobby-floor':0,'glass-tower-office-floor':0,'storefront-module':0,'neon-alley-bar-front-tin':0,'newsstand-kiosk':0,'concrete-overpass':0,'traffic-signal-mast':0,'roof-water-tower':1,'city-street-lamp':0}
os.makedirs(root+'public/road/gfx-hd',exist_ok=True); tot=0
for n,l in HD.items():
    shutil.copy(src+f'{n}.lod{l}.glb', root+f'public/road/gfx-hd/{n}.glb'); tot+=os.path.getsize(root+f'public/road/gfx-hd/{n}.glb')
print('hd MB',round(tot/1e6,2))
def patch(path,pairs):
    s=open(root+path).read()
    for a,b in pairs:
        if a not in s: print('MISSING',path,a[:70]); continue
        s=s.replace(a,b,1)
    open(root+path,'w').write(s)
names=','.join("'%s'"%n for n in HD)
patch('src/road/downtown/downtown.ts',[
("opts: { maxAniso: number; lowTier: boolean })","opts: { maxAniso: number; lowTier: boolean; hd?: boolean })"),
("const g = await load(base + 'gfx/' + name + '.glb');","const g = await load(base + (opts.hd && !opts.lowTier && HD_SET.has(name) ? 'gfx-hd/' : 'gfx/') + name + '.glb'); /* t1102u: High/Ultra load the higher LOD (lod0/lod1) of the SAME tevy CC0 model; Balanced/Performance keep lod2 */"),
("export function createDowntown(","const HD_SET = new Set<string>([%s]);\nexport function createDowntown(" % names),
])

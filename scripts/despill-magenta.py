#!/usr/bin/env python3
"""Run after slice-item-sheets.py on the g-dedupe-* outputs: neutralises magenta key spill (shadows, glass tint).
Usage: python3 scripts/despill-magenta.py assets/items-v3/gen_x.webp ..."""
import numpy as np, glob, sys
from PIL import Image
for f in sys.argv[1:]:
    im=np.asarray(Image.open(f).convert('RGBA')).astype(np.float32)
    r,g,b,a=[im[...,i] for i in range(4)]
    m=np.minimum(r,b)-g
    mag=(m>25)&(np.abs(r-b)<80)
    k=np.clip((m-25)/150,0,1)*mag
    # neutralize: pull r and b down to g-level (gray), fade alpha for strong key spill (shadows / glass tint)
    gray=(g+np.minimum(r,b)*0.25)/1.25
    r2=r*(1-k)+gray*k; b2=b*(1-k)+gray*k
    a2=a*(1-0.65*k)
    out=np.dstack([r2,g,b2,a2]).clip(0,255).astype(np.uint8)
    Image.fromarray(out,'RGBA').save(f,'WEBP',quality=88,method=4)
print(len(sys.argv)-1,'despilled')

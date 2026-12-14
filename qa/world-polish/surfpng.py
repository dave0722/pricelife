import json,sys
from PIL import Image
d=json.load(open(sys.argv[1])); img=d['img']; n=len(img); S=int(sys.argv[3]) if len(sys.argv)>3 else 4
C={'.':(70,140,60),'R':(70,70,80),'W':(190,190,190),'D':(230,60,60),'X':(240,200,40),'P':(255,0,255),'M':(255,140,0)}
im=Image.new('RGB',(n,n))
for k,row in enumerate(img):
    for i,ch in enumerate(row): im.putpixel((i,k),C[ch])
im.resize((n*S,n*S),Image.NEAREST).save(sys.argv[2])

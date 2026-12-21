from glb import GLB, out, root, save
import numpy as np
from collections import Counter
b=GLB(out/'upper-r1/models/crew_tee.glb')
g=b.g
mesh=g['meshes'][0]
prim=mesh['primitives'][0]
idx=prim['indices']
p=b.a[0]
faces=b.a[idx].reshape(-1,3)
edges=Counter(tuple(sorted((i,j))) for f in faces for i,j in zip(f,np.roll(f,1)))
rim=np.unique([e for e,n in edges.items() if n==1])
from PIL import Image, ImageDraw
from io import BytesIO

# Open stand collar grown from the existing neckline. Keep every corrective.
neck=rim[p[rim,1]>1.29]
neck=neck[np.argsort(np.arctan2(p[neck,0],p[neck,2]+.006))]
rows=[neck]
for y,r in [(1.323,.063),(1.329,.062),(1.345,.062),(1.363,.064),(1.365,.063),(1.363,.061),(1.344,.059),(1.325,.059)]:
    ring=np.arange(len(b.a[0]),len(b.a[0])+len(neck))
    for i,a in enumerate(b.a):
        if i not in (idx,b.ibm):
            b.a[i]=np.vstack((a,a[neck]))
    angle=np.arctan2(p[neck,0],p[neck,2]+.006)
    b.a[0][ring]=np.c_[r*np.sin(angle),y-.005*np.cos(angle),r*np.cos(angle)-.006]
    b.a[4][ring]=[4,3,0,0]
    w=np.clip((y-1.318)*12,.06,.55)
    b.a[5][ring]=[w,1-w,0,0]
    for a,c,d,e in zip(rows[-1],np.roll(rows[-1],-1),ring,np.roll(ring,-1)):
        faces=np.vstack((faces,[a,c,d],[d,c,e]))
    rows.append(ring)
p=b.a[0]
# Blend the abrupt hip/spine transition without changing the body or rig.
for i,(x,y,z) in enumerate(p):
    if .871<y<1.051:
        j,w=b.a[4][i],b.a[5][i]
        rest=[(k,v) for k,v in zip(j,w) if k not in (1,2) and v>0]
        if len(rest)>2: continue
        total=w[(j==1)|(j==2)].sum()
        t=np.clip((y-.871)/.176,0,1)
        t=t*t*(3-2*t)
        pairs=sorted(rest+[(1,total*(1-t)),(2,total*t)],key=lambda a:-a[1])
        j[:],w[:]=zip(*(pairs+[(0,0)]*(4-len(pairs))))
# Shared normals across UV boundaries.
a,c,d=p[faces].transpose(1,0,2)
n=np.zeros_like(p)
for col in faces.T: np.add.at(n,col,np.cross(c-a,d-a))
b.a[1]=n/np.maximum(1e-9,np.linalg.norm(n,axis=1,keepdims=True))

# Three fabric panels in a single atlas, measured in millimetres.
scale=3
canvas=Image.new('RGB',(2304,1536),'#201d29')
draw=ImageDraw.Draw(canvas)
def line(points,color,width=1):
    draw.line([(round(x*scale),round(y*scale)) for x,y in points],color,round(width*scale),joint='curve')
def box(x,y,u,v,color):
    draw.rectangle(tuple(round(t*scale) for t in (x,y,u,v)),fill=color)
def disc(x,y,r,color):
    draw.ellipse(tuple(round(t*scale) for t in (x-r,y-r,x+r,y+r)),fill=color)
for mid in [128,384]:
    for offset in [-1,1]:
        line([(mid+offset*x,1380-y) for x,y in [(124,1170),(103,1100),(91,1030),(98,946),(112,868)]],'#17151e',.7)
    line([(mid-125,61),(mid,68),(mid+125,61)],'#14121b',1)
    for i in range(2):
        line([(mid-125,478+i),(mid,482+i),(mid+125,478+i)],['#14121b','#292532'][i],.7)
# Quarter zip, metal teeth, slider and open pull tab.
box(121,16,135,161,'#14121b')
box(125,16,131,160,'#737282')
for i in range(17,160,2):
    box(125,i,128,i+.85,'#dedce3')
    box(128,i+1,131,i+1.8,'#b8b8c4')
box(123,21,133,31,'#a9a7b2')
line([(126,26),(124,46),(132,46),(130,26)],'#e3dfdc',2)
disc(128,26,2,'#585863')
# Outer sleeve, wrapped around the arm. Atlas sits below the zipper.
panels=canvas.copy()
box(153,180,359,420,'#201d29')
disc(256,300,33,'#14121b')
disc(256,300,32,'#be4057')
disc(256,300,31,'#ce425e')
t=np.linspace(0,3.5*np.pi,160)
r=1+2.75*t
line(list(zip(256+r*np.cos(t-1),300+r*np.sin(t-1))),'#431328',2)
line([(157,345),(355,345)],'#14121b',1)
line([(157,347),(355,347)],'#292532',.6)
panels.paste(canvas.crop((450,540,1086,1260)),(1590,540))
canvas=panels
draw=ImageDraw.Draw(canvas)
box(550,5,720,100,'#14121b')
# Map sleeve badges by angle, avoiding any detached decal geometry.
lookup={}
source=[]
uv=[]
tri=[]
for face in faces:
    x,y,z=p[face].mean(0)*1000
    side=abs(x)>186 and y<1262 and y>1100
    mode='arm' if side else ('front' if z>0 else 'back')
    for i in face:
        key=(int(i),mode)
        if key not in lookup:
            lookup[key]=len(source)
            source.append(i)
            X,Y,Z=p[i]*1000
            if side:
                u=636+Z
                v=300+1193-Y
            else:
                u=(128 if z>0 else 384)+np.clip(X,-125,125)
                v=1380-Y
                if min(face)>=rows[5][0]: u=640
            uv.append((u/768,v/512))
        tri.append(lookup[key])
for i in range(len(b.a)):
    if i not in (idx,b.ibm): b.a[i]=b.a[i][source]
b.a[idx]=np.array(tri).reshape(-1,1)
b.a[2]=np.array(uv,dtype='f4')
b.a[3][:]=1
buf=BytesIO()
canvas.save(buf,'PNG')
b.images=[buf.getvalue()]
g['images']=[dict(mimeType='image/png')]
g['textures']=[dict(source=0)]
g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']=dict(index=0)
g['materials'][0]['name']='ShinobiCharcoal'
g['materials'][0]['pbrMetallicRoughness']['roughnessFactor']=.94
mesh['name']='BasicShinobiShirt'
for node in g['nodes']:
    if node.get('mesh')==0: node['name']=mesh['name']
save(b,root/'assets/clothing/male/alex_shinobi_shirt.glb')

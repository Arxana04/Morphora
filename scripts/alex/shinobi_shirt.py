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
# Fan the existing neckline into a 48-point soft stand with a rolled edge.
rows=[neck]
a0=np.unwrap(np.arctan2(p[neck,0],p[neck,2]+.006))
angle=np.interp(np.arange(48)/4,np.arange(13),np.r_[a0,a0[0]+2*np.pi])
base=np.interp(np.arange(48)/4,np.arange(13),np.r_[p[neck,1],p[neck[0],1]])
front=np.maximum(np.cos(angle),0)
top=1.351-.006*np.cos(angle)-.009*front**5+.0015*np.sin(3*angle)
for step,(t,r) in enumerate([(0.12,64),(0.23,65),(0.32,63),(0.42,60),(0.55,61),
                              (0.7,59),(0.88,58),(0.97,59),(1,58),(.98,56),(.76,55),(.22,58)]):
    ring=np.arange(len(b.a[0]),len(b.a[0])+48)
    for i,a in enumerate(b.a):
        if i not in (idx,b.ibm):
            b.a[i]=np.vstack((a,a[np.repeat(neck,4)]))
    y=base+(top-base)*t+.003*np.sin(2*angle+.6)*np.sin(t*np.pi)
    radius=.001*r+.0015*np.sin(3*angle+t*5)*np.sin(t*np.pi)
    b.a[0][ring]=np.c_[radius*np.sin(angle),y,radius*np.cos(angle)-.006]
    b.a[4][ring]=[4,3,0,0]
    w=np.clip((y-1.318)*12,.06,.55)
    b.a[5][ring]=np.c_[w,1-w,np.zeros((48,2))]
    old=rows[-1]
    for k,d in enumerate(ring):
        a=old[k//4] if not step else old[k]
        c=old[((k+1)//4)%12] if not step else old[(k+1)%48]
        e=ring[(k+1)%48]
        if a!=c: faces=np.vstack((faces,[a,c,d]))
        faces=np.vstack((faces,[d,c,e]))
    rows.append(ring)
p=b.a[0]
# Low diagonal folds ease into the side seams, away from the zipper.
x,y,z=p[:rows[1][0]].T
z+=np.sign(z)*.004*np.sin(91*(y-.98)-abs(x)*22)*np.exp(-((y-1.01)/.076)**2)*np.clip(abs(z)/.065,0,1)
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
box(123,46,133,56,'#a9a7b2')
line([(126,51),(124,71),(132,71),(130,51)],'#e3dfdc',2)
disc(128,51,2,'#585863')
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
    mode='lining' if min(face)>=rows[10][0] else ('arm' if side else ('front' if z>0 else 'back'))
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
                if mode=='lining': u=640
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

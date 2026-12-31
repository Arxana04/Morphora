"""Alex V2 open-toe sandals. Loft dimensions in millimetres."""
from glb import GLB, out, root, save, np
from math import pi, sin, cos
from scipy.spatial import cKDTree

body=GLB(out/'creator-dev/male_base_v2.glb')
shoe=GLB(out/'upper-r1/models/crew_tee.glb')
mesh=shoe.g['meshes'][0]
prim=mesh['primitives'][0]
points,faces,colors=[],[],[]
sole='111119'
cloth='21212b'
welt='343440'
ink='101019'

def loft(rows,fn,color,n=32,closed=True,reverse=False):
    for j,row in enumerate(rows):
        for k in range(n):
            i=len(points)
            points.append(fn(row,k/(n if closed else n-1)))
            colors.append(color)
            if j and (closed or k):
                a=i-1 if k else i+n-1
                for face in [(a-n,i-n,i),(a-n,i,a)]:
                    faces.append(face[::-1] if reverse else face)

for side in [-1,1]:
    # Rounded outsole with recessed tread and a thin contrasting welt.
    sections=[(-54,1),(-52,18),(-42,32),(-25,39),(0,41),(38,42),(70,47),(102,54),(127,56),(150,55),(175,50),(192,39),(201,24),(204,1)]
    outline=[(76+w-5*max(z,0)/204,z) for z,w in sections]+[(76-w-5*max(z,0)/204,z) for z,w in sections[::-1]]
    def bottom(row,t):
        x,z=outline[round(t*len(outline))]
        y,r=row
        return [side*(75+(x-75)*r),y+max(0,z-165)**2*.002,75+(z-75)*r]
    for rows,color in [([(-10,0),(-10,.96),(-7,1),(1,1)],sole),([(1,1),(4,1.005),(6,.98)],welt),([(6,.98),(6,.001)],ink)]:
        loft(rows,bottom,color,len(outline),reverse=side>0)
    # Swept instep with an open toe and bound lip.
    def vamp(row,t):
        z,w,h=row
        a=pi*t
        return [side*(76-z*.026+w*cos(a)),5+h*sin(a)**.62,z]
    loft([(0,37,90),(26,38,82),(52,41,69),(78,45,54),(103,50,45),(124,53,39)],vamp,cloth,25,False,side<0)
    loft([(118,53,42),(124,54,40),(125,51,37)],vamp,welt,25,False,side<0)
    # High ankle wrap, open heel window and doubled cuff.
    def ankle(row,t):
        y,w,d,mid,cut=row
        a=cut+t*(2*pi-2*cut)
        return [side*(76+w*sin(a)),y,mid-d*cos(a)]
    loft([(5,36,46,-3,1.05),(38,37,46,-3,.96),(56,37,45,-3,.72),(67,36,44,-3,0),(88,35,42,-4,0),(109,32,38,-4,0),(138,33,39,-5,0),(154,34,40,-6,0)],ankle,cloth,33,False,side>0)
    for y,w,d,c in [(101,34,41,ink),(108,34,41,welt),(137,35,42,ink),(143,36,43,welt)]:
        loft([(y,w,d,-5,0),(y+6,w,d,-5,0),(y+7,w-2,d-2,-5,0)],ankle,c,reverse=side>0)
    loft([(150,36,43,-5,0),(156,36,43,-5,0),(156,30,37,-5,0),(147,30,37,-5,0)],ankle,cloth,reverse=side>0)
xyz=np.array(points)/1000
tri=np.array(faces)
normal=np.zeros_like(xyz)
a,b,c=xyz[tri].transpose(1,0,2)
for col in tri.T:np.add.at(normal,col,np.cross(b-a,c-a))
normal/=np.maximum(1e-10,np.linalg.norm(normal,axis=1,keepdims=True))
rgb=np.array([list(bytes.fromhex(c)) for c in colors])/255
dist,ids=cKDTree(body.a[0]).query(xyz,k=6)
mix=(dist+.004)**-2
mix/=mix.sum(1)[:,None]
weights=np.zeros((len(xyz),len(body.j)))
for k in range(4):
    np.add.at(weights,(np.arange(len(xyz))[:,None],body.a[4][ids,k]),mix*body.a[5][ids,k])
joints=np.argsort(-weights,axis=1)[:,:4]
weights=np.take_along_axis(weights,joints,axis=1)
weights/=weights.sum(1)[:,None]
names=body.g['meshes'][0]['extras']['targetNames']
targets=body.g['meshes'][0]['primitives'][0]['targets']
mesh['extras']=dict(targetNames=names)
mesh['weights']=[0]*len(names)
mesh['name']='NinjaSandals'
for node in shoe.g['nodes']:
    if 'mesh' in node:node['name']=mesh['name']
shoe.g['materials'][0]['name']='BlackCanvas'
del prim['attributes']['TEXCOORD_0']
prim['targets']=prim['targets'][:len(names)]
for target,source in zip(prim['targets'],targets):
    shoe.a[target['POSITION']]=(body.a[source['POSITION']][ids]*mix[:,:,None]).sum(1)
shoe.a[0]=xyz
shoe.a[1]=normal
shoe.a[3]=np.c_[((rgb+.055)/1.055)**2.4,np.ones(len(rgb))]
shoe.a[4]=joints
shoe.a[5]=weights
shoe.a[prim['indices']]=tri.reshape(-1,1)
shoe.a=shoe.a[:15]
shoe.g['accessors']=shoe.g['accessors'][:15]
save(shoe,root/'assets/footwear/alex_ninja.glb')
print(names)

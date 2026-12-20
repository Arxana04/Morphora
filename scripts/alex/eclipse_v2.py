"""Eclipse. Editable millimetre guides relative to Alex V2's brow plane."""
import json, subprocess
from math import sin, cos, pi
import numpy as np
from glb import GLB, root, out, save

key='alex_eclipse_hair_v2'
path=root/'assets/hair'/f'{key}.glb'
b=GLB(out/'upper-r1/models/crew_tee.glb')
g=b.g
head=next(i for i,j in enumerate(b.j) if g['nodes'][j]['name']=='Head')
pos,uv,col,flex,glint,faces=[],[],[],[],[],[]
black=np.array([43,42,47])
white=np.array([232,229,239])

layer=region=0
layers=[]
regions=[]

def vertex(p,u,v,light,tone,f=0,shine=0):
    pos.append(p)
    layers.append([layer])
    regions.append([region])
    uv.append([u,v])
    rgb=(white if light else black)*tone+shine*(16 if light else 32)
    col.append([*((np.minimum(rgb,255)/255+.055)/1.055)**2.4,1])
    flex.append([f])
    glint.append([shine])

def ring(start,n,reverse=False):
    for j in range(n):
        a=start+j
        c=start+(j+1)%n
        for tri in ([a,c,a+n],[c,c+n,a+n]):
            faces.append(tri[::-1] if reverse else tri)

# The cap ends higher above the eyebrows, falling behind each ear.
for i in range(13):
    for j in range(40):
        a=j*pi/20
        end=np.interp(cos(a),[-1,-.45,0,.45,1],[2.46,2.32,1.78,1.5,1.21])
        t=.009+(end-.009)*i/12
        x=91*sin(t)*sin(a)
        vertex([x,19+111*cos(t),5+107*sin(t)*cos(a)],j/40,i/12,
               x>22*(1-i/15)+8*cos(a),.69)
    if i:ring((i-1)*40,40,True)
for j in range(1,39):faces.append([0,j,j+1])

def unit(v):
    return v/np.linalg.norm(v)

layer=1
def lock(points,width,light=False,depth=.40,steps=13,shine=0):
    # Closed lenticular cross sections, with a raised ridge and a narrow ink edge.
    p=np.array(points,float)
    start=len(pos)
    n=8
    last=None
    for i,t in enumerate(np.linspace(0,1,steps+1)):
        h=1-t
        center=np.array([h**3,3*h*h*t,3*h*t*t,t**3])@p
        tangent=unit(np.array([h*h,2*h*t,t*t])@np.diff(p,axis=0))
        axis=unit(np.cross(center-[0,20,3],tangent))
        if last is not None and axis@last<0:axis=-axis
        last=axis
        normal=unit(np.cross(tangent,axis))
        w=width*np.interp(t,[0,.21,.44,.65,.84,1],[.27,.84,1,.82,.41,.009])
        for j in range(n):
            a=2*pi*j/n
            xyz=center+w*(cos(a)*axis+depth*sin(a)*normal)
            tone=[.54,.96,1,.90,.54,.72,.68,.72][j]*(.84+.16*sin(pi*t))
            glow=shine*(1 if j==2 else .38 if j==1 else 0)*max(0,1-abs(t-.42-.03*j)/.105)
            vertex(xyz,j/n,t,light,tone,max(0,(t-.34)/.66)**2,glow)
        if i:ring(start+(i-1)*n,n)
    for j in range(1,n-1):
        faces.append([start,start+j+1,start+j])
        k=start+n*steps
        faces.append([k,k+j,k+j+1])

# Moderate-density reference. One guide per visible volume rather than
# nested strand fans. Coordinate origin is 1.46 m above the floor.
region=1  # fringe
for x,y,z,w,mid,light,sheen in [
    (-70,-25,78,23,-85,False,.48),
    (-50,-2,111,20,-37,False,.44),
    (-23,-17,120,21,6,False,.38),
    (63,-18,92,19,61,True,.12),
    (80,0,68,18,84,True,0)]:
    lock([[24,110,43],[mid*.47,127,91],[mid,43,z+12],[x,y,z]],w,light,shine=sheen)

region=2  # temple breaks and sweeping side planes
for s in [-1,1]:
    light=s>0
    lock([[22,113,34],[s*45,135,48],[s*86,85,57],[s*126,74,-9]],25,light,
         shine=.13 if light else .44)
    lock([[22,116,19],[s*65,134,34],[s*99,39,53],[s*126,6,-25]],26,light)
    lock([[s*49,91,15],[s*96,80,45],[s*91,4,15],[s*100,-14,-36]],20,light)
    lock([[s*20,111,23],[s*60,144,-12],[s*120,70,-30],[s*102,20,-91]],27,light)
    lock([[s*57,65,42],[s*103,56,58],[s*82,13,57],[s*86,-15,40]],15,light)

region=3  # asymmetric rear lobes, diagonal part continuing into the nape
for side in [-1,1]:
    light=side>0
    for i,(end,tip) in enumerate([(16,-103),(47,-89),(72,-60),(87,-31)]):
        lock([[side*end*.8,56,-58],[side*end*1.32,15,-108+12*i],
              [side*end*1.08,-48,-103+15*i],[side*end-4,tip,-58+10*i]],
             [22,24,21,17][i],light)
    for i,(end,tip,z) in enumerate([(13,-46,-102),(54,-31,-95),(92,4,-64)]):
        lock([[23,113,2],[side*(12+37*i),147,-74+13*i],
              [side*(28+38*i),53,-131+17*i],[side*end-9,tip,z]],
             [31,32,29][i],light,shine=.32 if i==1 and not light else 0)
lock([[24,115,8],[4,123,-95],[-9,56,-134],[-44,15,-110]],16,True)

region=4  # crest
lock([[22,113,29],[23,140,29],[-3,145,21],[-32,163,8]],11)
lock([[19,118,15],[-27,146,15],[-60,107,4],[-99,123,-6]],17)
lock([[23,111,24],[41,135,30],[59,141,17],[80,133,14]],9,True)
# Only the thin breaks called out by the turnarounds.
layer=2
lock([[20,115,29],[33,136,20],[39,146,8],[27,157,3]],5,True)
lock([[21,110,73],[24,70,118],[54,75,111],[57,101,98]],4)
region=1
lock([[20,103,62],[31,82,119],[22,25,126],[-1,-9,119]],8)
lock([[16,111,48],[-20,118,115],[-52,45,113],[-69,31,100]],12)
region=2
lock([[26,115,34],[61,133,48],[77,98,14],[103,107,0]],8,True)
region=3
lock([[-14,43,-86],[-10,-23,-111],[-21,-62,-79],[-29,-88,-57]],10)
lock([[33,57,-78],[29,-18,-108],[18,-65,-79],[12,-84,-61]],10,True)

xyz=np.array(pos)*.001+[0,1.46,0]
# Keep the cap and locks outside a conservative fitted envelope of the
# reference head, including ears. This proxy never enters the export.
from scipy.spatial import ConvexHull
body=GLB(out/'creator-dev/male_base_v2.glb')
skin=body.a[0]
center=np.array([0,1.465,.003])
planes=ConvexHull(skin[skin[:,1]>1.346]-center).equations
delta=xyz-center
radius=np.linalg.norm(delta,axis=1,keepdims=True)
direction=delta/radius
support=(direction@planes[:,:3].T)/(.003-planes[:,3])
xyz=center+direction*np.maximum(radius,1/support.max(axis=1,keepdims=True))
f=np.array(faces)
# Long sections can chord across a curved ear or nape even if both
# endpoints clear it. Move just those triangles onto a supporting plane.
for _ in range(4):
    distance=(xyz-center)@planes[:,:3].T+planes[:,3]
    for section in np.array_split(f,64):
        clearance=np.minimum.reduce([distance[ids] for ids in section.T])
        for ids,values in zip(section,clearance):
            j=values.argmax()
            if values[j]<.001:
                gap=.001-(xyz[ids]-center)@planes[j,:3]-planes[j,3]
                xyz[ids]+=np.maximum(gap,0)[:,None]*planes[j,:3]
tri=xyz[f]
norm=np.zeros_like(xyz)
for ids in f.T:
    np.add.at(norm,ids,np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))
norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-14)
ibm=b.a[b.ibm]
b.a=[]
g['accessors']=[]
def add(data,kind,typ=5126):
    b.a.append(np.asarray(data))
    g['accessors'].append(dict(type=kind,componentType=typ))
    return len(b.a)-1
g['skins'][0]['inverseBindMatrices']=add(ibm,'MAT4')
attrs=dict(_HAIRLAYER=add(layers,'SCALAR'),_HAIRREGION=add(regions,'SCALAR'),POSITION=add(xyz,'VEC3'),NORMAL=add(norm,'VEC3'),TEXCOORD_0=add(uv,'VEC2'),
           COLOR_0=add(col,'VEC4'),JOINTS_0=add([[head,0,0,0]]*len(pos),'VEC4',5123),
           WEIGHTS_0=add([[1,0,0,0]]*len(pos),'VEC4'),_HAIRFLEX=add(flex,'SCALAR'),_HAIRGLINT=add(glint,'SCALAR'))
extras=dict(densityProfile='eclipse-v2@2.1',hairAnimation=dict(profile='short'))
g['meshes']=[dict(name='EclipseHairV2',extras=extras,primitives=[dict(attributes=attrs,indices=add(f.reshape(-1,1),'SCALAR',5123),material=0)])]
g['materials']=[dict(name='mat_hair_eclipse_v2',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.79))]
for node in g['nodes']:
    if 'mesh' in node:node.update(name='EclipseHairV2',extras=extras)
save(b,path)
meta=dict(schemaVersion=1,id=key,name='Eclipse V2 · Black and White',category='hair',version='2.0.0',
          bodyTypes=['male_lean'],skeleton='humanoid_v1',sockets=[],materialProfile='hair',
          physicsProfile='none',requiredMorphs=[],contributor='Morphora',
          source='User turnaround, original Eclipse locks on Morphora Alex V2',license='Internal preview')
path.with_suffix('.json').write_text(json.dumps(meta,indent=2)+'\n')
subprocess.run(['node',root/'scripts/garment-thumbnail.mjs',path],check=True)

"""Gaara. Editable millimetre guides relative to Alex V2's brow plane."""
import json, subprocess
from math import sin, cos, pi
import numpy as np
from glb import GLB, root, out, save

key='hair_gaara_v1'
path=root/'assets/hair'/f'{key}.glb'
b=GLB(out/'upper-r1/models/crew_tee.glb')
g=b.g
head=next(i for i,j in enumerate(b.j) if g['nodes'][j]['name']=='Head')
pos,uv,col,flex,glint,faces=[],[],[],[],[],[]
base_color=np.array([163,43,66])
shadow=np.array([114,25,44])
highlight=np.array([192,68,89])

layer=region=0
layers=[]
regions=[]

def vertex(p,u,v,tone,f=0,shine=0):
    pos.append(p)
    layers.append([layer])
    regions.append([region])
    uv.append([u,v])
    rgb=shadow+(base_color-shadow)*np.clip((tone-.55)/.45,0,1)
    rgb*=.84
    rgb+=shine*(highlight-rgb)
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
        # Lift the upper cap, fading to the fitted hairline at the rim.
        lift=1-(i/12)**3
        x=(91+5*lift)*sin(t)*sin(a)
        vertex([x,19+111*cos(t)+7*lift,5+(107+8*lift)*sin(t)*cos(a)],j/40,i/12,
               .69)
    if i:ring((i-1)*40,40,True)
for j in range(1,39):faces.append([0,j,j+1])

def unit(v):
    return v/np.linalg.norm(v)

layer=1
def lock(points,width,depth=.51,steps=12,shine=0):
    # Closed lenticular cross sections, with a raised ridge and a narrow ink edge.
    p=np.array(points,float)
    start=len(pos)
    n=10 if layer==1 else 8
    if layer==2: steps=9
    last=None
    for i,t in enumerate(np.linspace(0,1,steps+1)):
        h=1-t
        center=np.array([h**3,3*h*h*t,3*h*t*t,t**3])@p
        tangent=unit(np.array([h*h,2*h*t,t*t])@np.diff(p,axis=0))
        axis=unit(np.cross(center-[0,20,3],tangent))
        # Parallel transport avoids rolling the ellipse through a tight bend.
        if last is not None:
            carried=unit(last-tangent*(last@tangent))
            if axis@carried<0:axis=-axis
            axis=unit(.67*carried+.33*axis)
        last=axis
        normal=unit(np.cross(tangent,axis))
        w=width*(.35+.86*sin(pi*t)**.85)*(1-t**2.1)+.006*width
        thick=w*depth*(.88+.16*sin(pi*t))
        for j in range(n):
            a=2*pi*j/n
            xyz=center+w*cos(a)*axis+thick*sin(a)*normal
            tone=(.77+.23*sin(a))*(.84+.16*sin(pi*t))
            glow=shine*max(0,sin(a))**3*max(0,1-((t-.48-.055*cos(a))/.16)**2)
            vertex(xyz,j/n,t,tone,max(0,(t-.30)/.70)**2,glow)
        if i:ring(start+(i-1)*n,n)
    for j in range(1,n-1):
        faces.append([start,start+j+1,start+j])
        k=start+n*steps
        faces.append([k,k+j,k+j+1])

# Offset part, broad sweep to the right and open triangular forehead.
region=1
for tip,mid,width,glow in [
    ((-81,-61,68),(-124,22,89),20,.23),
    ((-63,-42,97),(-105,35,130),25,.43),
    ((-47,-12,117),(-47,44,148),27,.55),
    ((-17,-16,124),(22,43,154),24,.54),
    ((49,-11,110),(57,41,140),22,.26),
    ((68,-45,89),(99,36,111),23,.45),
    ((84,-54,63),(122,24,76),19,0)]:
    lock([[24,119,43],[mid[0]*.36+14,163,111],mid,tip],width,shine=glow)

region=2
for s in (-1,1):
    bias=5*s
    lock([[15,123,35],[s*71,184,62],[s*91,88,51],[s*153,86+bias,-16]],27,shine=.37)
    lock([[s*14,116,52],[s*86,159,86],[s*98,55,26],[s*150,30-bias,-48]],28,shine=.24)
    lock([[s*43,99,54],[s*92,97,79],[s*105,27,-12],[s*141,-9+bias,-70]],25)
    lock([[s*64,85,23],[s*107,61,16],[s*105,-12,-41],[s*112,-44,-81]],19)
    lock([[s*27,120,15],[s*89,152,-3],[s*106,59,-54],[s*119,42+bias,-99]],24)
    lock([[s*24,122,-21],[s*78,143,-89],[s*102,44,-108],[s*93,0,-114]],23)
    lock([[s*39,103,52],[s*95,101,89],[s*106,25,58],[s*84,-33,44]],16)

region=3
# Outer mantle, intermediate lobes and a narrow central nape point.
for x,h,z,w in [(-88,-39,-61,22),(-51,-40,-123,27),(9,-10,-142,26),
                (49,-42,-120,27),(91,-38,-58,21)]:
    lock([[10,122,-12],[x*.45,157,z*.91],[x*1.27,47,z*1.34],[x,h,z]],w,
         shine=.32 if x in (-51,9) else 0)
for x,h,z in [(-72,-73,-53),(-41,-93,-66),(0,-109,-72),
              (36,-94,-70),(69,-75,-52)]:
    lock([[x*.8,64,-80],[x*1.22,24,z*1.87],[x*1.19,-69,z*1.47],[x,h,z]],22)

region=4
for end,mid,w in [
    ((-18,204,-16),(41,192,15),20),
    ((-71,179,-48),(-18,192,-28),19),
    ((-125,142,-33),(-50,175,-24),22),
    ((-91,173,23),(-21,185,46),20),
    ((116,150,-21),(66,182,17),23)]:
    lock([[19,119,27],[18,169,29],mid,end],w,shine=.28 if w==15 else 0)

layer=2
region=1
lock([[24,119,58],[29,142,114],[33,49,143],[24,-8,124]],15)
lock([[-8,113,54],[-60,126,97],[-102,53,90],[-89,-15,74]],12)
region=2
for s in (-1,1):
    lock([[s*54,105,49],[s*104,104,26],[s*114,49,17],[s*121,17,-16]],14)
    lock([[s*69,67,-23],[s*102,37,-33],[s*88,-31,-37],[s*84,-62,-44]],14)
region=3
for x in [-65,-22,29,68]:
    lock([[x*.64,83,-73],[x*1.07,46,-153],[x*1.24,-23,-147+abs(x)*.34],
          [x,-73+abs(x)*.31,-113+abs(x)*.43]],21,depth=.46,steps=10)
region=4
lock([[8,114,13],[13,154,-12],[-54,140,-74],[-86,139,-88]],11)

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
extras=dict(densityProfile='gaara@2.1',hairAnimation=dict(profile='rigidShort'))
g['meshes']=[dict(name='GaaraHair',extras=extras,primitives=[dict(attributes=attrs,indices=add(f.reshape(-1,1),'SCALAR',5123),material=0)])]
g['materials']=[dict(name='mat_hair_gaara',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.69))]
for node in g['nodes']:
    if 'mesh' in node:node.update(name='GaaraHair',extras=extras)
save(b,path)
meta=dict(schemaVersion=1,id=key,name='Gaara Hair',category='hair',version='1.0.0',
          bodyTypes=['male_lean'],skeleton='humanoid_v1',sockets=[],materialProfile='hair',
          physicsProfile='none',requiredMorphs=[],contributor='Morphora',
          source='User turnaround, crimson layered locks on Morphora Alex V2',license='Internal preview')
path.with_suffix('.json').write_text(json.dumps(meta,indent=2)+'\n')
subprocess.run(['node',root/'scripts/garment-thumbnail.mjs',path],check=True)

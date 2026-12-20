"""Eclipse. Editable millimetre guides relative to Alex V2's brow plane."""
import json, subprocess
from math import sin, cos, pi
import numpy as np
from glb import GLB, root, out, save

key='alex_eclipse_hair'
path=root/'assets/hair'/f'{key}.glb'
b=GLB(out/'upper-r1/models/crew_tee.glb')
g=b.g
head=next(i for i,j in enumerate(b.j) if g['nodes'][j]['name']=='Head')
pos,uv,col,flex,glint,faces=[],[],[],[],[],[]
black=np.array([43,42,47])
white=np.array([232,229,239])

def vertex(p,u,v,light,tone,f=0,shine=0):
    pos.append(p)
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

def lock(points,width,light=False,depth=.39,steps=8):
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
            shine=(.56 if j==2 else .26 if j==1 else 0)*np.exp(-((t-.46-.033*j)/.071)**2)
            vertex(xyz,j/n,t,light,tone,max(0,(t-.34)/.66)**2,shine)
        if i:ring(start+(i-1)*n,n)
    for j in range(1,n-1):
        faces.append([start,start+j+1,start+j])
        k=start+n*steps
        faces.append([k,k+j,k+j+1])

# Layered occipital fan, with shorter silver tips on the left.
for s in (-1,1):
    for i in range(9):
        a=(i+.45)*pi/18
        def rear(r,y,d=0):
            return [s*r*sin(a+d),y,-1.13*r*cos(a+d)]
        light=s>0 and i>0
        lock([rear(59,65),rear(105,32),rear(94,-36),rear(64+18*sin(a),-102+72*sin(a)**3+9*(i%3),.066)],15,light)
        lock([[16,119,-12],rear(79,144,-.21),rear(117,58),rear(103,4+13*(i%3),.15)],22,light)
        if i%2==0:
            lock([[20,120,3],rear(73,145),rear(83,93,.21),rear(124,69+11*(i%4),.24)],17,light)
    for i in range(3):
        lock([[22,111,30],[s*75,132,54-i*19],[s*108,63,45-i*19],
              [s*(105+9*i),-13+i*29,30-i*29]],18-i,s>0)

# Broad fringe, secondary blades and cheek framing pieces.
for x,y,z,w,bow in [(-83,-23,66,15,-17),(-74,-11,85,19,-15),
                    (-55,17,103,19,-11),(-43,-3,112,14,-4),
                    (-17,-15,121,16,12),(4,-8,119,9,12),
                    (-69,36,98,16,-4),(-33,25,119,14,7),
                    (55,3,103,12,2),(69,-19,84,15,7),
                    (77,6,73,13,11),(91,-3,51,12,13)]:
    light=x>20
    lock([[24,111,47],[x*.53+bow,133,max(76,z*.74)],
          [x+bow,42,z+14],[x,y,z]],w,light,.43,10)
for s in [-1,1]:
    for i in range(3):
        lock([[25,111,42],[s*29,149,45],[s*83,113-i*25,58-i*16],
              [s*(89+20*i),115-i*31,26-i*12]],12+i*2,s>0)
# Cowlick and the hook over the part.
lock([[24,110,38],[25,142,26],[-9,146,25],[-33,164,18]],9)
lock([[23,109,36],[37,140,24],[26,153,11],[16,161,8]],5)
lock([[23,112,34],[38,139,33],[60,142,26],[78,137,20]],7,True)
lock([[19,109,75],[26,65,126],[57,69,113],[58,106,99]],4)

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
attrs=dict(POSITION=add(xyz,'VEC3'),NORMAL=add(norm,'VEC3'),TEXCOORD_0=add(uv,'VEC2'),
           COLOR_0=add(col,'VEC4'),JOINTS_0=add([[head,0,0,0]]*len(pos),'VEC4',5123),
           WEIGHTS_0=add([[1,0,0,0]]*len(pos),'VEC4'),_HAIRFLEX=add(flex,'SCALAR'),_HAIRGLINT=add(glint,'SCALAR'))
extras=dict(hairAnimation=dict(profile='short'))
g['meshes']=[dict(name='EclipseHair',extras=extras,primitives=[dict(attributes=attrs,indices=add(f.reshape(-1,1),'SCALAR',5123),material=0)])]
g['materials']=[dict(name='mat_hair_eclipse',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.79))]
for node in g['nodes']:
    if 'mesh' in node:node.update(name='EclipseHair',extras=extras)
save(b,path)
meta=dict(schemaVersion=1,id=key,name='Eclipse · Black and White',category='hair',version='1.0.0',
          bodyTypes=['male_lean'],skeleton='humanoid_v1',sockets=[],materialProfile='hair',
          physicsProfile='none',requiredMorphs=[],contributor='Morphora',
          source='User turnaround, original Eclipse locks on Morphora Alex V2',license='Internal preview')
path.with_suffix('.json').write_text(json.dumps(meta,indent=2)+'\n')
subprocess.run(['node',root/'scripts/garment-thumbnail.mjs',path],check=True)

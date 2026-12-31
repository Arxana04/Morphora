"""ANBU outer shell. Measurements in mm in Alex's bind frame."""
import json, struct
from types import SimpleNamespace
from math import sin,cos,pi,sqrt
from scipy.spatial import cKDTree
import numpy as np
from glb import root, save

cloth='252330'
edge='12121b'
trim='353342'
plate='9995aa'
steel='c0bcc9'
red='c52641'
points, colors, faces = [], [], []

def grid(u,v,fn,color,flip=False):
    start=len(points)
    for j,y in enumerate(v):
        for i,x in enumerate(u):
            k=len(points)
            points.append(fn(x,y))
            colors.append(color)
            if i and j:
                a=k-len(u)-1
                for tri in [(a,a+1,k),(a,k,k-1)]:
                    faces.append(tri[::-1] if flip else tri)

def steps(a,b,n): return np.linspace(a,b,n+1)

def line(x,knots):
    return np.interp(x,*zip(*knots))

def width(y):
    return line(y,[(935,164),(997,156),(1060,151),(1110,155),(1140,159),(1170,147),(1220,135),(1260,142),(1305,167)])

def depth(y):
    return line(y,[(935,128),(990,120),(1050,112),(1100,110),(1190,113),(1250,112),(1300,95),(1325,78)])

def panel(x,y,d=0,s=1):
    h=max(0,min(1,(y-1130)/55))
    # The armhole opens into a shoulder bridge above the armpit.
    curve=sqrt(max(0,1-(x/width(y))**2))
    z=depth(y)*((1-h)*curve+h*(.59+.41*curve))
    return [x,y,s*(z+d)-4]

def band(lo,hi,offset,color):
    grid(steps(-pi,pi,72),steps(lo,hi,4),
         lambda a,y: [(width(y)+offset)*sin(a),y,(depth(y)+offset)*cos(a)-4],color)

def patch(x,y,w,h,lift,color,bevel=2):
    # Curved padded rectangle with a bevel along all four edges.
    for side in [1]:
        grid(steps(-1,1,3),steps(-1,1,3),
             lambda a,b:panel(x+a*(w/2-bevel),y+b*(h/2-bevel),lift if side==1 else lift-3),color,side<0)
    for sign in [-1,1]:
        grid(steps(-1,1,3),[0,1],lambda a,t:panel(x+a*(w/2-bevel),y+sign*(h/2-bevel*t),lift-3+3*t),color,sign>0)
        grid(steps(-1,1,3),[0,1],lambda a,t:panel(x+sign*(w/2-bevel*t),y+a*(h/2-bevel),lift-3+3*t),color,sign<0)
        grid(steps(-1,1,3),[0,1],lambda a,t:panel(x+sign*w/2,y+a*h/2,(lift-3)*t),edge,sign<0)
        grid(steps(-1,1,3),[0,1],lambda a,t:panel(x+a*w/2,y+sign*h/2,(lift-3)*t),edge,sign>0)

for s in [-1,1]:
    grid(steps(-pi/2,pi/2,40),steps(936,1298,32),
         lambda a,y:panel(sin(a)*width(y),y,0,s),cloth,s<0)
    # Shoulder arch overlaps the collar base and folds down on the chest.
    def shoulder(x,a,d):
        t=(x-62)/104
        return [x,1298+(42-12*t+d)*cos(a),-4+(panel(x,1298)[2]+4+d)*sin(a)]
    for lo,hi,offset,color in [(58,167,1,cloth),(82,165,6,edge),(86,161,10,plate)]:
        grid(steps(lo,hi,14),steps(-pi/2,pi/2,24),
             lambda x,a:[s*shoulder(x,a,offset)[0],*shoulder(x,a,offset)[1:]],color,s<0)
    # Turn the open edge down against the sleeve and close the plate edges.
    for x,inner,outer in [(167,-7,1),(165,1,6),(161,6,10),(86,6,10),(82,1,6)]:
        grid([inner,outer],steps(-pi/2,pi/2,24),
             lambda d,a:[s*x,*shoulder(x,a,d)[1:]],edge,(s<0) != (x<100))
    for side in [-1,1]:
        for w,d,color in [(8,4,edge),(4,6,trim)]:
            grid(steps(0,w,2),steps(1130,1298,28),
                 lambda u,y:panel(side*(width(y)-u),y,d,s),color,s*side>0)
    for view in [-1,1]:
        for w,d,color in [(79,6,edge),(71,10,plate)]:
            grid(steps(-w/2,w/2,10),steps(0,1,6),
                 lambda u,t:panel(s*(123+u-7*t),1298-t*(33-u*.19),d,view),color,s*view>0)
        for x in (99,132):
            grid(steps(0,2*pi,12),[0,1],lambda a,t:panel(s*x+5*t*cos(a),1277+(x-115)*.19+5*t*sin(a),14-t*3,view),steel,s*view>0)

# Tapered padded collar with a scooped front, diagonal folds and rounded lip.
def collar(a,t,d=0):
    front=max(0,cos(a))
    h=1320-10*cos(a)
    top=1360-8*cos(a)-22*front**4
    fold=sin(pi*t)
    y=h+(top-h)*t+2.5*sin(2*a+.4)*fold
    r=80-10*t+d+fold*(2.7*sin(9*t+2*sin(a))-1.5)
    return [r*sin(a),y,r*cos(a)-4]
def split(u,t):
    gap=.24+.16*t*t
    return gap+u*(2*pi-2*gap)
for d,color,flip in [(0,cloth,False),(-5,edge,True)]:
    grid(steps(0,1,64),steps(0,1,16),lambda u,t:collar(split(u,t),t,d),color,flip)
for side in [0,1]:
    grid([-5,0],steps(0,1,16),lambda d,t:collar(split(side,t),t,d),trim,bool(side))
def rolled(u,a):
    x,y,z=collar(split(u,1),1,-2.5+2.5*cos(a))
    return [x,y+2.5*sin(a),z]
grid(steps(0,1,64),steps(0,pi,6),rolled,trim)
for s in [-1,1]:
    grid(steps(-pi/2,pi/2,32),steps(0,1,8),lambda a,t:[
        sin(a)*(width(1298)*(1-t)+80*t),1298+(22-10*s*cos(a))*t,
        (panel(sin(a)*width(1298),1298)[2]+4)*(1-t)*s+80*cos(a)*t*s-4],cloth,s<0)

band(932,980,4,cloth)
band(976,980,6,edge)
band(932,936,6,trim)
for w,l,c in [(16,7,edge),(6,8,steel)]:
    grid([-w/2,w/2],steps(932,1301,52),lambda x,y:panel(x,y,l),c)
for y in range(936,1294,6):
    grid([-3,3],[y,y+1.6],lambda x,y:panel(x,y,9),trim)
patch(0,1288,11,25,13,steel,1)
patch(0,1285,5,9,15,edge,1)
for s in [-1,1]:
    patch(s*70,1138,92,130,6,edge)
    for x in [40,70,100]:
        x*=s
        patch(x,1140,28,125,23,cloth)
        patch(x,1179,29,49,27,trim)
        patch(x,1140,16,29,26,edge)
        for k in [-1,1]:
            patch(x+k*10,1140,2,18,30,steel,.4)
            patch(x,1140+k*9,22,2,30,steel,.4)
        patch(x,1140,20,3,31,plate,.5)
    for y in [1011,1065]:
        def side(a,h,r):
            return [s*(width(h)+r)*cos(a),h,(depth(h)+r)*sin(a)-4]
        for a,b,h,d,c in [(-.43,.43,15,5,edge),(-.39,.39,12,7,trim),(-.11,.11,16,10,steel),(-.075,.075,13,12,edge)]:
            grid(steps(a,b,10),[y-h,y+h],lambda a,h:side(a,h,d),c,s>0)

# Raised back insignia follows the curved panel, including its morphs.
def ribbon(path):
    path=np.array(path)
    dx,dy=np.gradient(path,axis=0).T
    length=np.hypot(dx,dy)
    grid([-1,1],range(len(path)),lambda t,i:panel(-path[i,0]+t*dy[i]*3.6/length[i],1193+path[i,1]+t*dx[i]*3.6/length[i],4,-1),red,True)
ribbon([(r*cos(a),r*sin(a)) for a,r in zip(steps(0,3.75*pi,76),steps(4,39,76))])
ribbon([(-27,-1),(-48,-37),(3,-37),(16,-34),(28,-25)])
ribbon([(9,30),(31,25),(52,43)])

def build(female):
    sex='female' if female else 'male'
    path='assets/clothing/female/crew_tee.glb' if female else 'review/alex-v2/upper-r1/models/crew_tee.glb'
    raw=(root/path).read_bytes()
    n=struct.unpack_from('<I',raw,12)[0]
    g=json.loads(raw[20:20+n])
    def read(i):
        a=g['accessors'][i]
        v=g['bufferViews'][a['bufferView']]
        return np.frombuffer(raw,'<f4',v['byteLength']//4,28+n+v['byteOffset']).reshape(a['count'],-1)
    mesh=g['meshes'][0]
    prim=mesh['primitives'][0]
    rig=read(g['skins'][0]['inverseBindMatrices'])
    src=read(0)
    xyz=np.array(points)*.001
    # Drop the yoke progressively towards the sleeve, keeping the collar fixed.
    x,y,z=xyz.T
    # Shallow compression around the waist, fading into the placket.
    z+=np.sign(z)*.0035*np.sin(112*y-abs(x)*34)*np.exp(-((y-1.028)/.045)**2)*np.clip(abs(x)/.065,0,1)
    lateral=np.abs(xyz[:,0])
    drop=np.interp(lateral,[.058,.082,.11,.14,.167],[0,.020,.032,.039,.045])
    drop*=np.clip((xyz[:,1]-1.19)/.143,0,1)
    drop[lateral<.090]*=np.clip((1.372-xyz[lateral<.090,1])/.035,0,1)
    xyz[:,1]-=drop
    lift=np.zeros_like(xyz)
    lift[:,1]=drop*(.94 if female else 1)
    if female:
        xyz*=np.array([.91,.94,.94])
        xyz[:,2]+=np.maximum(0,xyz[:,2])*np.exp(-((xyz[:,1]-1.09)/.098)**2)*.18
    x,y,z=xyz.T
    dist,ids=cKDTree(src).query(xyz,k=6)
    blend=1/(dist+.004)**2
    blend/=blend.sum(1)[:,None]
    morph=[(read(t['POSITION'])[ids]*blend[:,:,None]).sum(1) for t in prim['targets']]
    # Expand the entire shell and its hardware together for deeper layers.
    taper=np.clip((1.35-(y/.94 if female else y))/.125,0,1)
    ease=np.zeros_like(xyz)
    ease[:,0]=x*.046*taper
    ease[:,2]=np.clip(z/.078,-1,1)*np.where(z>0,.036,.019)*taper
    morph.extend([ease,lift])
    mesh['extras']['targetNames'].extend(['outerEase','shoulderEase'])
    mesh['weights']=[0.]*len(morph)
    # Keep plates and pouches attached to the torso as the arms swing.
    hip,spine,chest,neck=np.linalg.inv(rig.reshape(-1,4,4).transpose(0,2,1))[1:5,1,3]
    def smooth(a,b):
        t=np.clip((y-a)/(b-a),0,1)
        return t*t*(3-2*t)
    a=smooth(hip,spine+.82*(spine-hip))
    c=smooth(spine+.012,chest+.065)
    d=smooth(neck-.025,neck+.08)*.55
    weights=np.c_[1-a,a*(1-c),a*c*(1-d),a*c*d]
    tris=np.array(faces)
    normals=np.zeros_like(xyz)
    l,m,r=xyz[tris].transpose(1,0,2)
    for i in tris.T:np.add.at(normals,i,np.cross(m-l,r-l))
    normals/=np.maximum(1e-12,np.linalg.norm(normals,axis=1,keepdims=True))
    rgb=np.array([list(bytes.fromhex(c)) for c in colors])/255.
    rgb=((rgb+.055)/1.055)**2.4
    arrays=[]
    g['accessors']=[]
    def add(array,typ,fmt=5126):
        arrays.append(array)
        g['accessors'].append(dict(type=typ,componentType=fmt))
        return len(arrays)-1
    prim['attributes']=dict(POSITION=add(xyz,'VEC3'),NORMAL=add(normals,'VEC3'),
        COLOR_0=add(rgb,'VEC3'),JOINTS_0=add(np.tile([1,2,3,4],(len(x),1)),'VEC4',5123),
        WEIGHTS_0=add(weights,'VEC4'))
    prim['indices']=add(tris.reshape(-1,1),'SCALAR',5123)
    prim['targets']=[dict(POSITION=add(v,'VEC3')) for v in morph]
    g['skins'][0]['inverseBindMatrices']=add(rig,'MAT4')
    g['materials']=[dict(name='AnbuTwill',doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.88))]
    for k in ['images','textures','samplers']:g.pop(k,None)
    for node in g['nodes']:
        if 'mesh' in node:node['name']='ANBUJacket'
    mesh['name']='ANBUJacket'
    mesh['extras']={'targetNames':mesh['extras']['targetNames']}
    save(SimpleNamespace(g=g,a=arrays,images=[]),root/f'assets/clothing/{sex}/anbu_vest.glb')
    print(sex,len(x),len(tris),mesh['extras'])
for female in [False,True]:build(female)

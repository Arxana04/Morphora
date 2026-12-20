"""Editable Alex shinobi cut. Run with the Alex tooling Python environment."""
from copy import deepcopy
from scipy.spatial import cKDTree
from glb import GLB, np, out, root, save

asset = 'alex_shinobi_pants_v1'
b = GLB(out / 'upper-r1/models/trousers.glb')
g = b.g
mesh = g['meshes'][0]
source = b.a
p, normal, uv = source[:3]
faces = source[14].reshape(-1, 3).astype(int)
# Reduce closely spaced interior edges while retaining boundaries and the inseam.
for budget in (380, 185):
    edges = np.vstack([faces[:, [i, (i+1)%3]] for i in range(3)])
    edges, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
    locked = set(edges[counts != 2].flatten())
    adj = [set() for _ in p]
    for i,j in edges:
        adj[i].add(j)
        adj[j].add(i)
    remap = np.arange(len(p))
    for i,j in edges[np.argsort(np.linalg.norm(p[edges[:,0]]-p[edges[:,1]], axis=1))]:
        if i in locked or j in locked or len(adj[i]&adj[j]) != 2:
            continue
        if normal[i]@normal[j] < .94 or abs(p[i,0]) < .009:
            continue
        remap[j] = i
        locked.update([i,j])
        budget -= 1
        if not budget:
            break
    faces = remap[faces]
    faces = faces[(np.diff(np.sort(faces),axis=1)>0).all(axis=1)]

# Piecewise ease along the two leg axes, with bias folds above the cuff.
x,y,z = p.T
side = np.sign(x)
axis = side*.076
angle = np.arctan2(x-axis,z)
phase = y + .016*np.sin(2*angle)*side
fold = sum(a*np.exp(-((phase-h)/w)**2) for h,w,a in [
    (.213,.015,.105),(.239,.012,-.055),(.276,.023,.09),(.442,.023,.045),(.49,.018,-.028)])
ease = np.interp(y,[.04,.13,.15,.187,.204,.27,.45,.59,.69,.785],
                 [.49,.57,.71,.73,.95,1.08,1.06,1.045,1.02,1]) + fold
x[:] = axis+(x-axis)*np.where((x-axis)*side<0,np.minimum(ease,1.01),ease)
z *= ease
y += np.interp(y,[.04,.15,.21,.68,.76,.85],[.045,.008,0,-.008,-.007,0])
tri = p[faces]
tree = cKDTree(p[np.unique(faces)])
used = np.unique(faces)
ink, base, trim, silver = '14121B','201D29','292532','9993A3'
groups = {}

def rgb(code):
    s = np.array(list(bytes.fromhex(code)))/255
    return [*np.where(s<.04045,s/12.92,((s+.055)/1.055)**2.4),1.]

def add(name, points, indices, color, tex, original=None):
    groups.setdefault(name,[]).append((np.array(points),np.array(indices),color,tex,original))

for name,mask,color in [('ankle_cuffs',tri[:,:,1].mean(1)<.198,trim),
                        ('waistband',tri[:,:,1].mean(1)>.88,trim)]:
    add(name,p,faces[mask],color,uv,True)
add('pants_main',p,faces[(tri[:,:,1].mean(1)>=.198)&(tri[:,:,1].mean(1)<=.88)],base,uv,True)

# Intersect a horizontal ray with the tailored cloth, including seat curvature.
def surface(a,h,lift,center=0):
    d = np.array([np.sin(a),0,np.cos(a)])
    origin = np.array([center,h,0])
    t = tri[(tri[:,:,1].min(1)<=h)&(tri[:,:,1].max(1)>=h)]-origin
    u = t @ [d[2],0,-d[0]]
    v = t[:,:,1]
    area = np.roll(u,1,axis=1)*np.roll(v,-1,axis=1)-np.roll(v,1,axis=1)*np.roll(u,-1,axis=1)
    weights = area / np.where(abs(area.sum(1))>1e-12,area.sum(1),1)[:,None]
    hits = (weights*(t@d)).sum(1)
    hits = hits[(weights.min(1)>=-1e-6)&(hits>0)]
    if center:
        hits = hits[hits<.118]
    return origin+d*(hits.max()+lift)

def strip(name,path,width,lift,color,center=0):
    pts,idx,tex = [],[],[]
    for i,(a,h) in enumerate(path):
        for k in (-1,1):
            pts.append(surface(a,h+k*width/2,lift,center))
            tex.append([i/(len(path)-1),(k+1)/2])
        if i:
            j=2*i
            idx.extend([[j-2,j,j-1],[j-1,j,j+1]])
    add(name,pts,idx,color,tex)

def box(name,at,size,color,a=0):
    s,c=np.sin(a),np.cos(a)
    basis=np.array([[c,0,-s],[0,1,0],[s,0,c]])
    pts,idx,tex=[],[],[]
    for i in range(3):
        for sign in (-1,1):
            j=len(pts)
            for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                pts.append(at+(np.roll([sign,u*sign,v],i)*np.array(size)/2)@basis)
                tex.append([(u+1)/2,(v+1)/2])
            idx.extend([[j,j+1,j+2],[j,j+2,j+3]])
    add(name,pts,idx,color,tex)

def ring(name,height,width,lift,color,center=0):
    strip(name,[(a,height) for a in np.linspace(-np.pi,np.pi,25)],width,lift,color,center)

ring('utility_belt',.909,.046,.004,ink)
for h in (.891,.927):
    ring('utility_belt',h,.0016,.005,trim)
for a in (-2.45,-1.34,-.56,.56,1.34,2.45):
    box('utility_belt',surface(a,.909,.006),[.016,.053,.008],trim,a)
front=surface(0,.909,.012)
for s in (-1,1):
    box('belt_buckle',front+[s*.032,0,0],[.006,.043,.008],silver)
    box('belt_buckle',front+[0,s*.021,0],[.064,.005,.008],silver)
    path=[(a,np.interp(a,[.53,1.53,np.pi],[.835,.754,.868])) for a in np.linspace(.53,np.pi,19)]
    path=[(s*a,h) for a,h in path[::s]]
    strip('purple_hip_straps',path,.025,.005,'65378A')
    for offset in (-.012,.012):
        strip('purple_hip_straps',[(a,h+offset) for a,h in path],.002,.0055,'8550AD')
    box('strap_connectors',surface(s*.53,.835,.009),[.012,.012,.006],silver,s*.53)
    for h,w,depth,color in [(.752,.039,.009,trim),(.731,.012,.014,silver),(.701,.049,.009,ink)]:
        box('strap_connectors',surface(s*1.54,h,depth),[.018,w,.009],color,s*1.54)
    for seam in [[(.63,.877),(1.2,.805)],[(2.17,.84),(2.24,.774),(2.53,.759),(2.82,.778),(2.85,.84)],[(2.17,.84),(2.85,.84)]]:
        line=np.vstack([np.linspace(l,r,5,endpoint=False) for l,r in zip(seam,seam[1:])]+[[seam[-1]]])
        strip('pockets',[(s*a,h) for a,h in line[::s]],.003,.0018,ink)
for h in (.61,.672):
    ring('right_thigh_wraps',h,.032,.003,'B9B3C4',-.076)
a=-1.39
anchor=surface(a,.641,.002,-.076)
for depth,h,width,height,thick,col in [(.018,0,.085,.128,.038,'25222E'),(.039,.043,.083,.041,.007,trim),(.043,.022,.08,.003,.002,ink)]:
    box('right_thigh_pouch',anchor+[depth*np.sin(a),h,depth*np.cos(a)],[width,height,thick],col,a)

# Share the original skin and transfer each attachment's eight shape deltas.
proto=deepcopy(mesh['primitives'][0])
attrs=g['accessors']
g['accessors']=[]
b.a=[]
def emit(slot,data):
    g['accessors'].append(deepcopy(attrs[slot]))
    b.a.append(data)
    return len(b.a)-1

g['skins'][0]['inverseBindMatrices']=emit(15,source[15])
mesh['primitives']=[]
mesh['extras']={k:mesh['extras'][k] for k in ('targetNames','bodyVersion')}
mesh['name']='AlexShinobiPants'
for node in g['nodes']:
    if 'mesh' in node:
        node['name']=asset
metal=deepcopy(g['materials'][0])
metal.update(name='BrushedSilver')
metal['pbrMetallicRoughness'].update(metallicFactor=.32,roughnessFactor=.53)
g['materials'].append(metal)
norm=np.zeros_like(p)
for col in faces.T:
    np.add.at(norm,col,np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))
for name,parts in groups.items():
    for hardware in (False,True):
        blocks=[v for v in parts if (v[2]==silver)==hardware]
        if not blocks:
            continue
        arrays=[[] for _ in range(14)]
        indices=[]
        offset=0
        for points,f,color,tex,original in blocks:
            ids,local=np.unique(f.flatten(),return_inverse=True)
            indices.append(local+offset)
            offset+=len(ids)
            pos=points[ids]
            if original:
                n=norm[ids]
                binding=[arr[ids] for arr in source[4:14]]
            else:
                n=np.zeros_like(points)
                t=points[f]
                for col in f.T:
                    np.add.at(n,col,np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]))
                n=n[ids]
                dist,near=tree.query(pos,k=4)
                near=used[near]
                w=1/(dist+.002)**2
                w/=w.sum(1,keepdims=True)
                weights=np.zeros((len(pos),len(b.j)))
                np.add.at(weights,(np.arange(len(pos))[:,None,None],source[4][near]),source[5][near]*w[:,:,None])
                joints=weights.argsort(axis=1)[:,-4:]
                weights=np.take_along_axis(weights,joints,axis=1)
                binding=[joints,weights/weights.sum(1,keepdims=True)]+[(arr[near]*w[:,:,None]).sum(1) for arr in source[6:14]]
            n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
            for dest,val in zip(arrays,[pos,n,np.asarray(tex)[ids],np.tile(rgb(color),(len(pos),1)),*binding]):
                dest.append(val)
        slots=[emit(i,np.vstack(v)) for i,v in enumerate(arrays)]
        mesh['primitives'].append(dict(attributes={k:slots[v] for k,v in proto['attributes'].items()},
            indices=emit(14,np.concatenate(indices).reshape(-1,1)),material=int(hardware),
            targets=[dict(POSITION=v) for v in slots[6:]],extras=dict(component=name)))
path=root/'assets/clothing/male'/f'{asset}.glb'
save(b,path)
import subprocess
subprocess.run(['node',root/'scripts/garment-thumbnail.mjs',path],check=True)

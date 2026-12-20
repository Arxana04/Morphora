"""Alex V2 wrap tunic. Run from the repository root."""
from glb import GLB, root, out, np, save
from scipy.spatial import cKDTree
from math import pi, sin, cos
import json
import subprocess

asset = 'alex_shinobi_top_v1'
name = 'Shinobi Top'
path = root / 'assets/clothing/male' / (asset+'.glb')
shirt = GLB(out/'upper-r1/models/crew_tee.glb')
pants = GLB(root/'assets/clothing/male/alex_shinobi_pants_v1.glb')
mesh = shirt.g['meshes'][0]
mesh['extras'].pop('upperFit')
mesh['name'] = 'ShinobiWrapShirt'
for node in shirt.g['nodes']:
    if 'mesh' in node:
        node['name'] = mesh['name']
primitive = mesh['primitives'][0]
targets = [t['POSITION'] for t in primitive['targets']]
cloth, shade, violet, edge = '30273b','211a2c','794997','a773bf'

def color(code):
    return [*((np.array(list(bytes.fromhex(code)))/255+.055)/1.055)**2.4,1]

# Retain the original armholes, sleeve weights and shoulder correctives.
p = shirt.a[0]
x,y,z = p.copy().T
wave = y-.31*x
drape = .009*np.exp(-((wave-1.023)/.021)**2)-.005*np.exp(-((wave-1.06)/.017)**2)
p[:,2] += drape*np.clip(z/.06,0,1)
p[:,0] += np.sign(x)*.007*np.exp(-((y-.98)/.024)**2)
# Bell sleeve opening, keeping the underarm join fixed.
flare=np.clip((abs(x)-.134)/.025,0,1)*np.clip((1.228-y)/.088,0,1)*np.clip((y-1.09)/.04,0,1)
p[:,0]+=np.sign(x)*flare*(.013+.42*(abs(x)-.177))
p[:,2]+=z*.26*flare
p[:,1]-=.032*flare
p[:40,1] = .902
p[:40,0] *= .94
p[:40,2] *= .97
p[40:80,1] = .933
shirt.a[3][:] = color(cloth)
verts,uv,colors,faces = [],[],[],[]
def grid(rows,code,reverse=False):
    start=len(verts)
    for i,row in enumerate(rows):
        for j,point in enumerate(row):
            k=len(verts)
            verts.append(point)
            uv.append([j/(len(row)-1),i/(len(rows)-1)])
            colors.append(color(code(i,j) if callable(code) else code))
            if i and j:
                a=k-len(row)
                for tri in ([a-1,a,k],[a-1,k,k-1]):
                    faces.append(tri[::-1] if reverse else tri)

def tube(points,r,code,twist=0,n=8):
    points=np.array(points)
    rows=[]
    tangent=np.gradient(points,axis=0)
    u=np.eye(3)[np.argmin(abs(tangent[0]))]
    for i,d in enumerate(tangent):
        d=d/np.linalg.norm(d)
        u=u-d*(u@d)
        u/=np.linalg.norm(u)
        v=np.cross(d,u)
        rows.append([points[i]+r*(1+.115*cos(3*a-twist*i))*(u*cos(a)+v*sin(a))
                     for a in np.linspace(0,2*pi,n+1)])
    grid(rows,code)

# Four tailored skirt panels. Open side vents and deeper centre splits.
for q in range(4):
    rows=[]
    for t in [0,.16,.32,.5,.65,.8,1]:
        row=[]
        for f in np.linspace(0,1,13):
            def gap(side):
                return .145*max(0,t-.42) if side%2 else .29*max(0,t-.32)
            a=q*pi/2+gap(q)+f*(pi/2-gap(q)-gap(q+1))
            h=.922-t*(.247-.083*abs(sin(a))**2)
            w=np.interp(t,[0,.32,1],[.153,.171,.201])
            depth=np.interp(t,[0,.32,1],[.12,.14,.154])
            row.append([w*sin(a),h,depth*cos(a)-.006])
        rows.append(row)
    grid(rows,cloth,True)
    tube(rows[-1],.0016,shade,0,5)

# Flared, split funnel with a contrasting inner facing and rolled rim.
def collar(t,a,inset):
    return [( .087+.022*t-inset)*sin(a),1.245+.134*t-.019*cos(a),
            (.087+.011*t-inset)*cos(a)-.006]
for inset,col in [(0,cloth),(.0025,'603d77')]:
    rows=[]
    for t in [0,.28,.43,.7,1]:
        gap=.018+.117*t
        rows.append([collar(t,a,inset) for a in np.linspace(gap,2*pi-gap,33)])
    grid(rows,col,inset>0)
tube(rows[-1],.002,edge,0,6)
for j in (0,-1):
    tube([row[j] for row in rows],.002,shade,0,6)

# Follow the front surface of the draped shirt for the wrap and leather closure.
tri=p[shirt.a[12].reshape(-1,3)]
def front(x,y,lift):
    u,v=(tri[:,:,:2]-[x,y]).transpose(2,0,1)
    a=np.roll(u,1,axis=1)*np.roll(v,-1,axis=1)-np.roll(v,1,axis=1)*np.roll(u,-1,axis=1)
    w=a/np.where(abs(a.sum(1))>1e-10,a.sum(1),1)[:,None]
    return [x,y,max((w*tri[:,:,2]).sum(1)[w.min(1)>=-1e-6].max(),.071)+lift]
tube([front(-.022-.04*t,.93+.307*t,.0025) for t in np.linspace(0,1,22)],.0016,shade,0,5)
grid([[front(x,1.216+.34*x+h,.005) for x in np.linspace(-.067,.074,15)]
      for h in [-.011,.011]],'231b2e')
grid([[front(x,1.216+.34*x+h,.007) for x in np.linspace(-.065,-.004,7)]
      for h in [-.009,.009]],'4c405a')
tube([front(x,1.216+.34*x+h,.01) for x,h in [(-.07,-.01),(-.07,.01),(-.056,.01),(-.056,-.01),(-.07,-.01)]],.0024,'bcaec5')
for x in [-.048,-.024]:
    tube([front(x,1.216+.34*x+h,.009) for h in [-.002,.002]],.002,'91819d')

# Twisted cord, crossing knot and unequal hanging ends.
for h in [.906,.929]:
    tube([[.158*sin(a),h+.003*cos(2*a),.124*cos(a)-.004] for a in np.linspace(0,2*pi,121)],
         .013,violet,pi/2,9)
for s in [-1,1]:
    tube([[-.024+s*.022*cos(a),.916+.028*sin(a),.126+.019*cos(a)+s*.009*sin(a)]
          for a in np.linspace(0,2*pi,25)],.011,'8655a2',pi/2,9)
    tube([[-.025+s*(.012+.017*t)+.006*sin(5*t),.905-t*(.248 if s<0 else .157),
           .139+.023*t+.006*sin(pi*t)] for t in np.linspace(0,1,37 if s<0 else 25)],
         .012,violet,pi/2,9)

# Blend bindings from the waist into the corresponding thigh on each vent.
v=np.array(verts)
new={0:v,2:uv,3:colors}
for slot in [4,5,*targets]:
    new[slot]=np.zeros((len(v),shirt.a[slot].shape[1]))
weights=np.zeros((len(v),len(shirt.j)))
blend=np.clip((.9-v[:,1])/.137,0,1)
for donor,mix in [(shirt,1-blend),(pants,blend)]:
    src=donor.g['meshes'][0]
    prim=next((pr for pr in src['primitives'] if pr.get('extras',{}).get('component')=='pants_main'),src['primitives'][0])
    attr=prim['attributes']
    d,ids=cKDTree(donor.a[attr['POSITION']]).query(v,k=5)
    w=(d+.005)**-2
    w*=mix[:,None]/w.sum(1,keepdims=True)
    np.add.at(weights,(np.arange(len(v))[:,None,None],donor.a[attr['JOINTS_0']][ids]),
              donor.a[attr['WEIGHTS_0']][ids]*w[:,:,None])
    for target,key in zip(prim['targets'],src['extras']['targetNames']):
        if key in mesh['extras']['targetNames']:
            slot=targets[mesh['extras']['targetNames'].index(key)]
            new[slot]+=(donor.a[target['POSITION']][ids]*w[:,:,None]).sum(1)
new[4]=weights.argsort(axis=1)[:,-4:]
w=np.take_along_axis(weights,new[4],axis=1)
new[5]=w/w.sum(1,keepdims=True)
shirt.a[12]=np.vstack([shirt.a[12],np.array(faces).reshape(-1,1)+len(p)])
for slot,values in new.items():
    shirt.a[slot]=np.vstack([shirt.a[slot],values])
f=shirt.a[12].reshape(-1,3)
t=shirt.a[0][f]
n=np.zeros_like(shirt.a[0])
for col in f.T:
    np.add.at(n,col,np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]))
shirt.a[1]=n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
save(shirt,path)
subprocess.run(['node',root/'scripts/garment-thumbnail.mjs',path],check=True)

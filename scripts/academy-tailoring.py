"""Generate the fitted Alex v2 academy preview. Run with NumPy from the repo root."""
from pathlib import Path
import hashlib
import json
import struct
import numpy as np

source = Path('review/alex-v2/creator-dev/academy_shirt.glb').read_bytes()
if hashlib.sha256(source).hexdigest() != '353ffc7abd048b348e77661dd964f4cd3121e04174d82251485cc7f7a576462b':
    raise ValueError('Review the vertex ranges for the new source before tailoring')
end = 20 + struct.unpack_from('<I',source,12)[0]
doc = json.loads(source[20:end])
data = bytearray(source[end+8:])
def read(index):
    a = doc['accessors'][index]
    view = doc['bufferViews'][a['bufferView']]
    assert a['componentType']==5126 and 'byteStride' not in view
    width = dict(VEC3=3,VEC4=4)[a['type']]
    offset = view.get('byteOffset',0)+a.get('byteOffset',0)
    return np.frombuffer(data,'<f4',a['count']*width,offset).reshape(-1,width)

p, color = read(0), read(3)
x,y,z = p.T
# Lower and taper the bulky waistband while keeping the shirt over the hips.
hem = np.clip((1.07-y)/.15,0,1)
x *= 1-.038*hem
z *= 1-.045*hem
y -= .032*hem
# Ease the cap sleeves and make room for the collar under the chin.
shoulders = np.clip((y-1.12)/.17,0,1)
x *= 1-.038*shoulders
y -= .009*shoulders
# Ease the two sleeve shells and their matching inner facings toward the
# upper-arm centreline, blending to zero where they join the shoulder.
fit = read(doc['meshes'][0]['primitives'][0]['targets'][6]['POSITION'])
for span in [slice(1238,1778), slice(1886,2426), slice(10874,11738)]:
    sleeve = p[span] + fit[span]
    sx, sy, sz = sleeve.T
    side = np.sign(sx)
    t = np.clip((1.214-sy)/.105,0,1)
    t = t*t*(3-2*t)
    # Narrow the opening, lift the low inner cuff and level its slant.
    sx += side*t*(.021-(abs(sx)-.18)*.21)
    sy += t*(.042-.36*(abs(sx)-.20))
    sz *= 1-.22*t
    fit[span] = sleeve - p[span]
fit_access = doc['accessors'][12]
fit_access.update(min=fit.min(0).tolist(), max=fit.max(0).tolist())
tie = slice(13534,13677)
x[tie] *= 1.13
z[tie] += .003
# Preserve the original knit shading, replacing the high contrast seams on
# the densely tessellated armholes and waist rib with two smooth trim bands.
color[:6266,:3] = np.clip(color[:6266,:3]*[1.04,1.09,1.16],0,1)
rib = slice(6266,8570)
color[rib,:3] = [.72,.626,.49]
# Use authored loops so both stripes track the curved hem continuously.
for row in (3,7):
    start=6266+192*row
    color[start:start+384,:3]=[.03,.156,.113]
color[8570:10586,:3] = [.81,.729,.59]
color[10874:11738,:3] = [.48,.49,.59]
color[tie,:3] = [.018,.21,.124]
color[tie,:3][abs(y[tie]+.45*x[tie]-1.244)<.004] = [.76,.61,.28]
for neck in [slice(13677,14262),slice(14483,15068)]:
    color[neck,:3] = [.79,.703,.55]
doc['materials'][0]['name']='AcademyIvoryKnit'
doc['accessors'][0].update(min=p.min(0).tolist(),max=p.max(0).tolist())
meta=json.dumps(doc,separators=(',',':')).encode()
meta+=b' '*(-len(meta)%4)
path=Path('assets/clothing/academy-r2/academy_shirt.glb')
path.parent.mkdir(exist_ok=True)
path.write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(data),len(meta),0x4e4f534a)+meta+struct.pack('<II',len(data),0x004e4942)+data)

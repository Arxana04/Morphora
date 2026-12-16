"""GLB binary reader, world-rest baker, and writer for Anya v2 review assets."""
import json
import struct
import numpy as np
from pathlib import Path

root = Path(__file__).resolve().parents[2]
out = root / 'review/anya-v2'


class GLB:
    def __init__(self, path):
        b = Path(path).read_bytes()
        n = struct.unpack_from('<I', b, 12)[0]
        g = self.g = json.loads(b[20:20 + n])
        self.a = []
        for a in g['accessors']:
            v = g['bufferViews'][a['bufferView']]
            byte_off = 28 + n + v.get('byteOffset', 0) + a.get('byteOffset', 0)
            dtype = {5123: '<u2', 5125: '<u4', 5126: '<f4', 5121: 'u1'}[a['componentType']]
            stride = {'MAT4': 16, 'VEC3': 3, 'VEC4': 4, 'VEC2': 2, 'SCALAR': 1}[a['type']]
            self.a.append(np.frombuffer(b, dtype, offset=byte_off, count=a['count'] * stride).reshape(a['count'], -1).copy())
        self.images = [
            b[28 + n + v.get('byteOffset', 0):28 + n + v.get('byteOffset', 0) + v['byteLength']]
            for i in g.get('images', [])
            for v in [g['bufferViews'][i['bufferView']]]
        ]
        self.world = np.zeros((len(g['nodes']), 4, 4))

        def walk(i, parent):
            node = g['nodes'][i]
            assert 'matrix' not in node
            s = node.get('scale', [1., 1., 1.])
            m = np.eye(4)
            if 'rotation' in node:
                qx, qy, qz, qw = node['rotation']
                r = np.array([
                    [1 - 2*(qy*qy + qz*qz), 2*(qx*qy - qz*qw),     2*(qx*qz + qy*qw)],
                    [2*(qx*qy + qz*qw),     1 - 2*(qx*qx + qz*qz), 2*(qy*qz - qx*qw)],
                    [2*(qx*qz - qy*qw),     2*(qy*qz + qx*qw),     1 - 2*(qx*qx + qy*qy)],
                ])
                m[:3, :3] = r @ np.diag(s)
            else:
                m[:3, :3] = np.diag(s)
            m[:3, 3] = node.get('translation', [0, 0, 0])
            self.world[i] = parent @ m
            for c in node.get('children', []):
                walk(c, self.world[i])

        for i in g['scenes'][0]['nodes']:
            walk(i, np.eye(4))
        self.ibm = g['skins'][0]['inverseBindMatrices']
        self.j = g['skins'][0]['joints']

    def bake(self):
        m = self.world[self.j] @ self.a[self.ibm].reshape(-1, 4, 4).transpose(0, 2, 1)
        p = self.g['meshes'][0]['primitives'][0]
        a = p['attributes']
        t = (m[self.a[a['JOINTS_0']]] * self.a[a['WEIGHTS_0']][:, :, None, None]).sum(1)
        for h in [a, *p.get('targets', [])]:
            x = self.a[h['POSITION']]
            x[:] = np.einsum('ijk,ik->ij', t[:, :3, :3], x) + (t[:, :3, 3] if h is a else 0)
        self.rebind()

    def rebind(self):
        self.a[self.ibm] = np.linalg.inv(self.world[self.j]).transpose(0, 2, 1).reshape(-1, 16)


def save(b, path):
    g = b.g
    buf = bytearray()
    g['bufferViews'] = []

    def append(data, target=None):
        i = len(g['bufferViews'])
        v = dict(buffer=0, byteOffset=len(buf), byteLength=len(data))
        if target:
            v['target'] = target
        g['bufferViews'].append(v)
        buf.extend(data)
        buf.extend(bytes(-len(buf) % 4))
        return i

    for a, x in zip(g['accessors'], b.a, strict=True):
        dtype = {5123: '<u2', 5125: '<u4', 5126: '<f4', 5121: 'u1'}[a['componentType']]
        x = x.astype(dtype).reshape(-1, x.shape[-1])
        assert np.isfinite(x).all()
        a['bufferView'] = append(x.tobytes(), None if a['type'] == 'MAT4' else 34963 if a['type'] == 'SCALAR' else 34962)
        a['count'] = len(x)
        if 'min' in a or a['type'] == 'VEC3':
            a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
    for i, data in zip(g.get('images', []), b.images, strict=True):
        i['bufferView'] = append(data)
    g['buffers'] = [dict(byteLength=len(buf))]
    h = json.dumps(g, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    Path(path).write_bytes(
        struct.pack('<4s4I', b'glTF', 2, len(h) + len(buf) + 28, len(h), 0x4e4f534a)
        + h
        + struct.pack('<II', len(buf), 0x004e4942)
        + buf
    )


if __name__ == '__main__':
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    b = GLB(out / 'anya-v1.glb')
    b.bake()
    print('World joint positions (mm) for 0..34:')
    print(np.round(b.world[:35, :3, 3] * 1000, 1))
    p = b.a[0]
    for p_idx, prim in enumerate(b.g['meshes'][0]['primitives']):
        f = b.a[prim['indices']].reshape(-1, 3)
        i, j = f.flatten(), np.roll(f, -1, axis=1).flatten()
        n, labels = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(len(p),) * 2), directed=False)
        comps = np.unique(labels[i])
        print(f'Primitive {p_idx}: {len(f)} tris, {len(comps)} components')
        for k in comps:
            ids = np.where(labels == k)[0]
            x = p[ids] * 1000
            print(f'  [{ids.min():5d}..{ids.max():5d}] verts={len(ids):5d} min={x.min(0).round(1)} max={x.max(0).round(1)}')

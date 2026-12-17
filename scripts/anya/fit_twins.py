"""Fit Anya's hanging locks and rolled hood in bind space after refine_body.py."""
import numpy as np
from glb import GLB, root, save


def smooth(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def fit(path, hair):
    b = GLB(path)
    mesh = b.g['meshes'][0]
    extra = mesh['extras']
    if extra.get('twinFit'):
        return
    assert extra['anyaAnatomy'] == 1
    prim = mesh['primitives'][0]
    pos = b.a[prim['attributes']['POSITION']]
    normal = b.a[prim['attributes']['NORMAL']]
    old = pos.copy()
    if hair:
        # Reuse the artist's per-lock falloff. No scalp or fastener displacement.
        hood = b.a[prim['targets'][extra['targetNames'].index('hoodClearance')]['POSITION']]
        pos += 0.18 * hood
    else:
        # Lower the top of the rolled hood, leaving sleeves and neckline intact.
        x, y, z = pos.T
        y -= 0.032 * smooth((y - 1.208) / .092) * smooth((.06 - z) / .07)
    # Rotate the authored normals by the local change in surface orientation.
    faces = b.a[prim['indices']].reshape(-1, 3)
    def directions(points):
        i, j, k = faces.T
        cross = np.cross(points[j] - points[i], points[k] - points[i])
        sums = np.zeros_like(points, dtype=float)
        for ids in (i, j, k):
            np.add.at(sums, ids, cross)
        return sums / np.maximum(np.linalg.norm(sums, axis=1, keepdims=True), 1e-15)
    a, c = directions(old), directions(pos)
    axis = np.cross(a, c)
    turn = np.cross(axis, normal)
    normal += turn + np.cross(axis, turn) / (1 + (a*c).sum(1, keepdims=True))
    extra['twinFit'] = 1
    save(b, path)


if __name__ == '__main__':
    fit(root / 'assets/hair/anya_low_twins.glb', True)
    fit(root / 'assets/clothing/female/hoodie.glb', False)


def align_garment(path, body):
    """The tops and shorts still carry the pre-portrait head pivot."""
    b = GLB(path)
    names = [b.g['nodes'][i]['name'] for i in b.j]
    assert names == [body.g['nodes'][i]['name'] for i in body.j]
    head = names.index('Head')
    dst = b.g['nodes'][b.j[head]]
    src = body.g['nodes'][body.j[head]]
    if dst['translation'] == src['translation']:
        assert np.array_equal(b.a[b.ibm], body.a[body.ibm])
        return
    assert np.isclose((dst['translation'][1] - src['translation'][1]) * .895, .022)
    changed = np.where(np.any(b.a[b.ibm] != body.a[body.ibm], axis=1))[0]
    assert {names[i] for i in changed} == {'Head', 'Hair', 'LeftEye', 'RightEye', 'Jaw'}
    # Do not change the fit of any weighted vertex by copying a different rest pose.
    for p in b.g['meshes'][0]['primitives']:
        attrs = p['attributes']
        joints = b.a[attrs['JOINTS_0']]
        assert not np.any(b.a[attrs['WEIGHTS_0']][np.isin(joints, changed)])
    dst['translation'] = src['translation']
    b.a[b.ibm][changed] = body.a[body.ibm][changed]
    save(b, path)


if __name__ == '__main__':
    body = GLB(root / 'assets/bodies/female/female_base_v2.glb')
    for name in ('crew_tee', 'hoodie', 'shorts'):
        align_garment(root / f'assets/clothing/female/{name}.glb', body)

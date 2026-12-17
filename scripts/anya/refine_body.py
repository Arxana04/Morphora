"""Apply Anya's anatomy pass once to newly built v2 assets, in bind space (mm)."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.sparse import coo_matrix, diags
from build import normals
from glb import GLB, root, save
from phase1_rig import SH_C, EL_C, U_UP, U_LO, rewalk_with_rotation


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x, center, radius):
    return np.exp(-((x - center) / radius) ** 2)


def align_rig(b):
    # Shorten each clavicle in its parent's space. Descendants inherit the
    # shoulder displacement, retaining their lengths and animation axes.
    nodes = b.g['nodes']
    parents = {i: j for j, n in enumerate(nodes) for i in n.get('children', [])}
    for i, node in enumerate(nodes):
        name = node['name']
        if name not in ('LeftShoulder', 'RightShoulder', 'LeftUpperArm', 'RightUpperArm'):
            continue
        dx, dy = (-4, -1) if name.endswith('Shoulder') else (-9, -7)
        shift = np.array([dx if name.startswith('Left') else -dx, dy, 0.]) / 1000
        local = np.linalg.solve(b.world[parents[i], :3, :3], shift)
        node['translation'] = (node['translation'] + local).tolist()
    rewalk_with_rotation(b)


def add_target(b, mesh, name, delta):
    prim = mesh['primitives'][0]
    names = mesh['extras']['targetNames']
    if name not in names:
        names.append(name)
        mesh['weights'].append(0.)
        prim['targets'].append({'POSITION': len(b.a)})
        b.g['accessors'].append(dict(type='VEC3', componentType=5126, count=len(delta)))
        b.a.append(None)
    b.a[prim['targets'][names.index(name)]['POSITION']] = (delta * .001).astype('f4')


def neighbors(p, faces):
    # Weld coincident seam samples only for relaxation. Keep UVs, face
    # indices, portrait and garment panel boundaries in the exported mesh.
    _, inverse = np.unique(p.round(4), axis=0, return_inverse=True)
    inverse = inverse.ravel()
    i, j, k = inverse[faces].T
    a, b = np.r_[i, j, k], np.r_[j, k, i]
    n = inverse.max() + 1
    adj = coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n)).tocsr()
    adj = adj.maximum(adj.T)
    adj.data.fill(1.)
    weld = coo_matrix((np.ones(len(p)), (inverse, np.arange(len(p)))), shape=(n, len(p))).tocsr()

    def average(matrix):
        return diags(1 / np.maximum(1., matrix.sum(axis=1).A1)) @ matrix

    return weld.T @ average(adj) @ average(weld)


def refine_surface(b, attrs, p, faces, amount, body):
    active = amount > 0
    adj = neighbors(p, faces)
    if body:
        # Relax the existing loops tangentially and damp sharp creases
        # without collapsing the underarm or flattening the iliac crest.
        for _ in range(2):
            n = normals(p, faces)
            d = adj @ p - p
            d -= .52 * n * (n * d).sum(1)[:, None]
            p += d * (.34 * amount[:, None])

    joints, weights = (b.a[attrs[k]] for k in ('JOINTS_0', 'WEIGHTS_0'))
    dense = np.zeros((len(p), len(b.j)))
    np.add.at(dense, (np.arange(len(p))[:, None], joints), weights)
    for _ in range(2):
        dense += .46 * amount[:, None] * (adj @ dense - dense)
    ids = np.argsort(-dense[active], axis=1)[:, :4]
    w = np.take_along_axis(dense[active], ids, axis=1)
    joints[active] = ids
    weights[active] = w / w.sum(1)[:, None]
    # Only the fraction carried by the moving humerus needs to be
    # subtracted from the shoulder morphs. Fingers inherit the same shift.
    carried = np.zeros(len(b.j))
    for j, i in enumerate(b.j):
        if b.g['nodes'][i]['name'] in ('LeftUpperArm', 'RightUpperArm'):
            stack = [i]
            while stack:
                child = stack.pop()
                carried[b.j.index(child)] = 1
                stack.extend(b.g['nodes'][child].get('children', []))
    return (carried[joints] * weights).sum(1)


def reshape(b, kind):
    mesh = b.g['meshes'][0]
    prim = mesh['primitives'][0]
    attrs = prim['attributes']
    faces = b.a[prim['indices']].reshape(-1, 3)
    old = b.a[attrs['POSITION']].astype(float) * 1000
    x, y, z = old.T
    a, s = abs(x), np.sign(x)
    body, tee, hood = kind == 'body', kind == 'crew_tee', kind == 'hoodie'
    cage = np.arange(len(x)) >= mesh['extras'].get('cageOffset', 0)
    upper = cage * (1 - smooth(1215, 1250, y))
    arm = np.maximum(smooth(165, 211, a) * smooth(650, 740, y),
                     smooth(111, 172, a) * smooth(994, 1080, y)) * upper
    core = (1 - arm) * upper
    flank = np.clip(x / 107, -1, 1)
    depth = np.clip(z / 72, -1, 1)
    front, back = smooth(0, 64, z), smooth(0, 62, -z)
    shoulder = np.maximum(arm, smooth(39, 148, a) * smooth(1060, 1180, y)) * upper
    axilla = bell(a, 125, 28) * bell(y, 1144, 38) * upper
    fold = axilla * (bell(z, 31, 19) + bell(z, -39, 20))
    waist = bell(y, 974, 68)
    crest = bell(y, 825, 87)
    rib = bell(y, 1112, 87)
    sternum = smooth(0, 37, a)
    chest = bell(a, 44, 38) * bell(y, 1094, 46) * front * core
    blade = bell(a, 61, 39) * bell(y, 1130, 55) * back * core

    # Cross-section changes blend continuously from thigh to neck.
    h = [665, 755, 819, 870, 921, 972, 1015, 1060, 1110, 1167, 1201, 1245]
    w = [0, 2, 4, 2.5, -3, -7, -6, -6, -9, -11, -10, 0]
    width = PchipInterpolator(h, w)(np.clip(y, h[0], h[-1]))
    p = old.copy()
    p[:, 0] += flank * core * width - s * 13 * arm
    p[:, 1] -= 8 * shoulder + 2.5 * core * bell(a, 79, 31) * bell(y, 1210, 24)
    p[:, 2] += chest * (4.8 + 3.2 * sternum) - 3.4 * rib * front * core
    p[:, 2] += core * front * (2.2 * bell(y, 916, 53) - 2.4 * waist)
    p[:, 2] += core * back * (3.4 * rib + 3.2 * waist - 2 * crest) - 2.2 * blade
    p[:, 2] += core * back * bell(a, 0, 18) * bell(y, 1010, 151) * 1.6
    p[:, 2] += np.sign(z) * 2.4 * fold
    p[:, 1] -= 3.5 * axilla * bell(z, 0, 30)

    # Taper perpendicular to the bent arm, preserving elbow and wrist axes.
    q = np.c_[a, y, z]
    t = (q - SH_C) @ U_UP
    u = (q - EL_C) @ U_LO
    blend = smooth(-34, 34, u)[:, None]
    axis = (1 - blend) * (SH_C + t[:, None] * U_UP) + blend * (EL_C + u[:, None] * U_LO)
    radial = q - axis
    radial[:, 0] *= s
    radial /= np.maximum(19, np.linalg.norm(radial, axis=1))[:, None]
    bicep = bell(t, 111, 68)
    elbow = bell(u, 0, 40)
    taper = arm * (2.4 * bell(t, 29, 56) + 1.9 * bicep + .8 * elbow)
    p -= radial * taper[:, None]

    if not body:
        # Fabric bridges the sternum. Preserve ease at the waist and hips
        # independently of sleeve taper and collar circumference.
        slack = 1. if hood else .6
        p[:, 0] += core * flank * (slack * (3 * waist + 1.3 * rib) + 1.2 * crest)
        p[:, 2] += core * depth * (1.5 * crest + 1.6 * waist * slack)
        p[:, 2] += core * front * bell(y, 1095, 57) * (2 + 5 * (1 - sternum))
        if tee:
            hem = (1 - smooth(870, 930, y)) * core
            p[:, 1] -= 12 * hem
            p[:, 0] += 5 * hem * flank
            p[:, 2] += 3 * hem * depth

    region = np.maximum.reduce([axilla * 1.5, shoulder * bell(a, 147, 52),
                                rib * core * .48, crest * core * .72, arm * elbow * .62])
    region = np.clip(region, 0, 1) * smooth(650, 765, y) * (a < 388) * cage
    carried = refine_surface(b, attrs, p, faces, region, body)
    b.a[attrs['POSITION']][cage] = p[cage] * .001
    n = normals(p, faces)
    active = cage & (y > 640) & (y < 1250)
    b.a[attrs['NORMAL']][active] = n[active]

    # Keep the existing preset keys. Separate lateral, sagittal and soft
    # tissue controls, sharing their displacement fields with the clothing.
    def vector(dx=0., dy=0., dz=0.):
        return np.stack(np.broadcast_arrays(dx, dy, dz, x)[:3], axis=1)

    def original(name):
        idx = mesh['extras']['targetNames'].index(name)
        return b.a[prim['targets'][idx]['POSITION']] * 1000

    leg = (1 - smooth(684, 790, y))[:, None]
    fullness = core * (7 * waist + 7 * crest + 5 * rib)
    soft = vector(flank * fullness, 0, depth * fullness) + radial * (arm * 3.5 * bicep)[:, None]
    muscle = vector(flank * (2 * rib - 1.4 * waist) * core, 0, 1.3 * chest - 1.7 * blade)
    muscle += radial * (arm * (3.8 * bicep + 2 * bell(u, 75, 49)))[:, None]
    shapes = {
        'bodyMass': soft * (1 - leg) + leg * original('bodyMass'),
        'muscularity': muscle * (1 - leg) + .62 * leg * original('muscularity'),
        'hipWidth': vector(11 * flank * crest * core),
        'waistWidth': vector(11 * flank * waist * core, 0, 3 * depth * waist * core),
        'waistDefinition': vector(-6 * flank * waist * core, 0, -2 * depth * waist * core),
    }
    if kind != 'shorts':
        # The assembler moves the joint in parent space (.895 root scale).
        residual = shoulder - carried
        shapes.update(
            shoulderWidth=vector(s * 8.95 * residual),
            shoulderSlope=vector(0, -7.16 * residual),
            chestWidth=vector(9 * flank * rib * core),
            torsoDepth=vector(0, 0, 8 * depth * core * smooth(820, 963, y)),
            chestContour=vector(0, 0, 7 * chest * (.72 + .28 * sternum) +
                                (0 if body else 3 * (1 - sternum) * front * core * bell(y, 1094, 48))),
        )
        for side, sign in [('Left', 1), ('Right', -1)]:
            lift = (s == sign) * axilla
            shapes['raise' + side] = vector(s * 3 * lift, 6 * lift,
                                              np.sign(z) * (s == sign) * 3 * fold)
    for name, delta in shapes.items():
        delta[~cage] = 0
        add_target(b, mesh, name, delta)


if __name__ == '__main__':
    assets = root / 'assets'
    paths = {'body': assets / 'bodies/female/female_base_v2.glb',
             **{k: assets / f'clothing/female/{k}.glb' for k in ('crew_tee', 'hoodie', 'shorts')},
             'hair': assets / 'hair/anya_low_twins.glb'}
    for kind, path in paths.items():
        b = GLB(path)
        extras = b.g['meshes'][0]['extras']
        if extras.get('anyaAnatomy'):
            continue
        if kind != 'hair':
            reshape(b, kind)
        else:
            for name, mm in [('torsoDepth', 8), ('chestContour', 7)]:
                p = b.a[b.g['meshes'][0]['primitives'][0]['attributes']['POSITION']] * 1000
                d = np.zeros_like(p)
                d[:, 2] = mm * smooth(1195, 1090, p[:, 1]) * smooth(20, 80, p[:, 2])
                add_target(b, b.g['meshes'][0], name, d)
        # Hair rebuilt from a refined body already inherits the new bind.
        if b.g['nodes'][16]['translation'][0] > .059:
            align_rig(b)
        extras['anyaAnatomy'] = 1
        save(b, path)

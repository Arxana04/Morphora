"""Build isolated Anya v2 review assets (female_base_v2, modular crew_tee & shorts, collision proxies, regions).
Never writes into the production registry or overwrites assets/bodies/female/anya_body.glb."""
import hashlib
import json
import subprocess
import tempfile
import numpy as np
from pathlib import Path
from glb import GLB, out, root, save
from phase1_rig import (
    EL_C,
    NECK_SHORTEN_MM,
    SH_C,
    U_LO,
    U_UP,
    WR_C,
    align_skeleton_phase1,
    load_phase1_obj,
    rewalk_with_rotation,
    skin_weights_phase1,
    targets_phase1,
)

SOURCE_REPO = Path(
    '/Users/mahipatni/.gemini/antigravity/brain/11fc5118-4308-4e3c-af33-8cf5e79b80bc/scratch/character-library'
)


def reduce(pos, norm, uv, idx, count):
    with tempfile.TemporaryDirectory() as d:
        for k, x in [('p', pos), ('a', np.c_[norm, uv]), ('f', idx)]:
            x.astype('uint32' if k == 'f' else 'float32').tofile(Path(d) / k)
        subprocess.run(['node', Path(__file__).with_name('reduce.mjs'), d, str(count)], check=True)
        f = np.fromfile(Path(d) / 'result', dtype='uint32').reshape(-1, 3)
        x, y, z = pos[f].transpose(1, 0, 2)
        f = f[np.linalg.norm(np.cross(y - x, z - x), axis=1) > 1e-12]
        ids, inv = np.unique(f.ravel(), return_inverse=True)
        return ids, inv.reshape(-1, 3)


def normals(p, f):
    x, y, z = p[f].transpose(1, 0, 2)
    n = np.zeros_like(p)
    np.add.at(n, f, np.cross(y - x, z - x)[:, None, :])
    return n / np.maximum(1e-12, np.linalg.norm(n, axis=1)[:, None])


def render_anya_portrait():
    """Render Anya's 1024x1024 crisp anime portrait texture (amber eyes, blush, nose, smile, #FFD1B6 skin)."""
    with tempfile.TemporaryDirectory() as d:
        png_path = Path(d) / 'portrait.png'
        subprocess.run(['node', str(Path(__file__).with_name('portrait.mjs')), str(png_path)], check=True)
        return png_path.read_bytes()


def targets(p, r):
    """Compute 7 anatomical morph targets (bodyMass, muscularity, shoulderWidth, chestWidth, waistWidth, hipWidth, neckThickness) in metres."""
    x, y, z = p.T
    arm = np.isin(r, ['arm', 'shoulder']) & (abs(x) > 125)
    leg = np.isin(r, ['leg', 'hip']) & (y < 782)
    neck = np.isin(r, ['neck']) & (y >= 1244) & (y < 1316)
    core = np.isin(r, ['torso', 'hip', 'shoulder']) & ~(arm | leg)

    cx_arm = np.where(
        y >= 954.6,
        174.8 + (152.1 - 174.8) * np.clip((y - 954.6) / (1205.1 - 954.6), 0, 1),
        197.4 + (174.8 - 197.4) * np.clip((y - 744.5) / (954.6 - 744.5), 0, 1),
    )
    dx = x - np.sign(x) * np.where(arm, cx_arm, np.where(leg, 71.0, 0.0))
    # Prevent inner thigh surfaces from crossing midline x=0 during bodyMass/hipWidth expansion
    medial_damp = np.where(leg & (np.sign(x) * dx < 0), np.clip((np.abs(x) - 4.0) / 38.0, 0.0, 1.0), 1.0)
    d = np.c_[dx * medial_damp, np.zeros(len(x)), z]
    d /= np.maximum(20.0, np.linalg.norm(d, axis=1))[:, None]

    def g(h, w):
        return np.exp(-((y - h) / w) ** 2)

    upper_arm = g(1070, 92) + 0.65 * g(890, 76)
    lower_leg = g(650, 130) + 0.68 * g(325, 98)

    mass = core * 14.5 + arm * 5.5 * upper_arm + leg * 7.5 * lower_leg
    muscle = core * g(1118, 90) * 9.5 + arm * 6.5 * upper_arm + leg * 8.5 * lower_leg
    # Gently shift arms outward smoothly across shoulder->arm so there is no |x|=125 step on wide presets
    arm_blend = np.where(np.isin(r, ['arm', 'shoulder']), np.clip((np.abs(x) - 85.0) / 60.0, 0.0, 1.0), 0.0)
    arm_out_mass = np.c_[np.sign(x) * arm_blend * g(1110, 175) * 13.0, np.zeros((len(x), 2))]
    arm_out_chest = np.c_[np.sign(x) * arm_blend * g(1112, 145) * 12.5, np.zeros((len(x), 2))]

    shoulder = np.c_[
        np.sign(x) * (arm | core) * np.clip((abs(x) - 38.0) / 86.0, 0, 1) * g(1185, 145) * 18.0,
        -4.5 * (arm | core).astype(float) * np.clip((abs(x) - 80.0) / 60.0, 0, 1) * g(1200, 65),
        np.zeros(len(x)),
    ]
    chest = d * (core * g(1112, 92) * 19.0)[:, None] + arm_out_chest
    waist = d * (core * g(964, 72) * 20.0)[:, None]
    hip = d * ((core | leg) * g(832, 76) * 19.0)[:, None]

    # Radial neck thickness morph target (fades smoothly to 0 before jaw/skull at y >= 1316 mm)
    neck_fade = np.clip((1316.0 - y) / 28.0, 0, 1) * np.clip((y - 1230.0) / 28.0, 0, 1)
    dn = np.c_[x, np.zeros(len(x)), z + 4.0]
    dn /= np.maximum(15.0, np.linalg.norm(dn, axis=1))[:, None]
    neck_thick = dn * ((neck | core) * neck_fade * 8.5)[:, None]

    return [a * 0.001 for a in [d * mass[:, None] + arm_out_mass, d * muscle[:, None], shoulder, chest, waist, hip, neck_thick]]


def strip(b, keep):
    g = b.g
    remap = {old: new for new, old in enumerate(keep)}
    g['accessors'] = [g['accessors'][i] for i in keep]
    b.a = [b.a[i] for i in keep]
    g['skins'][0]['inverseBindMatrices'] = remap[b.ibm]
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            p['indices'] = remap[p['indices']]
            for d in [p['attributes'], *p.get('targets', [])]:
                for k, v in d.items():
                    d[k] = remap[v]


def rewalk_and_rebind(b):
    g = b.g
    b.world = np.zeros((len(g['nodes']), 4, 4))

    def walk(i, parent):
        node = g['nodes'][i]
        m = np.diag([*node.get('scale', [1.0, 1.0, 1.0]), 1.0])
        m[:3, 3] = node.get('translation', [0, 0, 0])
        b.world[i] = parent @ m
        for c in node.get('children', []):
            walk(c, b.world[i])

    for i in g['scenes'][0]['nodes']:
        walk(i, np.eye(4))
    b.rebind()


def adjust_skeleton(b):
    """Align Anya's skeleton to Phase 1's ~38° relaxed A-pose, 7.27-head stature, and 5-finger hands."""
    align_skeleton_phase1(b)


def source():
    path = out / 'anya-v1.glb'
    assert hashlib.sha256(path.read_bytes()).hexdigest() == '175dcc7c4ca74b3f7b8cfc74283a2d880eeac5d16a47c4c6cd553606919c79cf'
    b = GLB(path)
    b.bake()
    return b


def build_hair():
    """Load Anya's Hair1.glb (clean authored LOD1) or Hair0.glb, simplify cleanly, and apply her rich purple palette."""
    hb = GLB(SOURCE_REPO / 'anya/character/hair/Hair1.glb')
    ha = hb.a
    hp = hb.g['meshes'][0]['primitives'][0]['attributes']
    hpos_idx = hp['POSITION']
    hnorm_idx = hp['NORMAL']
    huv_idx = hp['TEXCOORD_0']
    hcol_idx = hp['COLOR_0']
    hidx_idx = hb.g['meshes'][0]['primitives'][0]['indices']

    ids, hf = reduce(ha[hpos_idx], ha[hnorm_idx], ha[huv_idx], ha[hidx_idx].reshape(-1, 3), 4700)
    pos = ha[hpos_idx][ids]
    norm = ha[hnorm_idx][ids]
    uv = ha[huv_idx][ids]
    src_col = ha[hcol_idx][ids]

    # Rich dark purple / violet anime hair shading matching Anya's VioletLayers & VioletSilk
    r = src_col[:, 0]
    base_rgb = np.where(
        r[:, None] < 0.61,
        [[0.042, 0.018, 0.068]],
        np.where(r[:, None] < 0.80, [[0.068, 0.029, 0.108]], [[0.098, 0.044, 0.152]]),
    )
    mul = 0.84 + 0.30 * np.sin(uv[:, 0] * np.pi) ** 2 + 0.09 * np.cos(uv[:, 0] * 15.0 + uv[:, 1] * 2.0)
    rgba = np.ones((len(pos), 4), dtype='float32')
    rgba[:, :3] = np.clip(base_rgb * mul[:, None], 0.0, 1.0)
    return pos, norm, uv, rgba, hf


def build_collision_proxies(b, p_mm):
    """Compute anatomical collision capsules & spheres matching the Phase 1 ~38° A-pose geometry."""
    hand_tip = (WR_C + (WR_C - EL_C) * 0.42).tolist()
    proxies = {
        'version': 'female_base_v2',
        'units': 'world_rest_mm',
        'capsules': [
            {'name': 'head', 'bone': 'Head', 'a': [0, 1345 - NECK_SHORTEN_MM, 5], 'b': [0, 1445 - NECK_SHORTEN_MM, 0], 'radius': 75},
            {'name': 'neck', 'bone': 'Neck', 'a': [0, 1235, -6], 'b': [0, 1312 - NECK_SHORTEN_MM, -6], 'radius': 38},
            {'name': 'upper_torso', 'bone': 'Chest', 'a': [0, 1055, 0], 'b': [0, 1175, -2], 'radius': 98},
            {'name': 'abdomen', 'bone': 'Spine', 'a': [0, 910, 2], 'b': [0, 1025, 3], 'radius': 85},
            {'name': 'pelvis', 'bone': 'Hips', 'a': [-44, 825, -4], 'b': [44, 825, -4], 'radius': 91},
        ],
    }
    for side, s in [('left', 1), ('right', -1)]:
        proxies['capsules'].extend([
            {'name': f'{side}_shoulder', 'bone': f'{side.title()}Shoulder', 'a': [s * 54, 1214, -2], 'b': [s * SH_C[0], SH_C[1], SH_C[2]], 'radius': 40},
            {'name': f'{side}_upper_arm', 'bone': f'{side.title()}UpperArm', 'a': [s * SH_C[0], SH_C[1], SH_C[2]], 'b': [s * EL_C[0], EL_C[1], EL_C[2]], 'radius': 29},
            {'name': f'{side}_forearm', 'bone': f'{side.title()}LowerArm', 'a': [s * EL_C[0], EL_C[1], EL_C[2]], 'b': [s * WR_C[0], WR_C[1], WR_C[2]], 'radius': 24},
            {'name': f'{side}_hand', 'bone': f'{side.title()}Hand', 'a': [s * WR_C[0], WR_C[1], WR_C[2]], 'b': [s * hand_tip[0], hand_tip[1], hand_tip[2]], 'radius': 22},
            {'name': f'{side}_thigh', 'bone': f'{side.title()}UpperLeg', 'a': [s * 72, 775, 0], 'b': [s * 72, 460, 0], 'radius': 57},
            {'name': f'{side}_calf', 'bone': f'{side.title()}LowerLeg', 'a': [s * 72, 444, 0], 'b': [s * 72, 102, -3], 'radius': 41},
            {'name': f'{side}_foot', 'bone': f'{side.title()}Foot', 'a': [s * 72, 26, -26], 'b': [s * 69, 20, 145], 'radius': 33},
        ])
    (out / 'collision_proxies.json').write_text(json.dumps(proxies, indent=2))
    return proxies


def _keep_phase1_body_quads(p_mm, quads_np, qgroups):
    """Keep full Phase 1 body, neck, submental jaw underside, and 18-segment curved ears;
    hide only anterior face/crown quads covered directly by Anya's 1024x1024 textured face mesh."""
    is_non_ear_skull = ~np.isin(qgroups, ['ear']) & np.all(p_mm[quads_np, 1] > 1320.0, axis=1)
    keep_q = quads_np[~is_non_ear_skull]
    f = keep_q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    ids, inv = np.unique(f.ravel(), return_inverse=True)
    return ids, inv.reshape(-1, 3), keep_q


def body():
    b = source()
    a = b.a
    g = b.g

    # Fix Anya v1's corrupted face V UVs (were halved twice -> multiply face V by 4.0 for 1024x1024 atlas)
    a[2][:34161, 1] *= 4.0
    # Scale textured Face positions cleanly around Head pivot (0, 1.325, 0) -> scale 1.12/1.16 and align to the adjusted head joint
    head_pivot = np.array([0.0, 1.325, 0.0])
    head_mask_verts = np.arange(len(a[0]))
    is_face = head_mask_verts < 34161
    a[0][is_face] = (a[0][is_face] - head_pivot) * (1.12 / 1.16) + np.array([0.0, 1.320 - NECK_SHORTEN_MM / 1000, 0.0])

    # Update skeleton (~38° A-pose arms, Head 1.12, legs, 5 fingers per hand) and recompute IBMs
    adjust_skeleton(b)

    # Extract & simplify textured Face (4500 tris); old blocky v1 ears are replaced by Phase 1's 18-seg curved ears!
    tri = a[12].reshape(-1, 3)
    face_tris = tri[tri.max(1) < 34161]
    ids, head = reduce(a[0], a[1], a[2], face_tris, 4500)

    # Load approved Phase 1 refined quad mesh & rig onto humanoid_v1
    p_full, quads_full, qgroups_full, gbv_full = load_phase1_obj()
    j_full, w_full, r_full = skin_weights_phase1(p_full, gbv_full)
    t_full = targets_phase1(p_full, r_full)

    # Export raw Phase 1 quad cage snapshot into review/anya-v2/cage.obj
    with (out / 'cage.obj').open('w') as file:
        np.savetxt(file, p_full * 0.001, fmt='v %.7f %.7f %.7f')
        np.savetxt(file, quads_full + 1, fmt='f %d %d %d %d')

    keep_ids, f_raw, _ = _keep_phase1_body_quads(p_full, quads_full, qgroups_full)
    p = p_full[keep_ids]
    j = j_full[keep_ids]
    w = w_full[keep_ids]
    r = r_full[keep_ids]
    cage_targets = [t_arr[keep_ids] for t_arr in t_full]
    f = f_raw

    # Tuck the open jaw rim inside the portrait mesh. Raise the rear more
    # than the chin to follow the skull base while preserving the neck rings.
    jaw = r == 'head'
    x, y, z = p[jaw].T
    lift = np.clip((y - 1308) / 16, 0, 1)
    rear = np.clip((65 - z) / 95, 0, 1)
    p[jaw, 0] = x * (1 - .24 * lift)
    p[jaw, 1] = y + lift * (13 + 24 * rear)
    p[jaw, 2] = z * (1 - .19 * lift) + 4 * lift

    # Compress the neck above the collar, translating the jaw and ears rigidly.
    neck = r == 'neck'
    p[neck, 1] -= NECK_SHORTEN_MM * np.clip((p[neck, 1] - 1230) / 80, 0, 1)
    p[jaw | (r == 'ear'), 1] -= NECK_SHORTEN_MM

    # Hair
    hpos, hnorm, huv, hrgba, hf = build_hair()
    print('anya v2 (Phase1 body) tris -> body+ears:', len(f), 'face:', len(head), 'hair:', len(hf), 'total:', len(f) + len(head) + len(hf))

    # Merge textured Face with Phase 1 Body + Curved Ears into AnyaBodyMesh
    n = normals(p, f)
    color = np.ones((len(p), 4), dtype='float32')
    # Shade only the inner ear. Face and neck share the same skin albedo.
    is_ear = r == 'ear'
    color[is_ear, :3] *= 0.96

    head_col = np.ones((len(ids), 4), dtype='float32')
    head_uv = a[2][ids].copy()
    cage_uv = np.tile([0.032, 0.05], (len(p), 1))

    # 7 morph targets: 6 standard + neckThickness
    morph_names = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth', 'neckThickness']

    # Resize a to hold head + cage attributes + 7 morph targets + 5 hair accessors
    # Replace portrait image with clean 1024x1024 portrait PNG
    b.images = [render_anya_portrait()]
    g['images'] = [{'bufferView': 0, 'mimeType': 'image/png'}]
    g['textures'] = [{'source': 0, 'sampler': 0}]

    # Build clean accessor list from scratch on b
    old_ibm = b.a[b.ibm].copy()
    new_a = []
    g['accessors'] = []

    def add_acc(arr, typ, comp_type, add_bounds=False):
        idx = len(new_a)
        new_a.append(np.ascontiguousarray(arr))
        acc = {'bufferView': 0, 'componentType': comp_type, 'count': len(arr), 'type': typ}
        if add_bounds:
            acc['min'] = arr.min(0).tolist()
            acc['max'] = arr.max(0).tolist()
        g['accessors'].append(acc)
        return idx

    pos_all = np.vstack((a[0][ids], p * 0.001)).astype('float32')
    norm_all = np.vstack((a[1][ids], n)).astype('float32')
    uv_all = np.vstack((head_uv, cage_uv)).astype('float32')
    col_all = np.vstack((head_col, color)).astype('float32')
    jnt_all = np.vstack((a[4][ids], j)).astype('uint16')
    wgt_all = np.vstack((a[5][ids], w)).astype('float32')
    jnt_all[wgt_all == 0] = 0
    idx_all = np.vstack((head, f + len(ids))).reshape(-1, 1).astype('uint32')

    attrs = {
        'POSITION': add_acc(pos_all, 'VEC3', 5126, True),
        'NORMAL': add_acc(norm_all, 'VEC3', 5126),
        'TEXCOORD_0': add_acc(uv_all, 'VEC2', 5126),
        'COLOR_0': add_acc(col_all, 'VEC4', 5126),
        'JOINTS_0': add_acc(jnt_all, 'VEC4', 5123),
        'WEIGHTS_0': add_acc(wgt_all, 'VEC4', 5126),
    }
    prim_targets = []
    for t_arr in cage_targets:
        zero_head = np.zeros((len(ids), 3), dtype='float32')
        prim_targets.append({'POSITION': add_acc(np.vstack((zero_head, t_arr.astype('float32'))), 'VEC3', 5126, True)})

    ibm_acc = add_acc(old_ibm.astype('float32'), 'MAT4', 5126)
    g['skins'][0]['inverseBindMatrices'] = ibm_acc

    g['meshes'] = [
        {
            'name': 'AnyaBodyMesh',
            'primitives': [
                {
                    'attributes': attrs,
                    'indices': add_acc(idx_all, 'SCALAR', 5125),
                    'material': 0,
                    'targets': prim_targets,
                }
            ],
            'weights': [0.0] * len(morph_names),
            'extras': {
                'targetNames': morph_names,
                'bodyVersion': 'female_base_v2',
                'cageOffset': int(len(ids)),
            },
        },
        {
            'name': 'AnyaBodyMesh_Hair',
            'primitives': [
                {
                    'attributes': {
                        'POSITION': add_acc(hpos.astype('float32'), 'VEC3', 5126, True),
                        'NORMAL': add_acc(hnorm.astype('float32'), 'VEC3', 5126),
                        'TEXCOORD_0': add_acc(huv.astype('float32'), 'VEC2', 5126),
                        'COLOR_0': add_acc(hrgba.astype('float32'), 'VEC4', 5126),
                    },
                    'indices': add_acc(hf.reshape(-1, 1).astype('uint32'), 'SCALAR', 5125),
                    'material': 1,
                }
            ],
        },
    ]

    g['materials'] = [
        {
            'name': 'mat_body_skin',
            'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 0},
                'baseColorFactor': [1, 1, 1, 1],
                'roughnessFactor': 0.80,
                'metallicFactor': 0.0,
            },
        },
        {
            'name': 'mat_hair_anya',
            'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorFactor': [1, 1, 1, 1],
                'roughnessFactor': 0.62,
                'metallicFactor': 0.05,
            },
        },
    ]

    hair_node_idx = len(g['nodes'])
    g['nodes'].append({'name': 'AnyaBody_Hair', 'mesh': 1})
    g['nodes'][5]['children'] = [*g['nodes'][5].get('children', []), hair_node_idx]
    b.a = new_a
    save(b, out / 'female_base_v2.glb')

    masks = {str(key): (np.where(r == key)[0] + len(ids)).tolist() for key in np.unique(r)}
    (out / 'regions.json').write_text(json.dumps(masks))
    build_collision_proxies(b, p)


def set_surface(b, p, f, j, w, color, delta, morph_names):
    g = b.g
    new_a = []
    g['accessors'] = []

    def add_acc(arr, typ, comp_type, add_bounds=False):
        idx = len(new_a)
        new_a.append(np.ascontiguousarray(arr))
        acc = {'bufferView': 0, 'componentType': comp_type, 'count': len(arr), 'type': typ}
        if add_bounds:
            acc['min'] = arr.min(0).tolist()
            acc['max'] = arr.max(0).tolist()
        g['accessors'].append(acc)
        return idx

    attrs = {
        'POSITION': add_acc((p * 0.001).astype('float32'), 'VEC3', 5126, True),
        'NORMAL': add_acc(normals(p, f).astype('float32'), 'VEC3', 5126),
        'COLOR_0': add_acc(color.astype('float32'), 'VEC4', 5126),
        'JOINTS_0': add_acc(np.where(w == 0, 0, j).astype('uint16'), 'VEC4', 5123),
        'WEIGHTS_0': add_acc(w.astype('float32'), 'VEC4', 5126),
    }
    prim_targets = [{'POSITION': add_acc(d.astype('float32'), 'VEC3', 5126, True)} for d in delta]
    ibm_acc = add_acc(b.a[b.ibm].astype('float32'), 'MAT4', 5126)
    g['skins'][0]['inverseBindMatrices'] = ibm_acc
    g['meshes'][0]['primitives'] = [
        {
            'attributes': attrs,
            'indices': add_acc(f.reshape(-1, 1).astype('uint32'), 'SCALAR', 5125),
            'material': 0,
            'targets': prim_targets,
        }
    ]
    g['meshes'][0]['weights'] = [0.0] * len(morph_names)
    g['meshes'][0]['extras'] = {'targetNames': morph_names}
    b.a = new_a


def tailor(tee):
    """Tailor modular white crew-neck T-shirt or neutral black shorts directly over Anya's Phase 1 mesh."""
    b = source()
    adjust_skeleton(b)
    for k in ['textures', 'images', 'samplers']:
        b.g.pop(k, None)
    b.images = []

    p, quads, qgroups, gbv = load_phase1_obj()
    j, w, r = skin_weights_phase1(p, gbv)
    f = quads[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)

    x, y, z = p.T
    # Distance along 38° upper arm from shoulder center (so sleeves end cleanly at mid-bicep!)
    p_arm_loc = np.c_[np.abs(x), y, z] - SH_C
    t_arm = p_arm_loc @ U_UP

    if tee:
        valid = np.isin(r, ['torso', 'shoulder', 'arm', 'hip']) & (y > 856) & ((r != 'arm') | (t_arm < 138.0))
    else:
        valid = (y > 605) & (y < 922) & (np.abs(x) < 145) & np.isin(r, ['leg', 'hip', 'torso'])
    q = quads[valid[quads].all(1)]
    ids, inv = np.unique(q.ravel(), return_inverse=True)
    q = inv.reshape(-1, 4)

    P = p[ids].copy()
    W = w[ids]
    J = j[ids]
    R = r[ids]
    X, Y, Z = P.T
    N = normals(p, f)[ids]

    # Identify open boundary vertices cleanly BEFORE adding return thickness
    pre_edges = {}
    for face in q:
        for a_i, d_i in zip(face, np.roll(face, -1)):
            if (d_i, a_i) in pre_edges:
                del pre_edges[d_i, a_i]
            else:
                pre_edges[a_i, d_i] = 1
    pre_boundary = np.unique(list(pre_edges))
    is_bound = np.zeros(len(P), dtype=bool)
    is_bound[pre_boundary] = True

    if tee:
        sleeve = (R == 'arm') | ((R == 'shoulder') & (np.abs(X) > 125))
        # Drape lower T-shirt hem cleanly (14.5-16mm ease) over the 8.5mm shorts waistband so zero black pokes through
        hem_flare = np.exp(-((Y - 880) / 54) ** 2)
        ease = np.where(sleeve, 9.2, 11.2) + 5.2 * hem_flare
        ease += 1.0 * np.cos(7 * np.arctan2(Z, X) + Y * 0.025) * np.exp(-((Y - 935) / 56) ** 2)
        ax_x = np.exp(-((np.abs(X) - 134.0) / 22.0) ** 2)
        ax_y = np.exp(-((Y - 1152.0) / 38.0) ** 2)
        ax_z = np.exp(-(Z / 42.0) ** 2)
        ax_blend = ax_x * ax_y * ax_z
        ease = ease * (1.0 - ax_blend) + 5.4 * ax_blend
        inner = (np.abs(X) > 100) & (np.abs(X) < 165) & (Y > 1085) & (Y < 1195)
        P += N * ease[:, None]
        # Clean smooth bottom hem line (only flatten actual bottom boundary + immediate neighbor ring, zero sawtooth!)
        bot_hem = is_bound & (Y < 920)
        Y[bot_hem] = 868.0 + 3.0 * (X[bot_hem] / 132.0) ** 2
        near_hem = (~is_bound) & (Y < 892)
        Y[near_hem] = np.maximum(Y[near_hem], 874.0)
        X[Y < 910] *= 1.028
        Z[Y < 910] *= 1.036
        color = np.tile([0.89, 0.89, 0.93, 1.0], (len(P), 1))
        name = 'AnyaCrewTee'
        mat = {
            'name': 'mat_outfit_tshirt',
            'doubleSided': True,
            'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'roughnessFactor': 0.90, 'metallicFactor': 0.0},
        }
    else:
        N[:, 0] *= np.clip(np.abs(X) / 30.0, 0, 1)
        P += N * 8.2
        # Smooth top waistband boundary & leg cuff hems cleanly (zero notched waistband!)
        top_waist = is_bound & (Y > 830)
        Y[top_waist] = 886.0 - 3.0 * (Z[top_waist] / 85.0) ** 2
        near_waist = (~is_bound) & (Y > 878)
        Y[near_waist] = np.minimum(Y[near_waist], 883.0)
        bot_cuff = is_bound & (Y < 660)
        Y[bot_cuff] = 602.0
        X[Y < 690] *= 1.022
        Z[Y < 690] *= 1.048
        color = np.tile([0.015, 0.017, 0.026, 1.0], (len(P), 1))
        color[Y > 872, :3] *= 0.65
        name = 'AnyaShorts'
        mat = {
            'name': 'mat_outfit_shorts',
            'doubleSided': True,
            'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'roughnessFactor': 0.88, 'metallicFactor': 0.0},
        }

    # Smooth cloth across tight underarm, hem, waistband, and inseam without pulling inside skin
    src, dst = q.ravel(), np.roll(q, 1, axis=1).ravel()
    if tee:
        smooth_mask = inner | (Y < 910)
    else:
        smooth_mask = ((np.abs(X) < 42) & (Y > 695) & (Y < 795)) | (Y > 875)
    rate = smooth_mask[:, None] * 0.24
    for _ in range(4):
        avg = np.zeros_like(P)
        np.add.at(avg, src, P[dst])
        P += rate * (avg / np.bincount(src)[:, None] - P)
    clearance = np.sum((P - p[ids]) * N, axis=1)
    min_clear = np.where(inner, 5.5, np.where(Y < 915, 13.0, 6.5)) if tee else np.full(len(P), 5.0)
    need = clearance < min_clear
    P[need] += N[need] * (min_clear[need] - clearance[need])[:, None]

    # Turned return on open collars, cuffs, and hems for clean thickness (always stays cleanly outside skin)
    edges = {}
    for face in q:
        for a_i, d_i in zip(face, np.roll(face, -1)):
            if (d_i, a_i) in edges:
                del edges[d_i, a_i]
            else:
                edges[a_i, d_i] = 1
    boundary = np.unique(list(edges))
    dup = {i: len(P) + k for k, i in enumerate(boundary)}
    extra = P[boundary] - N[boundary] * 2.0
    if tee:
        collar = (P[boundary, 1] > 1185) & (np.abs(P[boundary, 0]) < 85)
        extra[collar, 1] += 2.0
        extra[collar, 0] *= 0.96
    new = np.array([[d_i, a_i, dup[a_i], dup[d_i]] for a_i, d_i in edges])
    q = np.vstack((q, new))
    P = np.vstack((P, extra))
    color = np.vstack((color, color[boundary] * [0.78, 0.78, 0.78, 1.0]))
    ids = np.r_[ids, ids[boundary]]

    morph_names = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth', 'neckThickness']
    all_targets = targets_phase1(p, r)
    garment_targets = [v[ids] for v in all_targets]
    if tee:
        py = P[:, 1]
        pz = P[:, 2]
        front = np.clip((pz - 10.0) / 70.0, 0, 1) * (1.0 - np.clip((py - 950.0) / 60.0, 0, 1))
        garment_targets[0][:, 1] += 0.018 * front
        garment_targets[1][:, 1] += 0.010 * front
        garment_targets[0][:, 2] += 0.010 * front
        garment_targets[1][:, 2] += 0.007 * front

    b.g['meshes'] = [{'name': name + 'Mesh', 'primitives': []}]
    b.g['nodes'][62]['name'] = name
    b.g['materials'] = [mat]
    set_surface(b, P, q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3), j[ids], w[ids], color, garment_targets, morph_names)
    save(b, out / ('crew_tee.glb' if tee else 'shorts.glb'))


if __name__ == '__main__':
    body()
    tailor(True)
    tailor(False)
    print('Built female_base_v2.glb, crew_tee.glb, shorts.glb, cage.obj, regions.json, collision_proxies.json')

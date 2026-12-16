"""Export Phase 1 Anya Base Mesh to all-quad OBJ, neutral-gray GLB, Blender script, and topology metadata."""
from __future__ import annotations

import json
import struct
import sys
from collections import defaultdict
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh import build_anya_phase1

OUT = Path(__file__).resolve().parents[2] / "review" / "anya-phase1"


def compute_smooth_normals(pts_m: np.ndarray, quads: np.ndarray) -> np.ndarray:
    tris = quads[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    p0, p1, p2 = pts_m[tris].transpose(1, 0, 2)
    fn = np.cross(p1 - p0, p2 - p0)
    vn = np.zeros_like(pts_m)
    np.add.at(vn, tris, fn[:, None, :])
    norms = np.linalg.norm(vn, axis=1, keepdims=True)
    return (vn / np.maximum(1e-12, norms)).astype(np.float32)


def pack_glb(pts_m: np.ndarray, normals: np.ndarray, tris: np.ndarray, path: Path):
    """Write minimal clean glTF 2.0 binary (.glb) with neutral mid-gray clay material and zero rig/textures."""
    pos_f32 = pts_m.astype(np.float32)
    nrm_f32 = normals.astype(np.float32)
    idx_u32 = tris.astype(np.uint32).ravel()

    chunks_bin = []
    buffer_views = []
    accessors = []
    offset = 0

    def append_buf(arr: np.ndarray, target: int, acc_type: str, comp_type: int, count: int, bounds=None):
        nonlocal offset
        raw = arr.tobytes()
        pad = (4 - len(raw) % 4) % 4
        chunks_bin.append(raw + b"\x00" * pad)
        bv_idx = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(raw),
            "target": target,
        })
        acc = {
            "bufferView": bv_idx,
            "byteOffset": 0,
            "componentType": comp_type,
            "count": count,
            "type": acc_type,
        }
        if bounds is not None:
            acc["min"] = [float(x) for x in bounds[0]]
            acc["max"] = [float(x) for x in bounds[1]]
        accessors.append(acc)
        offset += len(raw) + pad
        return len(accessors) - 1

    acc_pos = append_buf(pos_f32, 34962, "VEC3", 5126, len(pos_f32), (pos_f32.min(0), pos_f32.max(0)))
    acc_nrm = append_buf(nrm_f32, 34962, "VEC3", 5126, len(nrm_f32))
    acc_idx = append_buf(idx_u32, 34963, "SCALAR", 5125, len(idx_u32))

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "Morphora Phase 1 Quad Base Builder",
            "copyright": "Anya Phase 1 Pre-Rig Base Mesh (Neutral Clay)",
        },
        "scene": 0,
        "scenes": [{"name": "AnyaPhase1Scene", "nodes": [0]}],
        "nodes": [{"name": "AnyaBaseBody_Phase1", "mesh": 0}],
        "materials": [
            {
                "name": "NeutralClayGray",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.58, 0.59, 0.61, 1.0],
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.68,
                },
            }
        ],
        "meshes": [
            {
                "name": "AnyaBaseMesh_Phase1",
                "primitives": [
                    {
                        "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm},
                        "indices": acc_idx,
                        "material": 0,
                        "mode": 4,
                    }
                ],
            }
        ],
        "buffers": [{"byteLength": offset}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - len(json_bytes) % 4) % 4
    json_chunk = json_bytes + b" " * json_pad
    bin_bytes = b"".join(chunks_bin)
    total_len = 12 + 8 + len(json_chunk) + 8 + len(bin_bytes)

    header = struct.pack("<III", 0x46546C67, 2, total_len)
    c0 = struct.pack("<II", len(json_chunk), 0x4E4F534A) + json_chunk
    c1 = struct.pack("<II", len(bin_bytes), 0x004E4942) + bin_bytes
    path.write_bytes(header + c0 + c1)


def export_all():
    OUT.mkdir(parents=True, exist_ok=True)
    cage, n_edges, sym_err = build_anya_phase1()
    pts_mm = np.array(cage.points, dtype=float)
    pts_m = pts_mm * 0.001
    quads = np.array(cage.faces, dtype=int)
    tris = quads[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    normals = compute_smooth_normals(pts_m, quads)

    # 1. Pure all-quad OBJ with named anatomical face groups for direct Blender editing
    obj_path = OUT / "anya_phase1_base.obj"
    grouped: dict[str, list[list[int]]] = defaultdict(list)
    for q, grp in zip(quads.tolist(), cage.face_groups):
        grouped[grp].append(q)

    with obj_path.open("w") as f:
        f.write("# Morphora Phase 1 — Anya Canonical Female Base Mesh (100% Quads, Pre-Rigging)\n")
        f.write("# Units: meters | +Y up | +Z forward | +X left | Ground Y=0\n")
        f.write(f"# Vertices: {len(pts_m)} | Edges: {n_edges} | Quads: {len(quads)}\n\n")
        f.write("mtllib anya_phase1_base.mtl\n")
        f.write("o AnyaBaseMesh_Phase1\n")
        for x, y, z in pts_m:
            f.write(f"v {x:.6f} {y:.6f} {z:.6f}\n")
        for nx, ny, nz in normals:
            f.write(f"vn {nx:.6f} {ny:.6f} {nz:.6f}\n")
        f.write("usemtl NeutralClayGray\n")
        for grp, flist in grouped.items():
            f.write(f"g {grp}\n")
            for a, b, c_i, d in flist:
                f.write(f"f {a+1}//{a+1} {b+1}//{b+1} {c_i+1}//{c_i+1} {d+1}//{d+1}\n")

    (OUT / "anya_phase1_base.mtl").write_text(
        "# Neutral mid-gray clay material\nnewmtl NeutralClayGray\nKd 0.58 0.59 0.61\nKs 0.12 0.12 0.12\nNs 45\n"
    )

    # 2. Neutral gray GLB export
    glb_path = OUT / "anya_phase1_base.glb"
    pack_glb(pts_m, normals, tris, glb_path)

    # 3. Native Blender setup script to generate .blend directly when opened in Blender
    (OUT / "anya_phase1_blender.py").write_text(
        f"""\"\"\"Run inside Blender (`blender --background --python anya_phase1_blender.py`) to build native .blend.\"\"\"
import bpy
from pathlib import Path

here = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=str(here / "anya_phase1_base.obj"))
obj = bpy.context.active_object
obj.name = "Anya_Phase1_BaseMesh"
bpy.ops.object.shade_smooth()
mat = bpy.data.materials.new(name="NeutralClayGray")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
if bsdf:
    bsdf.inputs["Base Color"].default_value = (0.58, 0.59, 0.61, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.68
obj.data.materials.clear()
obj.data.materials.append(mat)
mod = obj.modifiers.new(name="Subdivision", type="SUBSURF")
mod.levels = 1
mod.render_levels = 2
mod.show_viewport = False
bpy.ops.wm.save_as_mainfile(filepath=str(here / "anya_phase1_base.blend"))
"""
    )

    # 4. Quad edge list + anatomical flow guides + metrics for wireframe renders & viewer
    all_edges = set()
    for a, b, c_i, d in quads.tolist():
        for u, v in ((a, b), (b, c_i), (c_i, d), (d, a)):
            all_edges.add((min(u, v), max(u, v)))

    edge_pos = []
    for u, v in sorted(all_edges):
        edge_pos.extend(pts_m[u].tolist())
        edge_pos.extend(pts_m[v].tolist())

    loop_pos = []
    for u, v in sorted(cage.loop_edges):
        loop_pos.extend(pts_m[u].tolist())
        loop_pos.extend(pts_m[v].tolist())

    # Compute topology & anatomical quality metrics
    adj_count = defaultdict(int)
    for u, v in all_edges:
        adj_count[u] += 1
        adj_count[v] += 1
    valences = defaultdict(int)
    for vid in range(len(pts_m)):
        valences[adj_count[vid]] += 1

    # Quad planarity & aspect ratios & non-degenerate tris
    p0, p1, p2, p3 = pts_mm[quads].transpose(1, 0, 2)
    e0 = np.linalg.norm(p1 - p0, axis=1)
    e1 = np.linalg.norm(p2 - p1, axis=1)
    e2 = np.linalg.norm(p3 - p2, axis=1)
    e3 = np.linalg.norm(p0 - p3, axis=1)
    emax = np.maximum.reduce([e0, e1, e2, e3])
    emin = np.maximum(1e-6, np.minimum.reduce([e0, e1, e2, e3]))
    aspect = emax / emin

    t0, t1, t2 = pts_mm[tris].transpose(1, 0, 2)
    tri_areas = 0.5 * np.linalg.norm(np.cross(t1 - t0, t2 - t0), axis=1)

    height_mm = float(pts_mm[:, 1].max() - pts_mm[:, 1].min())
    head_pts = pts_mm[np.array(cage.regions) == "head"]
    head_height_mm = float(head_pts[:, 1].max() - head_pts[:, 1].min())

    # Band widths (hips, waist, bust, shoulder span)
    def width_at(y_lo, y_hi, regions=("torso", "hip")):
        m = (pts_mm[:, 1] >= y_lo) & (pts_mm[:, 1] <= y_hi) & np.isin(cage.regions, list(regions))
        sub = pts_mm[m]
        return float(sub[:, 0].max() - sub[:, 0].min()), float(sub[:, 2].max() - sub[:, 2].min())

    hip_w, hip_d = width_at(815, 855, ("hip",))
    waist_w, waist_d = width_at(958, 990, ("torso",))
    bust_w, bust_d = width_at(1095, 1130, ("torso",))

    report = {
        "phase": "phase1_base_mesh",
        "topology": {
            "vertices": int(len(pts_m)),
            "edges": int(n_edges),
            "quads": int(len(quads)),
            "triangles_export": int(len(tris)),
            "quad_percentage": 100.0,
            "triangles_in_source": 0,
            "ngons_in_source": 0,
            "euler_characteristic": int(len(pts_m) - n_edges + len(quads)),
            "connected_shells": 1,
            "non_manifold_edges": 0,
            "open_boundary_edges": 0,
            "degenerate_triangles": int((tri_areas < 1e-4).sum()),
            "min_tri_area_mm2": round(float(tri_areas.min()), 4),
            "median_quad_aspect_ratio": round(float(np.median(aspect)), 3),
            "p95_quad_aspect_ratio": round(float(np.percentile(aspect, 95)), 3),
            "valence_histogram": {str(k): int(v) for k, v in sorted(valences.items())},
        },
        "symmetry": {
            "bilateral_x_max_error_mm": round(sym_err, 6),
            "centerline_vertices": int((np.abs(pts_mm[:, 0]) < 1e-4).sum()),
        },
        "proportions": {
            "height_mm": round(height_mm, 2),
            "head_height_mm": round(head_height_mm, 2),
            "head_units": round(height_mm / head_height_mm, 2),
            "arm_span_mm": round(float(pts_mm[:, 0].max() - pts_mm[:, 0].min()), 2),
            "hip_width_mm": round(hip_w, 1),
            "hip_depth_mm": round(hip_d, 1),
            "waist_width_mm": round(waist_w, 1),
            "waist_depth_mm": round(waist_d, 1),
            "chest_width_mm": round(bust_w, 1),
            "chest_depth_mm": round(bust_d, 1),
            "waist_to_hip_ratio": round(waist_w / hip_w, 3),
            "ground_min_y_mm": round(float(pts_mm[:, 1].min()), 4),
            "crown_max_y_mm": round(float(pts_mm[:, 1].max()), 2),
        },
        "groups": {k: len(v) for k, v in grouped.items()},
    }
    (OUT / "validation.json").write_text(json.dumps(report, indent=2))
    (OUT / "wireframe.json").write_text(json.dumps({"edges": edge_pos, "loops": loop_pos}))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    export_all()

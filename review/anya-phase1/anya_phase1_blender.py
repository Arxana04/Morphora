"""Run inside Blender (`blender --background --python anya_phase1_blender.py`) to build native .blend."""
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

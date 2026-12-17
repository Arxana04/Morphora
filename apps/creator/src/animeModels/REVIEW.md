# Experimental character review

These results apply to the existing Anime models gallery on localhost. Each row uses the same source revision. The visual review covers the neutral dressed character at six angles. It excludes deformation, animated clearance, and artist approval.

| Capability | Naruto | Sasuke | Kakashi | Sakura | Itachi | Hinata | Tsunade | Annie |
|---|---|---|---|---|---|---|---|---|
| Visible in Anime models | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Source geometry extracted | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Native anatomical mesh | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Clay preview | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Skeleton | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Skin weights | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Mesh sculpting | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable hair | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable upper clothing | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable lower clothing | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable footwear | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable accessories | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Automatic garment refitting | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Save and load | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| GLB export | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| StyleGuard validation | FAILED | FAILED | FAILED | FAILED | FAILED | FAILED | FAILED | FAILED |
| Visual verification | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Animated deformation | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

## What the checks establish

- Geometry comes from the procedural source. The inferred body is segmented and does not meet the continuous native anatomy requirement.
- The clay and wire controls affect the current meshes. Sculpting is limited to local push and pull. Layer controls hide or exchange batches. No garment has been certified as an independent wearable.
- Browser snapshots retain edit commands. Export covers visible geometry and rigid rest-pose bindings. Edited GLBs were reimported and compared vertex by vertex. No humanoid animation compatibility is claimed.
- The body profile rejected all eight equipped candidates. No sidecar asserts a humanoid_v1 skeleton. No separate wearable was submitted.

## Neutral equipped GLBs

| Character | Triangles | Connected components | Degenerate triangles | Khronos errors |
|---|---:|---:|---:|---:|
| Annie.glb | 61234 | 232 | 184 | 0 |
| Hinata.glb | 93903 | 310 | 184 | 0 |
| Itachi.glb | 69826 | 214 | 36 | 0 |
| Kakashi.glb | 77206 | 5034 | 252 | 0 |
| Naruto.glb | 75342 | 1462 | 36 | 0 |
| Sakura.glb | 58996 | 1373 | 36 | 0 |
| Sasuke.glb | 83253 | 207 | 36 | 0 |
| Tsunade.glb | 64081 | 229 | 224 | 0 |

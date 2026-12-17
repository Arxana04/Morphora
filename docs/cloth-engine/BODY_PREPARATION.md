# Canonical body preparation

The original OBJ is a separate authoring artifact. Its polygon edges are counted directly, retaining quads. The V2 GLBs supply indexed triangles. Their skinned body primitive is selected at assembly by the Morphora skin material, before debug material replacements. External adapters supply an explicit list. Render visibility remains informational.

Use metres, +X toward character left, +Y up and +Z forward. The adapter checks rig ancestry, lateral ordering, forward toes and vertical head position for the mapped rig. It rejects singular, reflected and nonuniform transforms and unsupported detached skinning. Check each original world bind times its inverse against identity with a 0.0001 element tolerance. Check all four influence slots and weight sums within 0.0001. The original mesh-local position includes any applied bind sculpt. Add relative morph offsets once. For absolute targets subtract the base position before weighting. Each attached skin contribution is

```text
weight × adjustedBoneInScaledRoot × inverseBind × meshBind × morphedPosition
```

The scaled root excludes world translation, yaw, camera and parent placement. Subtract the lowest evaluated skin Y from skin and joints. Live mode reads current locals and corrective weights. Rest mode uses captured locals and supported body targets only. Use the authored arm orientations as separate inspection poses. Alex's arms rest close to his sides and Anya's angle outward. The base capture preserves the rig. Explicit Mesh Sculpt joint adjustments use instance-local inverse binds. The measured hair-free height can differ from the nominal display height.

Indexed and positional edge counts are separate. The latter rounds coordinates to cells one millionth of the bounding diagonal wide. Nearby points on opposite cell boundaries can stay distinct. No render vertices are welded. Contact scans exclude shared indices and positions within one cell width. They can miss folds incident on a shared vertex. A contact alone cannot distinguish overlap from an intentional attachment. The issue location and area refer to the affected triangle, not the contact patch. Indexed-only boundaries are seam candidates. UV and material intent requires source inspection.

Both current quad OBJs have zero indexed boundary edges. The earlier estimate of 34 for Anya does not reproduce on this OBJ. The exported skin still has head and neck defects. Review the neck strip, face joins and nearby components in the inspector. No hole filling or component merging was applied. A full semantic classification of internal faces and a comprehensive weight discontinuity audit remain open.

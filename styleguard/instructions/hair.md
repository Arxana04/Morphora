# Hair

Inherit the [Morphora guide](../instructions.md).

## Construction

Build broad tapered locks with distinct roots, secondary clumps and deliberate negative space. Bind roots to the scalp and isolate flexible tips.

## Common failure

Flat intersecting cards can look full from one angle. Check the crown, hairline, ears and nape in silhouette and neutral geometry.

## Verification

Rotate the head, sprint and stop. Inspect eye, face and shoulder contact and compare the settled silhouette to rest. Test spring resets separately.

## Secondary motion

Bind to Head directly or skin the gathered roots to Head. Separate locks into indexed connected components with matching normals. Custom meshes declare a scalar `_HAIRFLEX` stream from zero at fixed roots, caps and accessories to one at loose tips. Mark the mesh extras with `hairAnimation.profile` using rigidShort, short, medium, long, ponytail, twins, braid, bun or decorative. Only the existing Morphora hair materials use the built-in component masks. The runtime clamps numeric overrides to 50–150% of the profile. The chain solver uses virtual joints and preserves the authored skeleton.

Add optional `hairColliders` to garment node extras as an array of objects with a bone name, local offset in metres and radius, for example `{"bone":"Chest","offset":[0,0.08,-0.05],"radius":0.07}`. Default spheres approximate the head, ears, neck, shoulders and torso. Anya's hood retains its authored clearance morph. Other collars, armor, scarves and backpacks need their own clearance review. Only opposing twin bundles have explicit self-contact constraints.

The Creator uses a randomized preview provider. Runtime characters start in still air. Set `instance.hair.wind` to a shared WindProvider and call `instance.hair.update(deltaSeconds, cameraDistance)` after skeletal and facial updates. A normalized world vector scales each profile's wind acceleration from zero to its maximum. Positive Z is forward, positive X is character left. For repeatable preview motion use `new PreviewWind(seed)` and advance that external provider once per frame. Call `reset()` on respawn or teleport.

GLB export preserves the rest mesh, skin, attachment, clearance targets and motion metadata. Virtual joints, collision evaluation, preview settings and JavaScript wind do not execute in a GLB viewer. Bind `new HairAnimation(gltf.scene)` from the Morphora character runtime after loading. Record performance and contact evidence separately before approval.

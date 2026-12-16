# Garment review standard

Use the [asset guide](../instructions.md) and garment-specific instructions. The [crew shirt](../instructions/clothing/shirt.md) is the base cut. Document the intended fit, materials, layer order, support regions and deliberate openings. Keep these notes in the submission alongside the strict JSON sidecar.

## Standalone revision

Author a separate garment at the canonical rest scale. Keep UV seams, inner returns, material slots, normals, socket or joint binding and target names intact. Inspect interior surfaces, openings and profile silhouettes in a clean reimport. Wearable variants must retain traceable source identity. Save each correction separately.

## Fitted revision

Compare neck, shoulder, chest, waist, hip and limb sections against the intended reference. Verify that the same named morph changes each garment region in the intended direction. Check compression, slim, regular, relaxed and oversized cuts against their declared ease. Investigate local negative gaps against actual coverage. Never close a gap by scaling the character.

Inspect in order from skin through inner clothing, primary garment, outer garment and accessories. Check contact onset, affected area and separation at rest and under motion. Record intentional contact. A fully enclosed layer can have zero crossing triangles. Use manual section inspection until continuous fitting geometry supports reliable depth estimates. Verify exposed areas with every mask disabled first. Remove each layer and verify skin restoration.

The engine currently reports opening geometry and sampled contact against labeled skin, self and available shorts. General stacks, arbitrary masking, garment thickness and physically motivated folds remain manual review areas. See [coverage limits](ANATOMY.md).

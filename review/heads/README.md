# V2 head candidate review

Open Head & Face in Creator with Alex V2 or Anya V2. Use Focus face, then compare Square, Round, Diamond and Heart with hair hidden. Select Original and reset the sliders to restore the authored surface. The additional inspection views appear after a head is equipped.

[Alex six-view comparisons](alex.webp) and [Anya six-view comparisons](anya.webp) show the isolated rest geometry under the same camera and lighting. The opening behind the chin is the neck interface. Columns show front, left three-quarter, left profile, back, right profile and right three-quarter.

Each pack contains absolute bind-space positions, local indices and a correspondence table into an exact source revision. The assembler uses one welded draw with the original UV, normal, skin and corrective streams. Keeping triangle slots stable preserves garment masks. Existing saves without a head retain their source geometry. New cuts currently require the matching topology. A different vertex layout needs another binding.

## Reproduction

Run from the repository root with NumPy, SciPy and Pillow installed.

```sh
python3 scripts/alex/heads.py
python3 styleguard/packages/anatomy-validator/heads.py > review/heads/preflight.json
pnpm build:packages
pnpm exec vitest run tests/unit/heads.test.ts
```

The [preflight](preflight.json) covers rest geometry, source digest, triangle ownership and orientation, skin weights, UV finiteness, normals and shared neck positions. It does not confer StyleGuard approval.

## Outstanding review

- Verify sculpt extremes, posed seams, hair and accessory clearance across the wardrobe and presets. Original authored normals are retained.
- The eyes remain portrait artwork with atlas blinking and gaze. Independent eye assets, articulated eyeballs, oral cavity and phoneme coverage remain incomplete. Landmark positions and regional expression weights are estimates.
- Review full-color motion, rapid replacement and export across the combination matrix. The unit suite reimports square cuts for both bodies. Rotation, clothing interaction and replacement videos remain outstanding.

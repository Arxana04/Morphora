# Canonical Character Configuration Schema (`schemaVersion: 1`)

## 1. Purpose

`CharacterConfig` is the single immutable, JSON-serializable source of truth used by both `apps/creator` (editor) and `@character-studio/character-runtime` (reconstruction & external game spawning).

## 2. Schema Structure

```json
{
  "schemaVersion": 1,
  "assetLibraryVersion": "1.0.0",
  "characterId": "MC_001",
  "name": "Protagonist",
  "gender": "male",
  "body": {
    "assetId": "body_male_master_dev",
    "assetVersion": "1.0.0",
    "preset": "male_lean",
    "height": 1.75,
    "morphs": {
      "bodyMass": 0.35,
      "muscularity": 0.35,
      "shoulderWidth": 0.5,
      "chestWidth": 0.5,
      "waistWidth": 0.45,
      "hipWidth": 0.45
    },
    "proportions": {
      "torsoProportion": 1.0,
      "armProportion": 1.0,
      "legProportion": 1.0,
      "neckProportion": 1.0,
      "headSize": 1.0,
      "handSize": 1.0,
      "footSize": 1.0
    }
  },
  "rig": {
    "version": "humanoid_v1"
  },
  "appearance": {
    "skinTone": "#D8BCAB"
  },
  "slots": {
    "face": null,
    "hair": null,
    "eyes": null,
    "upperClothing": null,
    "lowerClothing": null,
    "footwear": null,
    "accessories": [],
    "weapon": null
  },
  "physics": {
    "profile": null
  },
  "animation": {
    "profile": null
  }
}
```

## 3. Validation & Deterministic Reconstruction

- Validated at runtime with Zod (`CharacterConfigSchema`). Out-of-range values are refused with a validation error rather than clamped.
- `height` must be a finite number in `[1.30, 2.20]` meters.
- `morphs` values must be finite numbers in `[0.0, 1.0]`.
- `proportions` multipliers must be finite numbers in `[0.75, 1.30]`, except `headSize`, which must be in `[0.75, 2.0]` (defaults to `1` when omitted).
- `skinTone` must match `#RRGGBB`.
- `appearance.look` is optional: `anime` (the default when missing) or `realistic`. It selects viewport shading and GLB export materials only; geometry and assets stay the same.
- `appearance.hairDesign` is optional generated hair, validated by `hairDesignSchema`. While it is set, it replaces `slots.hair` on screen and in exports; the slot keeps its value.
- `appearance.faceDesign` is an optional face shape for the V2 bodies, validated by `faceDesignSchema`. Sliders run from -1 to 1, where 0 is the authored face. `chinWidth`, `eyeOpen`, `earSize`, `neckWidth`, `eyeHeight`, `irisSize`, `lashWeight`, `browAngle`, `browThickness`, `mouthCurve`, `irisColor`, `browColor` and `marks` (at most 8 of `{ kind, side, color }`) are optional. It applies on top of `slots.head`.
- `appearance.outfitDesign` is optional generated clothing, validated by `outfitDesignSchema`: `top`, `bottom` and `shoes`, each optional, with numbers from 0 to 1. A designed piece replaces `slots.upperClothing`, `slots.lowerClothing` or `slots.footwear` on screen and in exports; the slot keeps its value.
- Missing or incompatible `assetId` / `assetVersion` triggers an explicit reconstruction error rather than silent substitution.
- Schema migrations use `migrateCharacterConfig(raw)` keyed by `schemaVersion`.

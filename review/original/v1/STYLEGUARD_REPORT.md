# Gaby V1 (`gaby_v1`) — StyleGuard & Production Report

- **Character ID:** `gaby_v1`
- **Version:** `1.0.0`
- **Collection:** Original Characters
- **Visual Standard:** Morphora Anime V2
- **Canonical Body Foundation:** `body_female_anya_v2` (`assets/bodies/female/female_base_v2.glb`, sha256: `da2d5ab4daade64050cfbf88f75c537f417a267c7304b818e850d1e637ccb1e9`, 62 `humanoid_v1` joints)
- **Approved Hair Reused:** `hair_gaby_half_tied_v1` (`assets/hair/hair_gaby_half_tied_v1.glb`, 5,732 tris, simplified density)

## Triangle Budgets vs Actuals

| Component | Asset ID | Triangles | StyleGuard Limit | Status |
|---|---|---:|---:|---|
| Body (canonical, untouched) | `body_female_anya_v2` | 13,784 | — | Reused verbatim |
| Hair (approved half-tied) | `hair_gaby_half_tied_v1` | 5,732 | 12,000 | PASS |
| Cropped Tank Top | `upper_gaby_crop_tank_v1` | 3,080 | 6,000 | PASS |
| Oversized Asymmetric Jacket | `upper_gaby_oversized_jacket_v1` | 5,084 | 6,000 | PASS |
| Wide Baggy Trousers | `lower_gaby_wide_trousers_v1` | 4,864 | 6,000 | PASS |
| Chunky Thick-Soled Boots | `footwear_gaby_chunky_boots_v1` | 2,944 | 4,000 | PASS |
| Mechanic Goggles | `accessory_gaby_goggles_v1` | 960 | 3,000 | PASS |
| Leather Choker | `accessory_gaby_choker_v1` | 236 | 3,000 | PASS |
| Wristband Cuffs (not gloves) | `accessory_gaby_wristband_v1` | 312 | 3,000 | PASS |
| Utility Waist Belt | `accessory_gaby_utility_belt_v1` | 404 | 3,000 | PASS |
| Thigh Tool Pouch (Right) | `accessory_gaby_thigh_tool_pouch_v1` | 484 | 3,000 | PASS |
| Open-Ended Wrench | `tool_gaby_wrench_v1` | 84 | 3,000 | PASS |
| **TOTAL (full character)** | `gaby_v1` | **37,968** | — | **1,616.0 KB GLB** |

## Mandatory Reference Corrections Verified

1. Jacket slips off **left shoulder only** (`+X`); **right shoulder remains covered** (`-X`).
2. Jacket remains **open in front** with visible burnt-orange interior lining (`#D86D38`), cuffs, collar trim, and removable back gear emblem.
3. Hair uses approved **half-tied** `hair_gaby_half_tied_v1` with loose lower hair beneath the rear tie.
4. Wristband is a **wrist cuff band**, leaving palms and fingers bare (not a glove).
5. Open-ended silver **wrench** sits inside the **right thigh tool pouch** with its head clearly visible above the opening.

## Visual Review Sheets

- **Sheet A (Six-angle full-body):** `review/original/v1/evidence/sheet_a_six_angle.png`
- **Sheet B (Facial identity, hair & goggles):** `review/original/v1/evidence/sheet_b_face_hair.png`
- **Sheet C (Standalone wardrobe assets):** `review/original/v1/evidence/sheet_c_wardrobe_assets.png`
- **Sheet D (Technical inspection & posed deformation):** `review/original/v1/evidence/sheet_d_technical.png`

## Runtime Comparison vs Anya V2 Baseline

| Metric | Anya V2 Base Body | Gaby V1 Complete |
|---|---:|---:|
| Body Triangles | 13,784 | 13,784 (identical) |
| Total Triangles (incl. hair & full outfit) | 18,464 (body + base hair) | 37,968 (body + hair + 10 modular assets) |
| Skeleton Joints | 62 (`humanoid_v1`) | 62 (`humanoid_v1`) |
| Consolidated GLB Size | 2,041.2 KB | 1,616.0 KB |

## Deferred / Unverified Items

- Live Studio interactive UI round-trip (undo/redo/save/reload/GLB reimport inside the running creator browser app) is marked **unverified** in this headless session.
- Dedicated Morphora face-cut swap auto-refit testing against alternate head presets is marked **unverified** until Studio interactive testing runs.
- Existing unrelated uncommitted work on branch `feat/zoro-pre-timeskip-v2` was preserved untouched; no branch push or PR was performed.

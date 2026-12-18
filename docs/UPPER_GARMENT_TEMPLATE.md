# MORPHORA — Universal Upper Garment & Shirt Specification Template

> **Purpose:** Canonical specification and engineering checklist for authoring, fitting, validating, and reviewing any Morphora upper garment (`crew_tee`, `dress_shirt`, `sweater_vest`, `overshirt`, `jacket`, `gakuran`, `hoodie`, `blouse`, etc.) against a canonical `humanoid_v1` body revision (`male_base_v2` / `female_base_v2`).
>
> **Core Principle:** Upper garments must look and deform like real tailored fabric worn over an anatomical character—never like inflated body shells, padded armor, hourglass-pinched tubes, or bell-shaped skirts.

---

## 1. Garment Header & Metadata

Fill out for each upper garment revision:

| Field | Value |
|---|---|
| **Garment ID** | `<asset_id>` (e.g., `alex_crew_tee`, `alex_academy_shirt`) |
| **Revision** | `<revision_tag>` (e.g., `upper-r1`) |
| **Target Body** | `<body_id>` (`male_base_v2` / `female_base_v2`, SHA-256 anchored) |
| **Skeleton Convention** | `humanoid_v1` (62 bones, bind pose preserved) |
| **Garment Cut** | `<cut>` (`compression` \| `slim` \| `regular` \| `relaxed` \| `oversized`) |
| **Primary Material** | `<material>` (`cotton jersey` \| `cotton poplin` \| `knitted wool-cotton` \| `flannel` \| `uniform suiting` \| `fleece`) |
| **Layer Role** | `<layer>` (`Layer 1 Base` \| `Layer 2 Tie/Accessory` \| `Layer 3 Midlayer Knit` \| `Layer 4 Outerwear`) |
| **Intended Length Landmark** | `<landmark>` (`natural-waist` \| `waistband-overlap` \| `upper-hip` \| `mid-hip` \| `lower-hip`) |
| **Removable Layer Assets** | List independent layer GLBs if layered (e.g., `cotton_shirt.glb`, `tie.glb`, `sweater_vest.glb`) |
| **Approval Status** | `review_required` \| `approved` |

---

## 2. Layer Stack & Inter-Layer Clearance Rules

Upper outfits composed of multiple pieces must keep physically distinct geometric layers with calculated radial/normal clearances—never fuse sleeves into vest armholes or inflate outer layers with arm bulk.

| Layer | Role | Clearance Reference | Typical Layer Gap (mm) | Notes |
|---|---|---|---|---|
| **Layer 0** | Character Body (`AlexBodyMesh` / `AnyaBodyMesh`) | Base skin & lower clothing (`trousers` / `shorts`) | `0.0` (ref) | Never alter body proportions to fix clothing |
| **Layer 1** | Base Shirt (Crew Tee / Collared Cotton Shirt) | Body skin + lower waistband (`band` if untucked) | `4.0–7.0` torso, `7.5–10.0` sleeves | Structured collar / neckband, acromion shoulder seams |
| **Layer 2** | Neckwear / Tie | Layer 1 collar throat & front placket | `1.5–2.5` over placket | Knot tucked under collar flaps; blade inside Layer 3 V-neck |
| **Layer 3** | Midlayer Knit (Sweater Vest / Cardigan) | Layer 1 torso + Layer 2 tie + trouser band | `2.8–4.0` over Layer 1 torso (`+6–9` total over skin) | Sleeveless armholes stay medial to acromion (`<= 160 mm`) |
| **Layer 4** | Outerwear (Flannel / Gakuran / Hoodie) | Layer 0/1 torso + sleeves + lower waistband | `8.0–14.0` torso, `10.0–15.0` sleeves | Open-front panels hang parallel; drop shoulders follow clavicle slope |

**Hard Layering Constraints:**
1. Do not apply cumulative global XYZ scaling across stacked layers.
2. Inner shirt sleeve geometry must never inflate outer sleeveless vests.
3. Layer hems that overlap trousers/shorts must clear lower clothing waistbands and front fly/drawstrings across `rest`, `Walk`, `Run`, `Jump`, `crouch`, and `hipWidth` morphs.
4. Combined multi-layer slots (`upperClothing`) keep zero shared seam vertices between distinct layers and also export independently usable skinned GLB files per layer when requested.

---

## 3. Regional Anatomical Fitting Targets (No Global Inflation)

Replace any uniform normal push, fixed `rx/rz` waist pinch, hardcoded waist boundary, or sinusoidal fold with independent **landmark-driven regional fitting**:

### 3.1 Neck & Collar
- Hug actual `neckBase` contour with clean clearance (`4.0–6.0 mm`), gently dipped at throat center.
- Spread collar points drape flat over chest/placket with `>= 1.5 mm` clearance over tie knot and zero intersection into neck skin during head turn/nod.

### 3.2 Shoulders & Acromion Seam
- **Natural shoulder slope:** Slope continuously from base of neck (`neckBase`) out to anatomical `acromion` (`~171 mm` on `male_base_v2`) matching the clavicle/trapezius contour.
- **No padded domes:** Reject boxy horizontal ledges, shoulder-pad humps, or lateral overhang past `acromion + fabric_shoulder_ease`.
- **Sleeveless armholes (vests):** Outer shoulder strap terminates at or medial to `acromion` (`|x| <= ~158–162 mm`), with flat contoured ribbing (`<= 2.5–3.0 mm` thickness, `10–13 mm` border width) following the pectoral-axilla-scapula curve without protruding over the upper arm.

### 3.3 Sleeves & Underarm Junction
- **Bone-axis alignment:** Cross-sections align perpendicularly along `upperArmAxis` (`Shoulder -> Elbow -> Wrist`), NOT inflated horizontally in global `Z` or `X`.
- **Radial circumference:** Target `r_arm_skin(s, phi) + sleeve_ease`:
  - Short cotton shirt / Crew tee: `7.5–10.0 mm` radial ease (`no balloon capsules`).
  - Flannel / Gakuran: `9.5–12.5 mm` radial ease.
  - Pullover hoodie / Fleece: `11.5–14.5 mm` radial ease.
- **Sleeve hems:** Thin crisp returned cuffs (`~1.2–2.8 mm` lip return) with subtle natural downward gravity drape; never bell-flared outward.
- **Underarms:** Seamless axilla curvature that compresses smoothly under arm elevation (`+1.27` to `+2.25 rad`) without tearing or slicing through bicep skin.

### 3.4 Torso, Ribcage & Waist (Straight-Relaxed Silhouette)
- Preserve natural chest/upper-back depth and a **straight-to-gently-tapered torso envelope** between chest and hips.
- **Reject hourglass pinching:** Mid-torso/waist cross-sections must NOT be pinched inward narrower than `chest_width - 4 mm` (`crew_tee` / `vest` / `shirt`) or wrap tightly into abdominal hollows.
- Open-front coats (`charcoal`, `gakuran`) maintain clean vertical front placket alignment without bowing sharply into the waist.

### 3.5 Lower Hem & Hip Overlap
- Determine hem height strictly from anatomical landmarks (`naturalWaist`, `trouserWaistband`, `upperHip`, `midHip`, `lowerHip`)—never terminate every top at the waist:
  - `crew_tee`: untucked `upperHip` (`~895 mm`, ~43 mm over trouser waistband) with relaxed straight drop (no stiff trapezoid skirt flare).
  - `academy_shirt`: Layer 1 tucked/waited cleanly above hip (`~916 mm`); Layer 3 Sweater Vest extends over waistband (`~890 mm`) with `~30 mm` horizontally level ribbed cuff and subtle `~1.5 mm` resting knit ease above the cuff.
  - `charcoal` / `gakuran`: `lowerHip` (`~773–795 mm`), hanging freely with hip-break clearance over thighs.
  - `hoodie`: `midHip` (`~815 mm`), softly gathered above ribbed bottom band (`zero rigid flare`).

---

## 4. Fabric & Wrinkle Standards

| Material | Drape Behavior | Folds & Creases | Prohibitions |
|---|---|---|---|
| **Cotton Jersey / Poplin** | Crisp, lightweight; follows shoulder seam cleanly; thin hems (`<= 1.5 mm`) | Subtle underarm & resting hem tension only | Zero periodic `sin/cos` zebra ripples; zero balloon sleeves |
| **Knitted Sweater Vest** | Soft gravity drape over straight torso; moderate elasticity at cuffs | Broad restrained ease above waistband cuff; flat contoured armhole/V-neck trim | Zero rigid plastic shell walls; zero thick puffy armhole wings |
| **Flannel / Suiting** | Slightly structured shoulders & straight hanging front panels | Natural elbow bend & front hip-break clearance | Zero boxy shoulder-pad blocks |
| **Fleece Hoodie** | Soft cozy ease; gentle gather into bottom rib cuff & wrist cuffs | Restrained forearm bend creases | Zero hourglass waist tightening |

---

## 5. Topology, UV & Rigging Requirements

1. **Quad-Derived Clean Edge Loops:**
   - Author clean concentric quad loops around collarbone/neckline, armholes, sleeve cuffs, V-neck openings, and waistbands prior to runtime triangulation.
   - Verify consistent outward triangle winding across all shells and cuff returns (no inverted backfaces).
2. **UV / Shader Seam Hygiene:**
   - Under `mat_outfit_tshirt` / StyleGuard anime shader (`anime.ts`), verify `TEXCOORD_0.x` does not accidentally fall on stitched-seam ink threshold bands (`~0.008–0.012`) across torso/ribbing panels.
3. **Regional Skinning (`humanoid_v1`):**
   - **Zero `Root (0)` weights** on any garment vertex (`Tie`, collar, pockets, hems included).
   - **Torso / Vest / Jacket Core:** Bound strictly to `Hips (1)`, `Spine (2)`, `Chest (3)`, `Neck (4)`, with gentle `Shoulder (16/39)` weight at upper shoulder strap only (`never pull chest or vest armhole with distal UpperArm (17/40)`).
   - **Short/Long Sleeves:** Smooth continuous body weight transition across the shoulder socket & axilla (`match AlexBodyMesh weights across armhole ring 0..3`) before blending to `UpperArm (17/40)` / `LowerArm (18/41)` distally.
   - **Waistband Overlap (`y < waist`):** Match lower garment (`trousers` / `shorts`) hip & front-thigh (`LeftUpperLeg 12`, `RightUpperLeg 35`) influence split so crouching and running prevent trouser/fly clipping.
4. **Morph & Corrective Targets:**
   - Transfer body morphs (`bodyMass`, `muscularity`, `shoulderWidth`, `chestWidth`, `waistWidth`, `hipWidth`) regionally (torso vertices from torso body + trousers margin; sleeves from arm skin) with `~8–10%` extra drape margin on `male_heavy` / `male_muscular` lower hems so heavy presets maintain clearance.
   - Include driver-compatible corrective shapes (`armholeLeft/Right`, `hipBreakLeft/Right`, `sleeveFoldLeft/Right`) tested with `upperFitDrivers`.

---

## 6. Inspection & Acceptance Criteria

### 6.1 Required Visual Renders
Generate and visually inspect (`read_file`) from identical camera rigs before approval:
1. **Six-angle worn & standalone renders:** Front, Front-Left 3/4, Front-Right 3/4, Left Profile, Back, Right Profile.
2. **Wardrobe UI icon (`*-icon.png`):** Garment ONLY visible (**body AND static hair mesh hidden cleanly** — no floating hair/head artifacts).
3. **Close-up detail quadrants (`*-details.png`):** Left shoulder/collar, raised arm (`1.27 rad`) underarm articulation, relaxed armhang, lower hem/waistband overlap.
4. **Technical inspection modes (`*-inspection.png`):** Unlit, Neutral, Normals, Cel only, Outline only, Composite, Wireframe, Skin-Weight Heatmap.
5. **Before vs. After comparison (`comparison.png`).**

### 6.2 Automated Validation Gates
- [ ] `gltf-validator` reports **`0` errors, `0` warnings** across combined and individual layer GLBs.
- [ ] Rest frame (`male_lean`) has **`0` collisions** with body skin, trousers, and shorts.
- [ ] All 5 presets (`male_slim`, `male_lean`, `male_athletic`, `male_muscular`, `male_heavy`) + locomotion clips (`Idle`, `Walk_Forward`, `Run_Forward`, `Sprint_Forward`, `Jump`) + extreme poses (`raise`, `bend`, `crouch`, `twist`, `combat`) verified with `upper-check.mjs`.
- [ ] `pnpm build && pnpm typecheck && pnpm test && pnpm test:e2e && (cd styleguard && npm test)` all pass.
- [ ] Live Creator check confirms clean silhouette, smooth switching, morph responsiveness, and clothing-only wardrobe thumbnails.

### 6.3 Non-Negotiable Rejection Rules
Reject immediately if ANY of the following remain:
- Padded shoulder humps or armhole ribbing overhanging onto the upper arm.
- Ballooned / overly deep sleeves (`Z` depth `>> arm + 12 mm`) or spherical inflation during arm raise.
- Artificial hourglass waist pinch or rigid outward bell-skirt hem flare.
- Hair or body geometry appearing inside standalone wardrobe UI thumbnails.
- Sinusoidal zigzag surface ripples or arbitrary global normal bloating.
- Missing inner garment layer or fused vertices across logically removable layers.
- Legacy pinned files (`styleguard/standards/legacy-inventory.json`) overwritten.

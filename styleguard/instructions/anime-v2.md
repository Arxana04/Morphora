# MORPHORA — Official Anime Rendering and Character Art Direction V2

## Primary Visual Objective

Morphora must produce fully three-dimensional, game-ready characters that visually resemble professionally illustrated anime characters.

The target is high-definition anime cel shading with defined outlines, structured facial anatomy, recognizable anatomical planes and physically believable clothing.

Use the supplied game character reference as the primary visual direction.

Do not reproduce the reference character's identity, hairstyle or outfit unless explicitly requested.

## 1. Rendering Style

- Non-photorealistic rendering.
- Anime cel shading.
- Defined silhouette outlines.
- Selective internal contour lines.
- Two-to-three-tone skin shading.
- Material-specific shading ramps.
- Controlled shadow boundaries.
- Stylized hair highlights.
- Clean color separation.
- Minimal photographic surface noise.

Avoid excessively soft VRoid-like rendering, plastic surfaces and photorealistic CGI.

## 2. Outline System

Implement a consistent character outline pipeline.

Support:

- Silhouette outlines.
- Facial contour lines.
- Hair-cluster outlines.
- Clothing construction lines.
- Anatomical definition lines.
- Variable line thickness.
- Distance-dependent outline scaling.
- Material-specific outline colors.

Use inverted-hull rendering, authored line geometry, textures or other suitable NPR techniques.

Prevent outlines from producing excessive thickness, flickering, visible mesh seams or distracting internal intersections.

## 3. Facial Anatomy

Preserve character identity while improving:

- Jawline definition.
- Chin structure.
- Cheekbone planes.
- Nose bridge.
- Eye sockets.
- Eyelid construction.
- Eyebrow definition.
- Ear anatomy.
- Jaw-to-neck transition.

The face must remain anatomically coherent from all viewing angles.

Do not rely exclusively on textures to create facial structure.

Maintain age-appropriate character proportions.

## 4. Body Anatomy

Construct anatomically coherent stylized bodies with recognizable:

- Clavicles.
- Shoulders.
- Ribcage.
- Waist.
- Pelvis.
- Elbows.
- Forearms.
- Wrists.
- Hands.
- Knees.
- Calves.
- Ankles.
- Feet.

Avoid cylindrical limbs, disconnected primitive geometry and excessively rounded anatomical transitions.

Preserve natural variation across body presets.

## 5. Hair

Construct layered, directional anime hair clusters.

Each major cluster should have:

- Natural scalp attachment.
- Defined curvature.
- Tapered tips.
- Controlled volume.
- Selective contour lines.
- Stylized highlight regions.

Preserve hairstyle identity during animation.

Use restrained secondary motion and appropriate collision handling.

## 6. Clothing

All clothing must combine realistic fabric construction with anime-style rendering.

Preserve:

- Anatomical fitting.
- Fabric thickness.
- Gravity-driven draping.
- Material-specific stiffness.
- Tension folds.
- Compression folds.
- Natural sleeves.
- Clean seams.
- Stable collars.
- Appropriate garment ease.
- Modular asset architecture.

Render folds using controlled cel-shaded tonal regions and selective linework.

Do not replace actual garment geometry with painted wrinkles.

Do not make clothing photorealistic.

Continue following the existing category-specific clothing instructions.

## 7. Materials

Create standardized material profiles for:

- Skin.
- Eyes.
- Hair.
- Cotton.
- Knitwear.
- Denim.
- Leather.
- Metal.
- Accessories.
- Special effects.

Each profile must define appropriate shading ramps, outline behavior, highlights and shadow transitions.

Maintain consistent color management.

## 8. Facial Shadow Control

Investigate face-specific shadow maps, controlled normals and directional lighting techniques.

Prevent:

- Unnatural shadows across the eyes.
- Random dark patches on the nose.
- Excessively realistic facial shading.
- Flickering facial shadows.
- Loss of facial identity under different lighting conditions.

The face must retain its illustrated anime appearance during movement and environmental lighting changes.

## 9. Animation

Preserve Morphora's existing humanoid animation conventions.

Support natural skeletal deformation, expressive poses and action RPG movement.

Maintain stable anatomical silhouettes throughout animation.

Do not confuse anime rendering style with animation timing or frame-rate restrictions.

Do not introduce stepped animation unless explicitly selected as a separate artistic feature.

## 10. Physics

Preserve the existing Morphora physics philosophy.

- Skeletal deformation for primary character movement.
- Corrective morphs for difficult articulation regions.
- Spring-based secondary motion for suitable hair and accessories.
- Selective cloth simulation where required.
- Material-specific gravity, damping, stiffness and friction.
- Stable collision handling.

The rendering style must not compromise physical behaviour.

## 11. StyleGuard Integration

Update StyleGuard's visual standards to reflect this art direction.

Evaluate:

- Outline quality.
- Cel-shading consistency.
- Facial definition.
- Anatomical construction.
- Hair-cluster definition.
- Clothing fold treatment.
- Material consistency.
- Multi-angle visual quality.
- Animation deformation.
- Runtime performance.

Use approved and rejected examples representing the new style.

Version the new visual profile separately from the previous soft-shaded anime profile.

Do not automatically transfer artistic approvals between incompatible visual profiles.

## 12. Implementation

Inspect the existing Morphora renderer, materials, character meshes and StyleGuard architecture before modifying them.

Prototype the new rendering pipeline on Alex first.

Generate actual six-angle renders under identical lighting.

Compare the old and new rendering systems.

Test multiple lighting directions, camera distances and animation poses.

Once the new art direction is approved, migrate Anya and the existing asset library.

Preserve previous asset versions and maintain a recoverable migration path.

Do not claim successful implementation without actual rendered and animated evidence.

## Final Objective

Morphora characters must look like hand-drawn anime protagonists brought into a fully interactive three-dimensional game.

Prioritize defined outlines, expressive faces, coherent anatomy, crisp cel shading, realistic fabric behaviour and stable animation.

Maintain browser-compatible performance and independently reusable character assets.
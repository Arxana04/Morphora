# MORPHORA — Female Upper-Body Clothing Design and Physics Standard

## 01. Purpose

This document establishes the mandatory design, construction, anatomical fitting, fabric behaviour, skeletal deformation, animation, rendering and validation requirements for female upper-body clothing assets in Morphora.

All garments must preserve the supplied reference design while conforming to Morphora's official stylized 3D anime aesthetic.

The objective is to achieve:

- Natural anatomical fitting.
- Physically believable fabric construction.
- Realistic gravitational draping.
- Material-specific fabric folds.
- Natural garment thickness.
- Stable skeletal deformation.
- Controlled secondary motion.
- Consistent anime shading.
- Modular clothing compatibility.
- Efficient browser-based rendering.

This document inherits Morphora's universal design instructions, canonical female anatomy specification and StyleGuard validation requirements.

Do not modify the character's anatomy, identity or animation style to accommodate incorrectly constructed clothing.

---

## 02. Official Morphora Art Direction

The target aesthetic is polished, stylized 3D anime with physically believable clothing.

Combine:

- Clean three-dimensional geometry.
- Smooth anime-style shading.
- Simplified but accurate garment construction.
- Natural silhouettes.
- Soft fabric folds.
- Controlled material detail.
- Realistic gravity and draping.
- Anatomically coherent fitting.
- Lightweight real-time rendering.

### Realism Philosophy

Realism must originate from:

- Garment construction.
- Anatomical proportions.
- Fabric thickness.
- Fabric weight.
- Gravity.
- Tension.
- Compression.
- Material stiffness.
- Contact between surfaces.
- Natural movement.

Do not achieve realism through excessive photographic textures or unnecessarily dense geometry.

The garment should look like real clothing translated into Morphora's anime world.

### Prohibited Characteristics

- Plastic-looking fabric.
- Rubber-like deformation.
- Rigid shell-like clothing.
- Inflated shoulders.
- Unnaturally flared sleeves.
- Random wrinkles.
- Excessively sharp folds.
- Floating collars.
- Disconnected garment components.
- Unintended skin-tight fitting.
- Exaggerated anatomical contours.
- Photorealistic surface noise.
- Inconsistent shading between the garment and character.

---

## 03. Reference Interpretation

Before creating a garment, analyze the supplied reference image or existing model.

Identify:

- Garment category.
- Intended silhouette.
- Intended fit.
- Fabric type.
- Fabric weight.
- Fabric thickness.
- Fabric flexibility.
- Shoulder construction.
- Sleeve construction.
- Neckline.
- Collar.
- Garment length.
- Waist construction.
- Hem.
- Cuffs.
- Buttons.
- Zippers.
- Pockets.
- Seams.
- Darts.
- Pleats.
- Decorative elements.
- Layering.
- Colors.
- Patterns.
- Existing fabric folds.

Distinguish permanent garment construction from temporary folds caused by the reference character's pose.

Preserve intentional asymmetry and distinctive design details.

If the reference does not show the rear or interior construction, infer physically plausible details and document those decisions.

Do not unnecessarily redesign the garment.

---

## 04. Supported Garment Categories

| Category | Construction and Fabric Behaviour |
|---|---|
| T-shirt | Soft cotton, natural sleeves, relaxed draping |
| Formal shirt | Structured collar, placket, controlled folds |
| Blouse | Material-dependent draping and sleeve construction |
| School uniform | Clean structure, collars, ties and layered garments |
| Polo shirt | Structured collar and flexible torso |
| Sweater | Broad soft folds and knitted fabric behaviour |
| Sweater vest | Sleeveless construction and ribbed openings |
| Hoodie | Thick fabric, relaxed volume, hood and cuffs |
| Cardigan | Flexible front opening and knitted drape |
| Jacket | Structured outer layer and controlled deformation |
| Blazer | Defined shoulders, lapels and tailored construction |
| Sports top | Flexible fabric and movement-oriented fitting |
| Tunic | Extended garment length and gravitational draping |
| Fantasy upper garment | Reference-specific construction and materials |

Do not apply identical geometry, fitting or physics to every garment category.

---

## 05. Two-Stage Modular Clothing Architecture

Every garment must exist as an independent entity before becoming a wearable character asset.

### Stage A — Standalone Garment

Create a complete three-dimensional garment containing:

- Front geometry.
- Back geometry.
- Side geometry.
- Interior surfaces where visible.
- Neckline openings.
- Sleeve openings.
- Appropriate fabric thickness.
- Structural seams.
- Resting folds.
- Material assignments.
- UV coordinates.
- Fasteners.
- Decorative components.

Save the garment independently in the asset library.

Do not include the character's body, head, hair, hands or unrelated clothing in the garment asset.

### Stage B — Fitted Wearable

When the garment is equipped:

1. Identify the selected female body preset.
2. Load its anatomical measurements.
3. Retrieve the garment's compatibility metadata.
4. Align the garment with the canonical skeleton.
5. Apply the correct fitted variant or morph targets.
6. Establish appropriate anatomical clearance.
7. Bind the garment to the skeleton.
8. Resolve clothing layers.
9. Apply supported corrective deformation.
10. Activate appropriate secondary motion.
11. Validate the worn garment.

The standalone garment must remain independently reusable and recoverable.

Do not permanently merge the garment into the character's body.

---

## 06. Canonical Female Body Compatibility

Use Anya's approved canonical female anatomy as the primary fitting reference.

Use the actual current body revision registered in Morphora.

Support the following body presets only after their compatibility has been verified:

- Petite.
- Slim.
- Athletic.
- Strong.
- Full-bodied.

Each body preset may have different:

- Shoulder width.
- Torso length.
- Ribcage dimensions.
- Chest circumference.
- Waist circumference.
- Hip circumference.
- Arm dimensions.
- Skeletal proportions.
- Body mass.
- Muscularity.

Do not assume that a garment fitted to the slim body will automatically fit every other female preset.

Do not use a scaled-down male garment as the final female garment without independent anatomical fitting and validation.

---

## 07. Required Anatomical Measurements

Before fitting a garment, measure the actual reference body.

Required measurements include:

- Character height.
- Neck circumference.
- Neck-base width.
- Shoulder width.
- Shoulder slope.
- Clavicle position.
- Upper-torso circumference.
- Ribcage width and depth.
- Chest circumference.
- Natural waist circumference.
- Hip circumference.
- Torso length.
- Front torso length.
- Back torso length.
- Shoulder-to-elbow length.
- Elbow-to-wrist length.
- Upper-arm circumference.
- Elbow circumference.
- Forearm circumference.
- Wrist circumference.
- Armpit depth.
- Relevant skeletal joint positions.

Measure these values from the actual geometry and bind pose.

Do not infer exact three-dimensional measurements from reference images alone.

Store measurements against the corresponding body asset version.

---

## 08. Coordinate System and Rig Conventions

Follow Morphora's existing humanoid specification.

Maintain:

- Meters as the canonical world unit.
- Positive Y as up.
- Positive Z as forward.
- Positive X as the character's left.
- Floor-aligned root.
- Canonical neutral A-pose where required by the current rig.

Use the actual skeleton hierarchy, bone mappings, bind matrices and inverse bind matrices.

Do not assume that matching bone names alone establishes skeletal compatibility.

If the garment was authored in a different coordinate system or pose, perform a controlled conversion before fitting.

Do not compensate for incorrect orientation through undocumented runtime offsets.

---

## 09. Anatomical Fitting Strategy

Fit individual garment regions independently.

Required fitting regions include:

1. Neckline.
2. Shoulders.
3. Upper torso.
4. Ribcage.
5. Armpits.
6. Waist.
7. Lower torso.
8. Hips.
9. Upper arms.
10. Elbows.
11. Forearms.
12. Wrists.

Use appropriate combinations of:

- Body-specific garment variants.
- Compatible garment morph targets.
- Landmark-based deformation.
- Surface-conforming methods.
- Collision-aware fitting.
- Local clearance adjustments.
- Transferred skin weights.
- Corrective morph targets.

Do not use blanket scaling as the primary fitting method.

Do not shrinkwrap the entire garment tightly against the body.

Preserve the original garment silhouette and intended ease.

---

## 10. Garment Ease and Clearance

Garment ease is the additional space between the body and the clothing.

### Fitted Garments

- Controlled clearance.
- Natural contour following.
- Appropriate tension.
- Sufficient articulation space.

### Regular-Fit Garments

- Comfortable torso clearance.
- Natural shoulder alignment.
- Moderate fabric volume.
- Soft resting folds.

### Relaxed Garments

- Increased fabric volume.
- Softer draping.
- Broader folds.
- Greater movement allowance.

### Oversized Garments

- Deliberate excess material.
- Potential dropped shoulders.
- Wider sleeves.
- Larger gravitational folds.

For ordinary regular-fit garments, local surface offsets of approximately 5–15 mm around the torso and 5–12 mm around the upper arms may be investigated as initial fitting values.

These are provisional starting points, not guaranteed collision-free distances.

Adjust according to:

- Actual body measurements.
- Fabric thickness.
- Intended silhouette.
- Layering.
- Joint movement.
- Body morphs.
- Collision results.

Do not apply identical clearance values to every anatomical region.

---

## 11. Female Upper-Torso Fitting

The upper garment must follow Anya's natural torso structure while preserving the intended clothing fit.

Account for:

- Ribcage width.
- Chest depth.
- Front torso curvature.
- Shoulder-to-torso transition.
- Side torso curvature.
- Natural waist position.
- Front and rear garment lengths.

Use age-appropriate, neutral garment construction.

The fabric should bridge and drape across anatomical contours naturally.

Do not make ordinary shirts cling to every underlying body contour.

Avoid:

- Vacuum-sealed clothing.
- Unnatural fabric indentations.
- Inflated upper-torso geometry.
- Exaggerated shaping.
- Abrupt changes in garment depth.
- Excessive stretching across the torso.

For tailored garments, use appropriate construction methods such as darts or shaped panels when justified by the reference.

For loose garments, preserve continuous draping instead of reproducing every anatomical surface.

---

## 12. Shoulder and Clavicle Construction

The shoulders establish the upper garment's overall silhouette.

Requirements:

- Follow the character's natural shoulder slope.
- Align ordinary shoulder seams with anatomical shoulder landmarks.
- Preserve intentional dropped shoulders.
- Maintain appropriate fabric thickness.
- Support natural clavicle and upper-arm movement.
- Establish smooth transitions into sleeves.

Avoid:

- Balloon-shaped shoulders.
- Unnaturally narrow shoulder geometry.
- Rigid shoulder caps.
- Sharp corners.
- Floating shoulder seams.
- Shoulder collapse during animation.

Structured blazers and jackets may use controlled shoulder padding if required by the reference.

Do not apply padded shoulder geometry to ordinary shirts or blouses.

---

## 13. Sleeve Construction

Sleeves must behave like actual three-dimensional fabric tubes.

### Sleeve Geometry

- Preserve the reference sleeve length.
- Maintain appropriate width.
- Follow the underlying arm orientation.
- Provide natural circular or elliptical openings.
- Maintain appropriate fabric thickness.
- Preserve clean sleeve boundaries.
- Support deformation at relevant joints.

### Short Sleeves

- Follow the upper arm naturally.
- Maintain appropriate clearance.
- Avoid outward triangular wing shapes.
- Preserve clean sleeve hems.
- Support shoulder rotation.

### Long Sleeves

- Follow the upper arm, elbow and forearm.
- Support wrist articulation.
- Allow elbow compression.
- Maintain natural fabric accumulation near cuffs.

### Loose Sleeves

- Preserve intentional excess volume.
- Allow gravity-driven draping.
- Use selective secondary motion where necessary.

### Puff Sleeves

- Preserve deliberate gathered construction.
- Maintain the intended silhouette.
- Prevent unintended balloon-like inflation.

Do not classify intentional sleeve designs as defects merely because they differ from regular sleeves.

---

## 14. Armpit Construction

The armpit is a critical deformation region.

Construct continuous geometry between the torso and sleeve.

Requirements:

- Anatomically appropriate armhole depth.
- Smooth sleeve-to-torso transitions.
- Sufficient deformation loops.
- Appropriate local clearance.
- Stable skin-weight transitions.
- Controlled fabric compression.

Prevent:

- Sharp triangular indentations.
- Pinched vertices.
- Collapsed triangles.
- Body penetration.
- Floating sleeve geometry.
- Unnatural stretching.
- Broken normals.

During arm raising, the armpit region must accommodate the changing relationship between the torso and upper arm.

Use corrective morphs where standard skeletal deformation is insufficient.

---

## 15. Neckline and Collar Construction

Preserve the reference neckline.

Support:

- Crew neck.
- V-neck.
- Polo collar.
- Peter Pan collar.
- Dress shirt collar.
- Standing collar.
- Turtleneck.
- Sailor collar.
- Open collar.
- Hood.
- Decorative neckline.

Requirements:

- Align the opening with the actual neck base.
- Maintain appropriate clearance.
- Preserve fabric thickness.
- Keep collar edges clean.
- Maintain stable attachment.
- Prevent intersections with the neck and hair.

Collars should possess believable three-dimensional structure.

Do not create flat decorative textures as substitutes for collars that affect the garment silhouette.

Maintain appropriate collar flexibility according to material stiffness.

---

## 16. Waist and Lower-Torso Fitting

The garment must transition naturally from the upper torso toward the waist and hips.

Preserve the reference's intended silhouette.

### Fitted Garments

Use controlled shaping and appropriate construction seams.

### Regular Garments

Maintain comfortable clearance and soft vertical draping.

### Loose Garments

Allow fabric to hang naturally without unnecessary waist tapering.

### Elastic Hems

Allow gentle gathering above the elastic band.

Avoid:

- Artificially compressed waists.
- Excessive hourglass shaping.
- Inflated lower-torso geometry.
- Abrupt width transitions.
- Floating hems.
- Unnatural horizontal stretching.

The character's body shape must not be modified to achieve the garment silhouette.

---

## 17. Hem Construction

Preserve the intended garment length and hem design.

Support:

- Straight hems.
- Curved shirt hems.
- Ribbed hems.
- Elastic hems.
- Split hems.
- Layered hems.
- Asymmetric hems.

Requirements:

- Consistent edge thickness.
- Clean geometry.
- Natural fabric termination.
- Appropriate contact with lower-body clothing.
- Stable deformation.

The hem must not:

- Float unnaturally.
- Penetrate trousers or skirts.
- Collapse into sharp edges.
- Become disconnected.
- Stretch excessively during movement.

Loose hems may use restrained secondary motion.

---

## 18. Cuffs, Ribbing and Elastic Construction

Cuffs and ribbed bands must behave as functional garment components.

For knitted cuffs:

- Maintain consistent ribbing.
- Allow controlled elasticity.
- Introduce natural compression above the cuff.
- Preserve wrist clearance.

For formal shirt cuffs:

- Maintain greater structural stability.
- Preserve fastening details.
- Support wrist articulation.

For rolled sleeves:

- Construct believable folded fabric layers.
- Preserve visible thickness.
- Prevent disconnected rolled edges.

Do not use floating cylindrical bands as substitutes for properly connected cuffs.

---

## 19. Seams, Darts and Garment Panels

Use believable garment construction.

Potential structural features include:

- Shoulder seams.
- Side seams.
- Sleeve seams.
- Armhole seams.
- Back yokes.
- Front plackets.
- Waist darts.
- Shaped panels.
- Collar seams.
- Cuff seams.
- Hem seams.

Use geometry where details affect the silhouette.

Use lightweight texture or normal information for smaller surface details.

Darts and shaping seams should follow actual garment construction rather than creating arbitrary decorative grooves.

Maintain seam alignment during deformation.

---

## 20. Buttons, Zippers and Accessories

Preserve all reference-specific fasteners and decorations.

Requirements:

- Correct scale.
- Appropriate placement.
- Stable attachment.
- Consistent material appearance.
- Compatibility with deformation.
- No floating components.

Buttons should follow the garment panel to which they are attached.

Zippers should follow the underlying opening.

Bows, ties, ribbons and decorative straps may use appropriate secondary-motion systems.

Do not allow decorative components to penetrate the garment or body during supported movement.

---

## 21. Universal Fabric Fold System

All folds must have physically plausible origins.

Generate folds according to:

- Gravity.
- Fabric weight.
- Fabric stiffness.
- Fabric thickness.
- Attachment points.
- Tension.
- Compression.
- Excess fabric.
- Body curvature.
- Pose.
- Movement.
- Contact with other clothing.

Do not distribute wrinkles randomly across the garment.

### Primary Folds

Large folds defining overall drape and silhouette.

### Secondary Folds

Medium-sized folds around joints, seams, support points and compressed regions.

### Tertiary Folds

Small surface details represented sparingly through geometry or textures.

Prioritize primary and secondary folds.

Preserve clean anime readability.

---

## 22. Gravity-Driven Draping

Loose fabric must hang naturally from its structural support points.

For upper-body clothing, these typically include:

- Shoulders.
- Collar.
- Upper torso contact regions.
- Waistbands.
- Elastic hems.
- Cuffs.

Gravity-driven folds should:

- Follow the general direction of gravity.
- Originate from supported or gathered regions.
- Possess natural curvature.
- Vary in depth and length.
- Gradually taper.
- Preserve the intended silhouette.

Avoid perfectly straight hanging surfaces when the reference requires soft fabric draping.

Avoid excessive fabric accumulation when the garment is intended to be structured.

---

## 23. Tension Folds

Tension folds occur when fabric is stretched between support or contact points.

Common regions include:

- Shoulder to armpit.
- Armhole to sleeve.
- Upper torso to waist.
- Buttoned placket.
- Side seams.
- Elbow during extension.
- Torso during twisting.

Tension folds should:

- Follow believable force directions.
- Taper naturally.
- Remain consistent with fabric stiffness.
- Avoid excessively deep grooves.
- Change appropriately with movement.

Do not permanently sculpt extreme movement-related tension folds into a neutral garment.

---

## 24. Compression Folds

Compression folds occur when fabric gathers into reduced space.

Common regions include:

- Inner elbows.
- Armpits.
- Above cuffs.
- Above ribbed hems.
- Waist during bending.
- Torso during sitting.
- Shoulder during arm movement.

Compression folds should:

- Concentrate around actual compression regions.
- Maintain believable curvature.
- Preserve material thickness.
- Avoid excessive sharpness.
- Respond to the character's pose.

Soft fabric should form rounded folds.

Stiffer fabric may form more pronounced structural creases.

---

## 25. Contact and Layering Folds

Fabric must respond plausibly to contact with other surfaces.

Examples include:

- Blouse beneath sweater vest.
- Shirt beneath blazer.
- Hoodie beneath jacket.
- Shirt tucked into trousers.
- Shirt tucked into skirt.
- Scarf resting over a collar.
- Long hair resting against shoulders.

Contact may produce:

- Local compression.
- Changes in drape.
- Reduced free movement.
- Controlled fabric gathering.

Do not allow every clothing layer to behave as if it were the only garment present.

Calculate clearance relative to the underlying layer.

---

## 26. Material-Specific Fabric Behaviour

| Fabric | Required Behaviour |
|---|---|
| Cotton | Soft rounded folds, moderate structure |
| Poplin | Crisp construction and restrained wrinkles |
| Knitwear | Broad folds, soft drape and elastic gathering |
| Wool | Heavier drape and controlled movement |
| Fleece | Thick soft folds and rounded compression |
| Denim | Strong structure and pronounced joint creases |
| Leather | Greater shape retention and controlled bending |
| Silk | Lightweight draping and smooth flowing folds |
| Satin | Smooth drape and controlled directional highlights |
| Chiffon | Lightweight movement and low bending resistance |
| Linen | Natural irregularity and moderate structure |
| Polyester | Controlled shape retention |
| Jersey | Flexible movement and elastic recovery |

Determine the fabric from the reference or explicit design requirements.

Do not use the same generic material profile for every garment.

---

## 27. Fabric Physics Configuration

Every garment must declare its supported deformation and physics behaviour.

Where supported, define:

- Fabric density.
- Fabric thickness.
- Stretch resistance.
- Shear resistance.
- Bending resistance.
- Elasticity.
- Damping.
- Friction.
- Gravity influence.
- Wind influence.
- Collision thickness.
- Attachment strength.
- Maximum displacement.
- Solver iterations.
- Simulation substeps.

Use documented solver units where available.

Distinguish physical material values from normalized artistic controls.

Calibrate parameters using actual simulation and visual inspection.

Do not invent universal stiffness or damping values.

Do not claim live cloth physics merely because physics metadata exists.

---

## 28. Gravity and Physical Dynamics

Use Morphora's canonical meter-based coordinate system.

### Gravity

For physically scaled terrestrial simulation, approximately 9.81 m/s² in the negative Y direction is an appropriate starting point.

Any artistic gravity multiplier must be explicit.

Loose fabric should settle naturally downward.

### Inertia

Flexible garment regions should lag slightly behind rapid character movement.

### Elasticity

Fabric should recover its resting shape without unintended permanent stretching.

### Damping

Oscillation should progressively decrease after movement stops.

### Friction

Fabric should interact plausibly with the body and adjacent garments.

### Wind

Loose components may respond to environmental airflow and relative character velocity.

### Stability

Prevent:

- Explosive simulation.
- Infinite oscillation.
- Excessive stretching.
- Detached garment regions.
- Numerical instability.

Use controlled simulation steps and safe reset behaviour.

---

## 29. Deformation Architecture

Select the least expensive deformation system capable of achieving the required quality.

### Primary Skeletal Deformation

Use for:

- Fitted shirts.
- Blouses.
- Sweater vests.
- Ordinary sweaters.
- Structured jackets.
- Fitted sleeves.
- Stable garment panels.

### Corrective Morph Targets

Use for:

- Shoulder articulation.
- Armpit deformation.
- Elbow compression.
- Torso bending.
- Waist compression.
- Pose-dependent fabric folds.

### Spring-Based Secondary Motion

Use for:

- Ties.
- Bows.
- Ribbons.
- Hood strings.
- Decorative straps.
- Small loose components.

### Selective Cloth Simulation

Use where necessary for:

- Flowing sleeves.
- Loose jacket tails.
- Extended hems.
- Lightweight decorative fabric.
- Other freely moving garment regions.

Do not apply unrestricted cloth simulation to every vertex of an ordinary shirt.

---

## 30. Hood and Hoodie Construction

When creating hoodies, preserve:

- Hood opening.
- Hood interior.
- Hood thickness.
- Neck attachment.
- Shoulder volume.
- Kangaroo pocket where applicable.
- Drawstrings.
- Ribbed cuffs.
- Ribbed hem.

A lowered hood must rest naturally against the upper back.

It must not float behind the neck.

A raised hood must be explicitly compatible with the selected head and hairstyle.

Support hood-up and hood-down variants only when both have been authored and tested.

Drawstrings should respond to gravity and inertia with restrained secondary motion.

Heavy fleece should form broad, rounded folds rather than behaving like thin silk.

---

## 31. School Uniform and Blouse Construction

For female school-uniform assets, preserve the reference-specific construction.

Potential components include:

- Collared blouse.
- Sailor collar.
- Ribbon.
- Bow.
- Tie.
- Sweater vest.
- Cardigan.
- Blazer.

Each component must remain anatomically aligned.

Collars should rest naturally around the neck and shoulders.

Bows and ribbons should remain attached to their intended fastening points.

Layered uniforms must preserve appropriate separation between the inner shirt and outer garment.

Maintain a neutral, age-appropriate school-uniform appearance.

Do not introduce unnecessary anatomical exaggeration or redesign the uniform into a different style.

---

## 32. Layered Clothing Architecture

Support independently wearable clothing layers.

Recommended conceptual order:

1. Anatomical body.
2. Base clothing.
3. Inner shirt or blouse.
4. Primary upper garment.
5. Outer garment.
6. Decorative accessories.

For every layer:

- Establish clearance from underlying surfaces.
- Preserve visible garment boundaries.
- Maintain material-specific thickness.
- Prevent unacceptable intersections.
- Support compatible animation deformation.

Examples:

- White blouse beneath knitted sweater.
- Collared shirt beneath blazer.
- T-shirt beneath hoodie.
- Shirt beneath cardigan.

Do not permanently merge independently wearable garments.

If a combined outfit is authored as one asset, preserve separate logical submeshes and document its layer configuration.

---

## 33. Skeletal Rigging

Bind the garment to Morphora's existing canonical humanoid rig.

Relevant bones may include:

- Hips.
- Spine.
- Chest.
- UpperChest.
- Neck.
- LeftShoulder.
- RightShoulder.
- LeftUpperArm.
- RightUpperArm.
- LeftLowerArm.
- RightLowerArm.
- LeftHand.
- RightHand.

Use the actual registered bone names and mappings.

Maintain:

- Correct bind pose.
- Correct inverse bind matrices.
- Valid joint references.
- Normalized skin weights.
- Appropriate influence counts.
- Consistent world scale.
- Compatible skeletal hierarchy.

Do not attach an entire deformable garment rigidly to a single torso bone.

---

## 34. Skinning and Weight Painting

Apply anatomically appropriate weight distributions.

### Torso

Blend smoothly between relevant spine and chest bones.

### Shoulders

Use appropriate transitions between torso, clavicle and upper-arm influences.

### Sleeves

Follow the corresponding arm bones.

### Elbows

Blend between upper-arm and forearm influences.

### Cuffs

Follow the corresponding forearm or wrist region.

### Lower Hem

Use appropriate torso or pelvis influences according to garment length and construction.

Prevent:

- Shoulder collapse.
- Sleeve twisting.
- Armpit pinching.
- Abrupt deformation.
- Opposite-arm influence errors.
- Excessive stretching.
- Detached garment components.

Use corrective morphs where ordinary skeletal skinning is insufficient.

---

## 35. Topology Requirements

Use deformation-friendly garment topology.

Prefer clean quad-based construction during modelling and valid triangulation for runtime export.

Maintain appropriate edge flow around:

- Neckline.
- Collar.
- Shoulders.
- Armholes.
- Armpits.
- Elbows.
- Wrists.
- Waist.
- Hems.
- Fasteners.
- Garment openings.

Allocate geometry according to:

- Silhouette importance.
- Fold complexity.
- Joint articulation.
- Material thickness.
- Supported physics.

Avoid:

- Degenerate triangles.
- Invalid indices.
- Duplicate surfaces.
- Broken normals.
- Unintended disconnected geometry.
- Non-manifold defects.
- Excessive subdivisions.
- Invalid UV coordinates.

Intentional garment openings are valid and must not automatically be treated as topology defects.

Follow the current StyleGuard geometry and material budgets.

---

## 36. Animation Style Preservation

All female garments must preserve Morphora's existing humanoid animation style.

Do not introduce exaggerated gender-specific movement.

The clothing must adapt to the character's motion rather than requiring the animation to adapt to the clothing.

Preserve:

- Character movement speed.
- Animation timing.
- Skeletal proportions.
- Existing locomotion clips.
- Existing joint rotations.
- Root-motion conventions.
- Character posture.
- Character identity.

Do not modify animation clips merely to conceal garment deformation problems.

---

## 37. Idle Behaviour

During idle:

- Maintain natural resting folds.
- Preserve shoulder and neckline alignment.
- Allow subtle breathing-related deformation where supported.
- Maintain stable sleeve geometry.
- Allow loose components to settle under gravity.
- Prevent unnecessary continuous oscillation.

The garment should appear naturally worn rather than suspended around the character.

---

## 38. Walking Behaviour

During walking:

- Sleeves follow alternating arm movement.
- Torso fabric follows natural body rotation.
- Loose components exhibit restrained inertia.
- Hems remain stable.
- Folds respond to changing tension.
- Collars maintain alignment.

Prevent:

- Arm penetration.
- Sleeve collapse.
- Excessive garment bouncing.
- Collar detachment.
- Unnatural torso stretching.

---

## 39. Running and Sprinting Behaviour

During running:

- Sleeves follow increased arm movement.
- Shoulder regions preserve volume.
- Elbow folds respond to bending.
- Loose components may trail slightly backward.
- Hems exhibit controlled secondary motion.
- The garment remains securely attached.

During sprinting, increase airflow response only where justified by the fabric and garment construction.

Do not make ordinary shirts or sweaters flutter like capes.

Preserve the intended garment silhouette.

---

## 40. Arm Raising and Shoulder Rotation

Test:

- Forward arm raising.
- Sideways arm raising.
- Overhead reaching.
- Shoulder rotation.
- Arm crossing.
- Supported combat poses.

Requirements:

- Preserve shoulder volume.
- Maintain armhole integrity.
- Allow appropriate armpit compression.
- Prevent sleeve collapse.
- Prevent body penetration.
- Maintain stable collar placement.

Correct local garment geometry or skin weights rather than reducing the character's supported range of motion.

---

## 41. Elbow and Wrist Movement

For long-sleeve garments:

During elbow flexion:

- Inner elbow fabric should compress.
- Outer elbow fabric should become more tensioned.
- Sleeve volume should remain coherent.
- Folds should respond to the material type.

During wrist rotation:

- Cuffs should remain attached.
- Sleeve twisting should remain controlled.
- Fabric must not penetrate the hand.

Use pose-dependent corrective shapes where necessary.

Do not permanently sculpt extreme elbow folds into a straight-arm resting pose.

---

## 42. Torso Bending, Twisting and Sitting

During forward bending:

- Front torso fabric may compress.
- Rear torso fabric may become more tensioned.
- Lower hems may redistribute.

During torso twisting:

- Introduce controlled diagonal tension.
- Maintain shoulder alignment.
- Preserve garment layering.

During sitting or crouching:

- Allow compression near the waist.
- Resolve interactions with skirts or trousers.
- Maintain natural fabric volume.
- Prevent lower-hem penetration.

Do not simply stretch the neutral garment across extreme joint angles.

---

## 43. Jumping, Landing and Combat

During jumping:

- Loose components may lag behind upward acceleration.
- Hems and ribbons may exhibit restrained movement.
- Primary garment attachment must remain stable.

During landing:

- Allow brief compression.
- Apply controlled follow-through.
- Ensure oscillations settle naturally.

During combat:

- Maintain stable shoulders.
- Preserve sleeve articulation.
- Support rapid torso rotation.
- Prevent garment penetration.
- Preserve decorative attachments.

Only declare compatibility with movements that have actually been tested.

---

## 44. Hair and Clothing Interaction

Female characters may use short hair, long hair, ponytails or twin ponytails.

Validate clothing interactions with:

- Neckline.
- Collar.
- Hood.
- Shoulders.
- Upper back.
- Chest-facing garment surfaces.
- Decorative ribbons.

Long hair should not pass through raised collars or hoods.

Ponytails should respond appropriately to shoulder and upper-back collisions.

Use compatible hair and clothing collision proxies.

If a particular hairstyle and garment combination cannot be supported reliably, declare an explicit compatibility restriction.

Do not silently permit visibly broken combinations.

---

## 45. Collision and Clipping Prevention

Validate garment interactions with:

- Neck.
- Shoulders.
- Upper torso.
- Abdomen.
- Waist.
- Hips.
- Upper arms.
- Forearms.
- Hands.
- Hair.
- Inner garments.
- Outer garments.
- Lower-body clothing.
- Accessories.

Use appropriate collision methods, including:

- Capsule proxies.
- Sphere proxies.
- Simplified anatomical meshes.
- BVH-accelerated mesh intersection.
- Containment checks.
- Signed-distance methods where supported.

Distinguish intentional contact from unacceptable penetration.

Do not rely exclusively on bounding-box overlap.

Report missing reference geometry as unverified coverage.

---

## 46. Body Visibility Masks

Hide only anatomical regions that remain fully covered by the garment.

Potential covered regions include:

- Torso.
- Upper back.
- Shoulders.
- Covered upper arms.
- Covered forearms.

Preserve visible skin around:

- Necklines.
- Sleeve openings.
- Cuffs.
- Garment hems.
- Intentional cutouts.

Restore hidden body regions when clothing is removed.

Validate the garment against complete anatomical fitting geometry before applying render-only masks.

Do not use masking to conceal fundamentally incorrect fitting.

Maintain appropriately covered default character presentation.

---

## 47. Material and Shading Standard

Use Morphora's approved stylized rendering pipeline.

Requirements:

- Smooth toon shading.
- Controlled shadow transitions.
- Appropriate material highlights.
- Clean color separation.
- Restrained surface detail.
- Correct color-space handling.
- Stable lighting response.

Ordinary fabric should not appear metallic, wet or plastic-like.

Use appropriate texture maps where necessary:

- Base color.
- Normal.
- Roughness.
- Ambient occlusion.
- Opacity.
- Emissive where explicitly appropriate.

Do not bake strong directional lighting into the base-color texture.

Do not change Morphora's global renderer to compensate for an incorrectly authored garment.

---

## 48. Multi-Angle Inspection

Generate two standardized inspection sheets.

### Sheet A — Standalone Garment

Show the independent garment without character geometry.

Required views:

1. Front-left three-quarter.
2. Front.
3. Front-right three-quarter.
4. Left profile.
5. Back.
6. Right profile.

### Sheet B — Worn Garment

Show the same garment fitted onto Anya or the declared compatible female reference body.

Maintain consistent:

- Camera scale.
- Camera orientation.
- Lighting.
- Background.
- Neutral pose.
- Garment dimensions.
- Material appearance.

Generate additional close-ups of:

- Collar.
- Shoulders.
- Armpits.
- Sleeves.
- Cuffs.
- Hem.
- Fasteners.
- Layer boundaries.

All technical inspection renders must originate from the same actual three-dimensional asset.

AI-generated reference images may guide modelling but cannot establish geometric consistency.

---

## 49. Asset Metadata

Every garment must use Morphora's existing asset registry and StyleGuard schemas.

Record:

- Asset identifier.
- Asset version.
- Garment category.
- Compatible female body presets.
- Canonical body version.
- Rig version.
- Material profile.
- Fabric type.
- Fit type.
- Layer configuration.
- Supported morph targets.
- Supported deformation methods.
- Physics profile.
- Body masking configuration.
- Hair compatibility.
- Lower-body clothing compatibility.
- Contributor attribution.
- License information.
- Source reference.
- Validation status.

Do not declare compatibility with untested body presets.

Do not create incompatible metadata fields without documented schema migrations.

---

## 50. StyleGuard Technical Validation

Run the existing applicable technical checks.

Inspect:

- GLB or VRM integrity.
- Geometry complexity.
- Material count.
- Texture dimensions.
- Mesh integrity.
- Valid skin weights.
- Skeleton compatibility.
- Morph target compatibility.
- Attachment points.
- Metadata integrity.

Follow the current category-specific geometry and material limits.

Do not silently increase asset budgets.

---

## 51. StyleGuard Anatomical Validation

Inspect:

- Neckline alignment.
- Collar clearance.
- Shoulder slope.
- Shoulder seam placement.
- Upper-torso clearance.
- Armpit construction.
- Sleeve orientation.
- Sleeve opening dimensions.
- Elbow articulation.
- Wrist clearance.
- Waist fitting.
- Hem alignment.
- Clothing layering.

Evaluate every declared compatible body preset.

Missing anatomical reference geometry must produce an explicit incomplete or unverified result.

---

## 52. StyleGuard Visual Validation

Evaluate:

- Morphora anime style consistency.
- Reference design preservation.
- Garment silhouette.
- Fabric fold quality.
- Material appearance.
- Surface detail.
- Garment construction.
- Anatomical fitting.
- Layer consistency.
- Multi-angle appearance.

Use the existing visual analysis infrastructure and approved reference assets.

Do not treat visual embedding similarity as proof of correct construction.

Do not fabricate artistic confidence scores.

Subjective artistic approval must remain reviewable by authorized maintainers.

---

## 53. StyleGuard Motion and Physics Validation

Inspect actual animated garment geometry.

Measure where supported:

- Body penetration.
- Clothing-layer penetration.
- Self-intersections.
- Stretch ratios.
- Triangle area collapse.
- Attachment drift.
- Sleeve deformation.
- Hem displacement.
- Simulation stability.
- Settling time.

Test:

- Idle.
- Walking.
- Running.
- Supported sprinting.
- Jumping.
- Arm raising.
- Elbow bending.
- Torso twisting.
- Crouching.
- Supported combat movements.

Distinguish production animation clips from scripted inspection poses.

Do not claim full fabric simulation validation when only skeletal deformation or spring-based motion has been tested.

---

## 54. Proposed Female Upper-Clothing Validation Rules

Extend StyleGuard where equivalent checks do not already exist.

Suggested rule identifiers:

- `clothing.female.neckline.alignment`
- `clothing.female.collar.clearance`
- `clothing.female.shoulder.fit`
- `clothing.female.shoulder.deformation`
- `clothing.female.torso.clearance`
- `clothing.female.armhole.integrity`
- `clothing.female.armpit.deformation`
- `clothing.female.sleeve.orientation`
- `clothing.female.sleeve.opening`
- `clothing.female.sleeve.volume`
- `clothing.female.elbow.compression`
- `clothing.female.cuff.integrity`
- `clothing.female.waist.fit`
- `clothing.female.hem.integrity`
- `clothing.female.layer.compatibility`
- `clothing.female.hair.intersection`
- `clothing.female.fold.quality`
- `clothing.female.material.behaviour`
- `clothing.female.motion.stability`

These are proposed identifiers, not a declaration that the rules are currently implemented.

Reuse shared clothing validation rules wherever possible rather than duplicating equivalent male and female algorithms.

Each executable rule must return measured evidence, documented thresholds and actionable feedback.

---

## 55. Corrective Feedback Requirements

Every failed validation should identify:

- Rule identifier.
- Affected garment.
- Affected body preset.
- Affected anatomical region.
- Expected requirement.
- Actual measured result.
- Relevant mesh.
- Animation name where applicable.
- Animation sample time where applicable.
- Visual or geometric evidence.
- Suggested correction.
- Relevant instruction section.

Example:

Finding: Left sleeve intersects the upper arm during sideways arm raising.

Possible correction: Increase local armhole clearance and inspect the clavicle-to-upper-arm weight transition.

Do not present an unverified suspected cause as a confirmed diagnosis.

---

## 56. Browser Performance

The garment must remain suitable for real-time browser-based character rendering.

Use:

- Efficient mesh topology.
- Controlled material counts.
- Optimized textures.
- Shared material resources.
- Lightweight skeletal deformation.
- Selective corrective morphs.
- Efficient collision proxies.
- Distance-based physics simplification.
- Appropriate levels of detail.

Measure:

- Triangle count.
- Material count.
- Draw calls.
- Texture memory.
- Morph target cost.
- Animation update cost.
- Physics update cost.
- Rendering frame time.

Preserve the primary garment silhouette and major folds when reducing detail.

Do not introduce cinematic-level cloth simulation for ordinary shirts.

---

## 57. Export Requirements

Provide an independently reusable garment asset.

Required or supported deliverables include:

- Standalone garment GLB.
- Fitted wearable GLB.
- Editable source geometry where available.
- UV coordinates.
- Material textures.
- Skin weights.
- Compatible morph targets.
- Body compatibility metadata.
- Physics configuration where applicable.
- Body visibility masks where applicable.
- Six-angle standalone inspection sheet.
- Six-angle worn inspection sheet.
- StyleGuard validation report.

Preserve compatible skeleton and morph information during export.

Standard GLB does not automatically preserve custom executable cloth simulation.

Export supported physics extensions or companion runtime configuration where necessary.

Validate the exported asset by importing it into an independent scene.

---

## 58. Existing Garment Correction Mode

If the garment already exists:

- Preserve the original design.
- Inspect actual geometry.
- Inspect material settings.
- Inspect garment dimensions.
- Inspect skeletal binding.
- Inspect inverse bind matrices.
- Inspect skin weights.
- Inspect body morph compatibility.
- Inspect attachment transforms.
- Inspect current fabric folds.

Identify the actual source of the problem before modifying the asset.

Potential corrections include:

- Shoulder alignment.
- Sleeve reconstruction.
- Armpit topology repair.
- Neckline adjustment.
- Torso clearance.
- Waist fitting.
- Hem correction.
- Fold reconstruction.
- Layer separation.
- Skin-weight correction.
- Corrective morph creation.

Maintain a recoverable original version.

Do not redesign the garment unnecessarily.

Do not modify Anya's anatomy to conceal garment defects.

---

## 59. Mandatory Acceptance Checklist

### Design and Appearance

- [ ] Original reference design remains recognizable.
- [ ] Morphora anime art direction is preserved.
- [ ] Intended garment silhouette is maintained.
- [ ] Material appearance is appropriate.
- [ ] Garment construction is believable.

### Anatomical Fitting

- [ ] Neckline fits correctly.
- [ ] Shoulders follow natural anatomical structure.
- [ ] Upper torso has appropriate clearance.
- [ ] Sleeves maintain natural volume.
- [ ] Armpits remain stable.
- [ ] Waist fitting is appropriate.
- [ ] Hems remain clean.
- [ ] Cuffs maintain correct alignment.

### Fabric and Physics

- [ ] Resting folds have physically plausible origins.
- [ ] Gravity-driven draping is believable.
- [ ] Tension folds are appropriately placed.
- [ ] Compression folds respond to supported movement.
- [ ] Fabric behaviour matches its material.
- [ ] Supported secondary motion is stable.
- [ ] No fabricated physics capabilities.

### Animation

- [ ] Idle deformation is stable.
- [ ] Walking deformation is stable.
- [ ] Running deformation is stable.
- [ ] Shoulder articulation is correct.
- [ ] Arm raising does not collapse sleeves.
- [ ] Elbow deformation is stable.
- [ ] Torso twisting is supported.
- [ ] Supported combat movements are stable.

### Compatibility

- [ ] Declared female body presets have been tested.
- [ ] Hair interactions have been tested.
- [ ] Clothing layering has been tested.
- [ ] Body masking preserves exposed skin.
- [ ] Garment remains independently removable.
- [ ] Missing anatomical coverage is documented.

### Validation and Export

- [ ] Six-angle standalone inspection is complete.
- [ ] Six-angle worn inspection is complete.
- [ ] Exported GLB is valid.
- [ ] Supported rigging survives export.
- [ ] Performance meets the applicable standard.
- [ ] StyleGuard technical validation is complete.
- [ ] Artistic approval has been recorded.
- [ ] Licensing and attribution are documented.

---

## 60. Non-Negotiable Requirements

Do not:

- Replace Anya's identity.
- Change Morphora's anime rendering style.
- Modify character anatomy to accommodate clothing.
- Exaggerate anatomical proportions.
- Use arbitrary whole-garment scaling.
- Shrinkwrap ordinary clothing tightly onto the body.
- Create rigid cylindrical sleeves.
- Introduce random wrinkles.
- Permanently merge clothing into the body.
- Permanently merge independently wearable layers.
- Modify character animations to conceal garment defects.
- Fabricate cloth simulation.
- Fabricate validation results.
- Declare untested compatibility.
- Hide missing anatomical reference geometry.
- Approve garments based solely on attractive static renders.

---

## Final Design Philosophy

Preserve the reference design.

Translate it into Morphora's official stylized 3D anime aesthetic.

Construct believable fabric geometry.

Fit the garment to Anya's actual anatomical proportions.

Respect gravity, fabric weight, tension, compression and material stiffness.

Maintain natural shoulder and sleeve construction.

Preserve the existing character animation style.

Support stable skeletal deformation and appropriate secondary motion.

Maintain modularity, performance and exportability.

Validate the actual garment through StyleGuard before publication.

The final result must look like naturally constructed clothing worn by a stylized anime character, not a rigid three-dimensional shell placed over the body.
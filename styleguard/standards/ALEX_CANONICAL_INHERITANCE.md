# StyleGuard — Alex canonical inheritance standard

Version **1.0.0** · Character authoring · [Foundation inventory](canonical-inheritance.standard.json) · [Review record](../docs/CHARACTER_INHERITANCE.md)

## 1. Fundamental Principle

Alex is Morphora's primary canonical reference for character
construction quality, anatomy, topology, facial definition,
hair detail, rendering and modular editability.

All future characters must inherit the established Morphora
foundation rather than being constructed from scratch.

Character creation is a process of controlled deformation,
component replacement and reference-driven customization.

Do not recreate systems that already work on Alex.

## 2. Preserve the Canonical Foundation

Inspect the latest approved Alex implementation. Confirm the asset ID, version, digest and approval scope before use. Preview revisions require their own review.

Preserve a versioned canonical reference containing:

- Anatomical body geometry.
- Head topology.
- Facial deformation systems.
- Skeleton and joint placement.
- Skin weights.
- Clay rendering.
- Mesh sculpting.
- Hair construction techniques.
- Eye construction techniques.
- Material definitions.
- Anime rendering.
- Animation compatibility.
- Clothing attachment and fitting.
- Export infrastructure.

Never destructively modify the canonical Alex asset.

Each new character must have an independent customization
state referencing compatible canonical assets.

Future improvements to the canonical foundation must be
versioned and must not silently alter saved characters.

## 3. Select the Appropriate Anatomical Foundation

Use Alex as the primary male anatomical foundation.

Use Anya or another approved compatible foundation where
the character's anatomy requires it.

All foundations must inherit the same Morphora engineering
and visual standards.

Adapt the selected foundation according to:

- Character age.
- Height.
- Body mass.
- Muscularity.
- Shoulder width.
- Torso proportions.
- Waist and hip proportions.
- Limb lengths.
- Head-to-body ratio.
- Facial structure.

Do not simply scale the entire character uniformly.

Do not retain Alex's proportions when they conflict with
the target character reference.

## 4. Reference-Driven Character Moulding

Analyze the supplied character references.

Identify the differences between the canonical foundation
and the target character.

Modify only the regions necessary to reproduce the target.

Prefer the following methods in order:

1. Existing body presets.
2. Existing morph targets.
3. Universal Head Engine.
4. Regional mesh deformation.
5. Manual sculpt displacement.
6. New geometry only where genuinely necessary.

Preserve compatible topology, UVs, rigging and animation
infrastructure throughout.

Do not rebuild the entire body because the character has
a different face or hairstyle.

## 5. Facial Identity

Use Alex's head construction quality as the standard.

Adapt the head using:

- Head proportions.
- Facial width and height.
- Jawline.
- Chin.
- Cheekbones.
- Forehead.
- Eye shape.
- Eyebrows.
- Nose.
- Mouth.
- Ears.
- Facial markings.

Use the Universal Head Engine where available.

The resulting character must be recognizable as the target
character, not Alex wearing a different hairstyle.

Preserve the established anime art direction.

## 6. Hair Construction

Use Alex's current hair quality as the minimum artistic
reference for future hairstyles.

Inherit the construction techniques, not necessarily
Alex's hairstyle or hair geometry.

Preserve:

- Three-dimensional hair volume.
- Defined hair sections.
- Intentional strand grouping.
- Natural root volume.
- Clean anime silhouettes.
- Consistent front, side and rear appearance.
- Controlled highlights.
- Appropriate secondary motion.

Every hairstyle must be independently removable,
replaceable, recolourable and editable.

Maintain a complete scalp beneath the hair.

Integrate existing hair dynamics and attachment systems.

## 7. Modular Mesh Architecture

Separate the character into logical editable components:

- Anatomical body.
- Head and facial regions.
- Eyes.
- Eyelids.
- Eyebrows.
- Hair.
- Facial markings.
- Upper clothing.
- Lower clothing.
- Outerwear.
- Footwear.
- Accessories.

Maintain continuous anatomical surfaces wherever required
for natural deformation.

Do not physically disconnect shoulders, elbows, knees,
neck or other anatomical regions merely to enable editing.

Use semantic vertex groups, deformation masks and regional
sculpt controls for anatomical editing.

Use independent meshes for removable wearable assets.

## 8. Universal Clothing Compatibility

All garments must be separate from anatomical geometry.

Use the existing Universal Clothing Engine.

Garments must respond to:

- Body morphs.
- Character proportions.
- Manual mesh sculpting.
- Supported skeletal changes.
- Character animation.

Preserve fabric properties, clearance, folds and intended
garment silhouette.

Never alter anatomy to compensate for poor garment fitting.

Every garment must be independently replaceable.

## 9. Inherited Animation Infrastructure

Reuse Alex's compatible skeleton and animation systems.

Adapt joint placement and skin weights where required by
the target character's proportions.

Preserve support for existing:

- Walking.
- Running.
- Jumping.
- Blinking.
- Hair movement.
- Facial expressions.
- Other supported animations.

Do not assume that inherited skin weights remain correct
after substantial anatomical deformation.

Correct affected regions without rebuilding unrelated
parts of the character.

## 10. Non-Destructive Editing

Every character must inherit existing Morphora editing
capabilities wherever compatible.

Required:

- Body customization.
- Head customization.
- Face cut selection.
- Facial feature editing.
- Manual mesh sculpting.
- Clay mode.
- Wireframe mode.
- Anatomy view.
- Skeleton inspection.
- Hair replacement.
- Clothing replacement.
- Material editing.
- Undo.
- Redo.
- Reset.
- Save and load.
- GLB export.

Clay and skin must derive from the same evaluated anatomy.

Changes must propagate through dependent systems without
destructively modifying the original canonical foundation.

## 11. Efficiency Protocol

Development speed and runtime efficiency are priorities.

Reuse existing:

- Canonical meshes.
- Topology.
- Morph targets.
- Skeletons.
- Skin weights.
- Geometry generators.
- Material systems.
- Hair construction utilities.
- Clothing generators.
- UCE.
- Universal Head Engine.
- Animation infrastructure.
- Editor components.
- Export infrastructure.

Store character-specific differences as parameters,
asset references and deformation data wherever practical.

Avoid duplicating entire character implementations.

Share immutable resources safely.

Keep mutable character state independent.

Do not introduce new dependencies or architectural systems
unless existing infrastructure cannot satisfy the task.

## 12. Character Creation Pipeline

For every new character:

1. Load the appropriate canonical foundation.
2. Analyze the supplied reference.
3. Adapt anatomical proportions.
4. Mould the head and facial structure.
5. Configure individual facial features.
6. Create or equip independent hair.
7. Create or equip independent garments.
8. Attach accessories.
9. Update dependent fitting information.
10. Preserve animation compatibility.
11. Register in the existing Anime models section.
12. Integrate existing editing and export capabilities.
13. Apply the requested StyleGuard validation mode.

## 13. StyleGuard Invocation

Whenever the developer says "StyleGuard", automatically
follow this canonical inheritance standard together with
the existing relevant StyleGuard authoring documents.

Example:

"Create pre-timeskip Luffy. StyleGuard."

This must be sufficient to initiate the complete applicable
character creation pipeline.

Do not require the developer to repeatedly specify:

- Use Alex's foundation.
- Make the character editable.
- Separate clothing.
- Separate hair.
- Preserve anatomy.
- Add joints.
- Support clay mode.
- Support animations.
- Integrate UCE.
- Support GLB export.

These are standing Morphora requirements.

## 14. Validation Independence

Inheriting Alex's foundation does not automatically
guarantee that a new character passes StyleGuard.

Character-specific deformations may introduce new issues.

Preserve existing validation rules and publication gates.

Never fabricate validation results.

If testing is explicitly deferred, mark the new character
as unverified.

## Final directive

Build every future character by inheriting Morphora's
approved canonical foundation and moulding it into the
target character.

Inherit the quality.
Inherit the infrastructure.
Customize the identity.
Preserve editability.

Do not start from scratch.

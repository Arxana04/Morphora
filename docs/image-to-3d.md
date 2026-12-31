# Image to 3D

Capability audit against main d479d59

| Stage | Existing implementation | Boundary |
| --- | --- | --- |
| References | Creator store, sheets, photo/pictures, photo/readPhoto | Shared local pictures and view hints. The matcher combines front readings and chooses a side view. |
| Non-editable | pictureModel/session and PictureModelCard | Separate textured GLB preview, animation and download. No conversion to native parts. |
| Editable | photo/photoCharacter and photo/character | Local analysis, review and schema-checked patch to the current CharacterConfig. |
| Body and face | Body morphs, faceDesign, skinTone and look | Available morphs depend on the active body. No inferred sculpt topology. |
| Hair and wardrobe | hair-design and outfit-design, fallback wardrobe slots | Native designs. The image matcher estimates appearance. It cannot reconstruct every accessory or garment. |
| Assembly and export | character-assembler, character-runtime, character-document and character-exporter | Normal Studio editing, undo, character save and export. Reference images and review choices stay in session. |
| Validation | photo fit and checkRules, separate StyleGuard review | Whole-character fitting can change several parts. Partial application skips it. A photo match does not establish asset approval. |

Shared hair, modular head and motion branch tips are ancestors of this baseline.
Presence calibration (cbac2cc) and regional quad refinement (570b778) are separate work and are excluded.

## Reference and edit flow

A single uploaded sheet can be split locally. Choose a grid, adjust its row and column boundaries and assign the numbered angles. Swapping labels preserves six distinct names. The original stays in the list until all crops decode and encode successfully. The front and back carry body hints, profiles use the side hint and three-quarter crops use automatic recognition. Left and right are identified by filename. The matcher does not triangulate or reconstruct occluded geometry.

In Editable mode, the chosen body type and photo analysis feed patchFrom. Review edits feed the same native patch. The list in photo/components.ts maps each field to its Studio editor. The lock set filters schema validation, body morph writes and wardrobe fallback. A partial update requires the existing body type. Apply creates one undo step. A complete update can additionally compare the rendered character to the target and refine the fit.

Studio saves the applied values through its existing character format. Body morph values live under body.morphs. Appearance owns skinTone, look, faceDesign, hairDesign and outfitDesign. Wardrobe fallback uses slots with asset ID and version. Separate per-component library records, persistent locks, independent accessory inference, automatic semantic masks and per-component StyleGuard approval are outside this implementation.

## Checks

The photo-character browser test uses a synthetic drawing to exercise import, review, mode switching, native editor navigation and undo. The grid test checks crop count and view mapping. It does not establish visual fidelity on a real turnaround. No six-view character reference was supplied for a visual comparison.

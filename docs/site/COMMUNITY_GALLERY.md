# Community gallery

The landing page links to `#/community`. The first collection is AI-generated concept art based on the two Morphora archetype screenshots in `apps/creator/public/site`. It illustrates variations on the models. The outfits, scenes and materials are illustrative and may be unavailable in the editor.

| Reference | WebP files in `public/site/gallery` |
| --- | --- |
| `archetype-female.jpg` | coast, visor, cloud, maple |
| `archetype-male.jpg` | solar, stereo, alpine, knight |

Codex image generation produced four illustrations per reference. Each square was extracted into a separate 621 × 621 WebP at quality 87. The gallery crops the previews in CSS and shows the entire image in the viewer. These are landing page images only and have no runtime registry entries.

To refresh the collection, add licensed images to `apps/creator/public/site/gallery` and update the ordered works in `apps/creator/src/site/CommunityGallery.tsx`. Use the filename stem for the ID. Give each piece a unique title and descriptive alt text. Adjacent pairs stack vertically. Check both the wide four-column layout and the narrow two-column layout. Update the gallery description, attribution and browser test count when the collection changes.

# Reference hair in Editable Image to 3D

The previous photo path ran hairStyleFrom and hairPreset. The Universal Hair builder was disconnected from that path, and its reconstruction function emitted no explicit locks. The GLB builder uses a separate textured mesh.

## Reproduce

In Editable, add a single sheet and choose **Reconstruct hair from six heads**. Mark the hairstyle from crown to chin in the requested order. Include the entire width, leaving background at each corner. The head-box reader is an option for short hair on a contrasting background. Full-length hair needs separate pictures. Choose **Inspect volume**, rotate the grid, and select a mask to correct individual areas. Choose **Fit hair** to run the worker. Inspect the estimates before applying a draft. In Hair, choose a lock or edit a region. The inspector exports the blueprint as JSON. **Open hair blueprint** reloads the native document. **Hair Library** saves a separate snapshot on this device. A partial group replacement preserves the existing palette and other groups.

## Solver V3

The previous path collapsed masks to a lower outline before building locks. A silhouette alone failed to constrain depth. Automatic crown and gathered sweeps then introduced surfaces absent from the references. The former confidence estimate could increase with view count without improving the projected silhouette.

With a front, profile and third distinct mask, `occupancy.ts` fuses camera votes outside the skull. Unknown pixels and hidden rear surfaces abstain. `hullFit.ts` samples radial sectors at multiple heights, estimates parting and envelope dimensions and writes native paths, sections, masses and bundle controls. `universal.ts` suppresses automatic fill for those designs. The optional reconstruction record in the shared schema identifies solver 3 within the existing document format. Older documents require no rewrite. Recorded scores describe the original proxy fit only and are never approval for later edits.

`inverseFit.ts` measures missing and excess pixels, traces lower edges and estimates surface adjustments. `refineReference.ts` rerenders the candidate after each trial, retains improvements under per-view regression limits and reports the objective history. `reconstructionGuard.ts` flags any proxy view below 90%. A clear proxy still requires independent character validation.

Creator uses `HeadSheet.tsx`, `HairVolume.tsx`, `hair.worker.ts` and `hairDiagnostics.ts` for selection, inspection and fitting. The sector colors show estimated spatial groups, not verified semantic labels. The blueprint persists geometry, not the reference images. `HairLibrary.tsx` handles local snapshots. Agent responses omit raw projection and depth buffers.

## Six-view benchmark

On the private 1536 × 1024 sheet, both designs were rendered on the same spherical head against the same newly extracted masks. The stored V2 draft is supplied through UHE_BASELINE. One local quality run took 2.28 seconds for the sheet solver, with 47 trials and 20,652 triangles. This excludes Studio loading and GLB export.

| View | Previous | Initial V3 | Fitted V3 |
| --- | ---: | ---: | ---: |
| Front | 53.7% | 68.6% | 74.8% |
| Right three-quarter | 49.6% | 64.8% | 76.2% |
| Right | 54.0% | 66.3% | 74.0% |
| Back | 77.5% | 72.8% | 79.9% |
| Left | 52.8% | 64.9% | 76.0% |
| Left three-quarter | 48.0% | 66.6% | 77.7% |

All six views fail the provisional target. The crown is rounded, the fringe lacks the original separation and the gathered section is too compact. The solver assumes nominal yaw, a level crop and a spherical skull. It does not recover precise landmarks, hidden tie topology, arbitrary camera intrinsics or complex braids. Studio playback checks cannot certify collisions, attachment or secondary motion. Independent StyleGuard and AniGuard review of the assembled draft remains outstanding.

## Trace and limits

- Creator photo/headSheet reads manual boxes, approximates a level head frame and excludes likely skin, warm metal and background pixels. It can miss pale or warm hair and may retain goggle rims, shadows or dark clothing. No separate accessory is generated.
- photo/referenceHair reduces masks to their lower edges and 96 × 96 occupancy grids in eye-to-chin units. For individual pictures, filename hints identify the three-quarter and right views. Unlabelled profiles assume left. Repeated angles count once.
- hair-design/reconstruct chooses one observation per angle. With insufficient spatial evidence, referenceLocks segments the front and rear contours, lifts ends into the bind frame and gives each lock an attached root, a curved path and a variable cross section. Side depth, interior layers and hidden roots are inferred. A projected rear protrusion can suggest a tie. Exact braid topology is unresolved.
- refineReference tests candidate geometry on a spherical proxy with orthographic projection. Estimates use silhouette intersection over union. The proxy cannot certify appearance, scalp clearance, lighting, or motion on the target body. No visual approval is implied. The old energy terms are heuristics.
- PhotoToCharacter and the assistant apply universalHairDesign in place of the legacy haircut. If reconstruction fails, hair stays unchanged on the current body. Classic presets require explicit selection in the panel. Whole-character fitting preserves reference hair.
- HairDesigner and HairLockControls edit the existing V2 design. The optional renderCrownTufts flag suppresses automatic tufts for reconstructions. Older designs retain their original behavior.

The local Gaby benchmark uses the private sheet via UHE_SHEET for Playwright and raw RGB bytes via UHE_SHEET_RGB for Vitest. UHE_REPORT sets the output prefix for the blueprint, per-view trace and diagnostic render. The six marked rectangles are test fixtures. No hairstyle is selected by filename or character ID. The independent isolated mesh test uses the repository half-tied, short layered and windswept assets for a synthetic comparison.

## Generalization and review

Run `tests/unit/uhe-generalization.test.ts` with UHE_REPORT for a preview stress test. It passes six binary renders per asset to the solver, without the source parameters. The eight presets produced eight distinct sets of paths on two head proportions. This is a diversity check only. Five styles touched the lower frame boundary. The medium layered and long wavy samples produced false ponytails, the compact bun became a high tie, and the twin tails and braid lost their bundle structure. Independent unseen character sheets and full-length calibration are still needed.

The private review folder keeps the reference, previous blueprint, inspection grid, per-view scores and error maps outside the repository. The Studio demonstration uses Anya V2 as a test body. It covers blueprint round trip, local save and reuse, tip editing, walk playback and GLB node presence. It does not validate a finished Gaby character.

## Per-lock silhouette search

The quality path now runs a second search in `lockSearch.ts`. The renderer shares `emitHair` and `rasterize` with full builds. A per-view pixel counter tracks how many projected locks cover each ray in front of the proxy head. Subtracting one contribution allows the solver to rerender only the component under test. Seeded, tapered path edits, changes in cross-section width, thickness and roll, bundle envelopes, cap clearance and hairline adjustments are scored against all input masks. Cubed IoU error weights poor views more heavily. The final proposal still has to improve the full render objective while respecting per-view regression limits. The preview path skips the local search.

The same six original masks, head proxy and orthographic cameras produced these results. One local solve took 13.1 seconds with 14,742 local trials and 48 full trials.

| View | Previous fit | Updated fit |
| --- | ---: | ---: |
| Front | 74.8% | 84.4% |
| Right three-quarter | 76.2% | 83.8% |
| Right | 74.0% | 81.4% |
| Back | 79.9% | 82.9% |
| Left | 76.0% | 83.0% |
| Left three-quarter | 77.7% | 83.8% |

All views still fail 90%. `opposedViews.ts` computes a bound on the smaller of two opposite-view scores. Outside the head, a ray and its reverse see the same projected hair. On a disputed ray, including hair adds a false positive to one view and omitting it adds a false negative to the other. The bound optimizes the allocation of these errors while granting perfect matches on all unconstrained rays. The front and back masks disagree on 218 such pixels. Their ideal bound is 90.011% before accounting for the fitted scalp cap and 87.889% with this cap fixed. The latter limits lock-only refinement of this candidate. It is not a universal limit for other caps or cameras. A fresh calibration would require independent landmark evidence and separate reporting against the frozen observations.

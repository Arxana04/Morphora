# ClothEngine foundation

This draft stacks on Anatomy View PR #1 at `5045540`. It covers canonical body preparation and anatomical analysis. The foundation covers local inspection of supported V2 regions. Publication is independently controlled.

## Inspect a character

1. Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm dev:creator` at the repository root. Open the local Creator, select a V2 preview and press **Shift+A**.
2. Open **Cloth** in Anatomy View. Check the asset ID and revision before using the measurements. A quick analysis omits the contact scan. **Full audit** runs it in a worker. **Rebuild BVH and measurements** clears the local cache.
3. Choose a measurement to show its path where available. Inspect confidence, landmark sources and anatomical readiness. Enable boundaries or joint distances under **Surface overlays**. Click an issue to focus the view. The panel lists the first 100 issues. The JSON export includes the complete positional findings.
4. Use **Shift+S** for [Mesh Sculpt](SCULPT_INTEGRATION.md) and apply a validated edit to compare in Anatomy View.
5. Export the profile, validation report or six-angle sheet. Press **Shift+A** to exit. The panel and debug geometry are development-only.

## Delivery status

| Area | Verified | Still open |
|---|---|---|
| Phase 0 | Rest and live snapshots, unmasked indices, bind checks, preset and morph changes, indexed and positional audits, reversible editor transactions, pose invariance, corrected inverse binds and exact replay | Independent review of head and neck defects. Only the adjusted authored rest is used for fitting |
| Phase 1 | Contours, bilateral measurements, paths, static BVH, readiness, profile round trip, worker inspector, third humanoid fixture, live bent sleeve paths, local profile reference checks | Verified fine landmarks, calibrated errors and tailored armholes |

[Alex V2](ALEX.md) and [Anya V2](ANYA.md) include geometry findings, all ten preset columns, synthetic and real editor deltas and timings. Both first presets screen shorts, trousers, skirts, gloves and footwear with warnings. Glove screening covers hand length, palm and wrist only. Narrow finger fitting needs additional references. Anya also screens T-shirts, jackets, sweaters and dresses with warnings. Alex needs armhole review where the arm contour cannot be isolated. Neck-dependent categories are blocked. Add neck requirements to any design that reaches the collar. These results describe body regions. The [independent wardrobe findings](VALIDATION.md) still apply.

- [Architecture and dependencies](ARCHITECTURE.md)
- [Body preparation](BODY_PREPARATION.md)
- [Public analysis API](BODY_ANALYZER.md)
- [Adding a body](BODY_ADAPTER.md)
- [Sculpt integration](SCULPT_INTEGRATION.md)
- [Measurement definitions](MEASUREMENTS.md)
- [Validation and blockers](VALIDATION.md)
- [Performance](PERFORMANCE.md)

[Phase 2 garment attachment preview](PHASE_2.md) documents the first independent fitting API and its limits.

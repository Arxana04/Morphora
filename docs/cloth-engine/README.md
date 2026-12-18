# ClothEngine foundation

This draft stacks on Anatomy View PR #1 at `5045540`. It covers canonical body preparation and anatomical analysis. Garment generation, automatic fitting, simulation and publication are outside its scope.

## Inspect a character

1. Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm dev:creator` at the repository root. Open the local Creator, select a V2 preview and press **Shift+A**.
2. Open **Cloth** in Anatomy View. Check the asset ID and revision before using the measurements. A quick analysis omits the contact scan. **Full audit** runs it in a worker. **Rebuild BVH and measurements** clears the local cache.
3. Choose a measurement to show its path where available. Inspect confidence, landmark sources and anatomical readiness. Enable boundaries or joint distances under **Surface overlays**. Click an issue to focus the view. The panel lists the first 100 issues. The JSON export includes the complete positional findings.
4. Export the profile, validation report or six-angle sheet. Press **Shift+A** to exit. The panel and debug geometry are development-only.

## Delivery status

| Area | Verified | Still open |
|---|---|---|
| Phase 0 | Rest and live snapshots, unmasked indices, bind checks, preset and morph changes, indexed and positional audits, reversible sparse edits | Independent review of head and neck defects, approved fitting poses, structural rig corrections, full editor integration |
| Phase 1 | Contours, bilateral measurements, paths, static BVH, readiness, profile round trip, worker inspector, third humanoid fixture | Verified fine landmarks, calibrated errors, tailored armholes, bent sleeve paths, incremental brush benchmarks |

[Alex V2](ALEX.md) and [Anya V2](ANYA.md) include geometry findings, all ten preset columns, synthetic edit deltas and timings. On the audited Slim and Petite snapshots the initial rules flag T-shirts, jackets, sweaters, shorts, trousers, skirts, dresses and footwear as **ready with warnings**. Neck-dependent categories are blocked. Gloves need palm references. These are screening results for the region sets in `profile.ts`. Add neck requirements for any design that reaches the collar. No existing or future garment has been approved by this report.

- [Architecture and dependencies](ARCHITECTURE.md)
- [Body preparation](BODY_PREPARATION.md)
- [Public analysis API](BODY_ANALYZER.md)
- [Adding a body](BODY_ADAPTER.md)
- [Sculpt integration](SCULPT_INTEGRATION.md)
- [Measurement definitions](MEASUREMENTS.md)
- [Validation and blockers](VALIDATION.md)
- [Performance](PERFORMANCE.md)

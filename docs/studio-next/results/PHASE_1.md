# Phase 1 results

What is built of [phase 1](../ROADMAP.md#phase-1-rust-core-and-first-visible-result), how it was checked and what is
still open.

**Machine:** Apple M2, 8 cores, 16 GB. Node 24. **Date:** 26 December 2026.

| ID | State | Shown by |
| --- | --- | --- |
| P1.1 | **Built.** Every step passes on the Mac. The Linux half runs with the first pull request | `crates` job in `ci.yml` |
| P1.2 | **Done** | `engine-parity.test.ts`, `engine-loader.spec.ts` |
| P1.3 | **Done** | `character-document.test.ts` |
| P1.4 | **Solver done** in TypeScript and Rust. The drawing is open | `tissue-physics.test.ts`, on both |
| P1.6 | **Not started.** Needs a body recorded as adult | – |
| P1.7 | **Done** | `adult-only.test.ts`, `tissue-gate.test.ts` |
| P1.9 | **Scores match.** Rust draws the same pixels, 1.8 to 5.9 times faster than today. The target is 3 | `software-outline.spec.ts`, `software-outline.test.ts` |

**Local CI on `53f06f7`:** 798 unit tests and 67 browser tests pass, none skipped or repeated. StyleGuard's browser tests
were not run. The CI job for Rust has not run on GitHub yet.

## P1.1 and P1.2: Rust workspace and loader

- `crates/` holds `mo-sim` (tissue), `mo-fit` (outline) and `mo-wasm` (what the page calls). They use no other libraries.
- The page calls plain functions, so `wasm-bindgen` from the plan is not needed yet. It would add a second tool that has
  to match exactly.
- The module is 57 KB, limit 1.5 MB. It is stored in `packages/mo-engine/wasm`, because the website build has no Rust.
  `pnpm engine:build` makes it, and CI fails when it does not belong to the sources.
- `getEngine()` fetches it on first use. If it is blocked, missing, damaged, of another version, or the browser cannot run
  it, the TypeScript engine is used. Nothing in the studio calls it yet.
- CI builds the module again on each system and compares it with TypeScript: tissue within a thousandth of a micrometer,
  outlines equal pixel for pixel.

## P1.3: Document version 2

`packages/character-document` reads versions 1 and 2. A save holds both, and the version 1 part decides the look, so an
older build still opens it. A file stays version 1 until it holds something version 1 cannot.

## P1.7: Adult-only checks

One function, `tissueAccess`, answers for the document, the studio, imported files and MCP. It refuses everything it
cannot read. Agents cannot state an age.

**No body in the studio passes today.** The safety rules keep motion off, with no override, for any body whose age is
unclear, and neither Alex nor Anya has a recorded age. `adultBodies.ts` lists the bodies that do and is empty. Template
V3 (P3.5) should be designed and recorded as adult, then added there in a reviewed change.

## P1.4: Game-level tissue

Three masses a side after `jiggle-sim`, 960 fixed steps a second, and an exact volume correction on the skin triangles.

| Test | Result |
| --- | --- |
| Still for 60 seconds, 30, 60 and 120 frames a second, volume within 1%, two to three swings after a jump, 10,000 random poses, teleport, smooth edge | Pass, on a sample shape |
| Median time for both sides, budget 0.1 ms | TypeScript 0.047 ms, Rust 0.023 ms |
| Memory for one character, TypeScript | 87 KB |
| Seam in tilted light, clothing, volume on a real body | **Not tested.** Needs a body recorded as adult |
| Within 15% of the hero level | **Not tested.** Needs P1.5 |

Contact softness is stored but does nothing until P4.3.

## P1.9: Software outline

`packages/mo-engine/src/outline.ts` counts edges the way a graphics card does: four samples a pixel, and two are enough.
`apps/creator/src/outline/softwareStage.ts` feeds it the live character. The photo match does not use it yet.

On the M2's own graphics, with the viewport exactly as large as the picture, overlap and head hair scores of both bodies
match today's within 0.1% and landmarks are equal, in 36 combinations of view, shape and size each. At any other size today's own mask changes with the window: two window sizes agree
with each other by 98.9 to 99.8%, and the software mask agrees with either about as well.

Two limits of that proof:

- CI draws with SwiftShader, which rounds corners to 1/16 pixel. The test does the same there, and allows two hair cells of
  about 1,160 (0.17%) to differ, where hair lies flat on skin. Everything else keeps the 0.1% limit.
- Hair on whole-body views is not compared. The match does not score it, and it differed by up to 6 cells.

Median ms in the studio, Chromium on Metal, one pixel per point. A second run gave the same within 0.7 ms:

| | Today | TypeScript | Rust | Rust against today |
| --- | --- | --- | --- | --- |
| New hair, 768 pixels, Alex | 17.2 | 8.5 | 5.3 | 3.2 times |
| New hair, 768 pixels, Anya | 17.6 | 11.1 | 6.7 | 2.6 times |
| New body, both masks, 768 pixels, Alex | 34.2 | 14.3 | 5.8 | 5.9 times |
| New body, both masks, 768 pixels, Anya | 35.2 | 17.1 | 8.0 | 4.4 times |
| New hair, 384 pixels, Alex | 5.7 | 4.1 | 2.3 | 2.4 times |
| New hair, 384 pixels, Anya | 5.5 | 5.7 | 3.2 | 1.8 times |
| New body, both masks, 384 pixels, Alex | 10.8 | 6.6 | 3.3 | 3.3 times |
| New body, both masks, 384 pixels, Anya | 12.0 | 9.0 | 5.1 | 2.3 times |

**The 3 times rule is met in four of eight cases**, so P1.9 stays open. The roadmap says to keep Rust for native work only
if the browser misses it. That decision is still to be made: the large pictures gain most and the small ones least.

For comparison, the drawing alone, in Node with one character. The rest of the time is spent on the moved skin, which is
still TypeScript:

| Drawing alone, median ms | TypeScript | Rust | Faster |
| --- | --- | --- | --- |
| Body, 384 and 768 pixels | 2.9 and 6.1 | 1.7 and 3.3 | 1.8 times |
| Head behind the hair, 384 and 768 pixels | 3.6 and 8.7 | 1.8 and 4.1 | 2.0 and 2.1 times |
| Hair, 384 and 768 pixels | 3.3 and 6.2 | 2.3 and 5.4 | 1.4 and 1.2 times |

Hair gains least: its long thin triangles cost a fixed amount for each row they cross, whatever the language.

Run: `CI=true OUTLINE_REPORT=1 pnpm test:e2e software-outline`. For timings, start Chromium with `--use-angle=metal`.

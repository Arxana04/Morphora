# Phase 1 results

What is built of [phase 1](../ROADMAP.md#phase-1-rust-core-and-first-visible-result), how it was checked and what is
still open.

**Machine:** Apple M2, 8 cores, 16 GB. Node 24. **Date:** 26 December 2026.

| ID | State | Shown by |
| --- | --- | --- |
| P1.1 | **Not started.** Needs a Rust toolchain | – |
| P1.2 | **Not started.** Needs P1.1. The TypeScript solver it falls back to is ready | – |
| P1.3 | **Done** | `character-document.test.ts` |
| P1.4 | **Solver done** in TypeScript. The Rust version and the drawing are open | `tissue-physics.test.ts` |
| P1.6 | **Not started.** Needs a body recorded as adult | – |
| P1.7 | **Done** | `adult-only.test.ts`, `tissue-gate.test.ts` |
| P1.9 | **Scores match, speed is not there yet.** Needs the Rust version | `software-outline.spec.ts`, `software-outline.test.ts` |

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
| Average time for both sides, budget 0.1 ms | 0.047 ms, 95% within 0.070 ms |
| Memory for one character | 87 KB |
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

Median ms, Chromium on Metal, one pixel per point:

| | Today | TypeScript | Faster |
| --- | --- | --- | --- |
| New hair, 768 pixels, Alex and Anya | 16.9 and 17.5 | 6.6 and 8.7 | 2.6 and 2.0 times |
| New body, both masks, 768 pixels | 33.8 and 35.1 | 10.2 and 11.7 | 3.3 and 3.0 times |
| New hair, 384 pixels, Anya | 5.8 | 4.8 | 1.2 times |
| New body, both masks, 384 pixels, Anya | 11.6 | 6.1 | 1.9 times |

The 3 times rule is met only for the body at 768 pixels, so P1.9 stays open. S3 measured WebAssembly at about twice the
speed of the same JavaScript. That may not be enough at 384 pixels.

Run: `CI=true OUTLINE_REPORT=1 pnpm test:e2e software-outline`. For timings, start Chromium with `--use-angle=metal`.

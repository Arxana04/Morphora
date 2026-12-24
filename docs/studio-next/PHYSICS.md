# Physics

[Back to the plan](README.md)

Morphora moves hair with springs today. It has no soft-tissue simulation. This plan adds one solver for chest, glutes,
thighs, calves and abdomen, then connects it to clothing. The [safety rules](README.md#safety-rules) apply to all of it.

## What the references teach

| Reference | Useful idea | Can we use the code? |
| --- | --- | --- |
| [SattyEth](https://x.com/SattyEth/status/2135684369608028252), [Soft Lab](https://sndwich.app/soft) (back) | Simple controls for pressure, radius and damping. Contact must spread into surrounding tissue, and too much ripple looks like water | No, closed source |
| [RoundtableSpace](https://x.com/RoundtableSpace/status/2136186397438472319) (chest) | A visible stress and strain map while tuning | We could not identify the exact repository |
| [jiggle-sim](https://github.com/gcnai/jiggle-sim) | Three masses a side, springs that creep, support that pulls but never pushes, constant volume | **Yes, MIT** with notice |
| [JiggleLab](https://github.com/dubiousvibecoder/JiggleLab) | Lattice with volume cells, chest, hip and thigh regions, strain map, cloth contact | No licence. Learn from the method only |
| [liyue_ai](https://x.com/liyue_ai/status/2136131662933316024), [Filament](https://play.liyue.io/filament/) (legs) | Stockings that thin and shine as they stretch, tears that follow the cloth, sound from tension | No, closed and protected. Do not reverse engineer |
| [GalateaSim](https://github.com/Xlucidator/GalateaSim) | Layers of bone, muscle, fat and skin for legs | No licence. Learn from the published method only |
| [three-avbd](https://github.com/sbobyn/three-avbd) | WebGPU cloth, ropes and soft bodies in three.js | **Yes, MIT**. Self-contact still has flaws |

## One tissue solver, three quality levels

| Level | Model | Used in |
| --- | --- | --- |
| **Hero** | Volume lattice, 60 to 120 steps a second, contact and cloth | Studio, offline bake |
| **Game** | Three linked masses a side, volume correction in the shader | Website, engine plugins |
| **Basic** | One spring bone a side | VRM and engines without a plugin |

The hero solver is the reference. The other two are tuned automatically to match its motion on a fixed set of moves.

### Forces

Tissue is solved in the space of the bone it hangs from. When the body moves with acceleration `ö`, spin `ω` and spin
change `α`, a point at `x` with velocity `v` feels:

```text
a = f/m + Rᵀ(g − ö) − α×x − ω×(ω×x) − 2ω×v
```

This gives lag, lift and swing during runs, jumps and turns without hand-made animation. Teleports, camera cuts and pose
changes reset the solver so nothing explodes.

### Springs that settle like tissue

Plain springs wobble for too long. Use a standard linear solid: one permanent spring beside a spring and damper that
relaxes.

```text
force  = k∞·x + q + c·v
q(next) = q·e^(−h/τ) + k1·τ·(1 − e^(−h/τ))·v
```

`jiggle-sim` uses a relaxation time of about 1.5 seconds and settles to about 35% of its fast stiffness. That is our
starting point. Its default motion settles in two or three swings, which is our acceptance target.

### Support

Connective tissue pulls when stretched and goes slack when compressed. For a stretch ratio `s` above rest:

```text
tension = 0                                  when s ≤ 1
tension = A·(e^(B·(s − 1)) − 1)              when s > 1, capped for stability
```

Separate upper, inner and lower support groups explain why upward and downward motion differ.

### Volume

The hero lattice uses XPBD. Each edge resists stretch, and each tetrahedron keeps its volume:

```text
C_edge   = |xa − xb| − L0
C_volume = 6·(V − V0)
Δλ = (−C − α̃·λ) / (Σ wi·|∇Ci|² + α̃),   α̃ = compliance / h²
```

Lattice nodes on the ribcage or pelvis stay fixed. Skin vertices follow the lattice with smooth weights that fall to
zero at the region edge, so there is no visible border.

### Contact

Contact matters more than wobble. It covers arms against the chest, sitting, straps, armour and a hand on a hip.

- Colliders are capsules and small distance fields taken from the posed body and props.
- Contact pushes the lattice and then a smooth local dent spreads outwards in three widths: firm, medium and wide.
- Pushed volume returns as a soft bulge around the contact.
- Friction limits sliding. The surface never passes through the bone layer.
- Normals update after bending so light shows the dent.

A **contact test** in the studio presses a plain probe against any soft region. It has pressure, radius and damping, and
exists to tune sitting, armour and strap contact.

## Regions

| Region | Fixed to | Notes | Starting lattice, one side |
| --- | --- | --- | --- |
| Chest | Upper chest | Upper, inner and lower support. Left and right are separate with light coupling | 10 × 10 × 5 cells |
| Glutes | Pelvis and upper thigh | Must follow both bones. Flattens when sitting. Firms when the hip extends | 10 × 10 × 5 cells |
| Thighs | Thigh bone | Low, wide motion on foot strike. Inner thigh contact | 6 × 12 × 3 cells |
| Calves | Shin bone | Mostly muscle: small and quick. Changes shape with ankle angle | 5 × 8 × 3 cells |
| Abdomen | Pelvis and ribs | Follows breathing and bending, folds when seated | 8 × 8 × 3 cells |

At 10 × 10 × 5 cells a side has 726 nodes, which is small enough for the CPU.

### Controls

Five simple controls appear first: **amount, firmness, weight, settle, contact softness**. An advanced section shows the
real values: support, relaxation time, volume, region size, and left and right difference.

Presets describe build and situation: *subtle, natural, athletic, heavy, supported by clothing, stylised*. "Natural" is
the default for adults who turn it on. Muscularity, body mass, clothing support and size set the starting values, so most
users never open the advanced section.

## Legs, joints and feet

Good legs need shape correction before jiggle. GalateaSim reports that ordinary skinning lost 25.62% of volume near a
bent knee, against 8.24% for its layered simulation.

1. Add twist bones and corrective shapes for hips, knees and ankles.
2. Slide the kneecap and tighten or fold the skin behind the knee.
3. Bulge calf and thigh muscles from joint angles.
4. Add tissue motion last, and keep it small.
5. Fit feet to shoes: heel height sets ankle and toe angles, the ball of the foot stays on the ground and toes compress
   inside the shoe.

## Stockings, tights and close-fitting cloth

These lie on the skin, so full cloth simulation is wasteful. Treat them as a skin-attached layer with stretch.

- Measure stretch in both thread directions, `λu` and `λv`, for each triangle.
- Thread cover drops as it stretches: `cover = cover0 / (λu·λv)`.
- Sheer cloth looks denser at grazing angles: `opacity = 1 − (1 − cover)^(1 / max(cosθ, 0.15))`.
- Stretch also raises shine along the thread direction and shifts colour towards the skin.
- Bands press in slightly and create a soft edge above them.
- Tears live in a mask in garment UV space, so they move with the cloth. High tension can widen them in steps.
- Presets by thread weight, knit, fishnet and ribbed, each with seams and a reinforced toe.

## Loose clothing

| Quality | Method |
| --- | --- |
| Editing | Current garment follows the bones, with clearance checks |
| Live | Simplified cloth of about 2,000 to 6,000 points driving the detailed mesh. WebGPU, with a CPU version of up to 1,500 |
| Bake | Full garment with self-contact, in native code |
| Game | Bone chains or baked motion |

Start from `three-avbd` for the live level and compare it with our own XPBD version. Consider
[ppf-contact-solver](https://github.com/st-tech/ppf-contact-solver) (Apache-2.0) as a reference for contact quality.

**Two-way link.** Tissue pushes cloth outward. Cloth pushes back with a support force based on its tension, so a fitted
top reduces motion and a loose shirt does not. Solve tissue, then cloth, then one correction pass.

## Hair

- Keep today's look and controls, and move the spring code to Rust with identical results first.
- Use 3 to 5 segments a lock, collisions with head, neck, shoulders and back, and lock-to-lock spacing.
- Compute at a fixed 120 steps a second so motion does not depend on frame rate.
- Let ears, collars, hoods and hats act as colliders.
- Export the same chains as VRM spring bones.

## Tuning view

- Maps for stretch, compression, pressure and volume change, with a fixed colour scale and values in units.
- Graph of position against time, with the number of swings and settle time.
- Test moves: idle, walk, run, jump and land, quick turn, sit, crouch, lie down, arms crossed.
- Side-by-side playback of hero, game and basic levels.

## Tests

| Test | Pass |
| --- | --- |
| Still character for 60 seconds | Movement under 0.1 mm |
| Same move at 30, 60 and 120 frames a second | Peak differs by at most 5% |
| Volume, hero | Within 1% in normal motion, 3% in contact |
| Volume, game | Within 1% |
| Jump and land, natural preset | Settles in 2 to 3 visible swings |
| 10,000 random poses | No invalid numbers, no inverted cells left at rest |
| Teleport and camera cut | No jump after reset |
| Game level against hero | Average path error at most 15% of peak movement |
| Region border | No visible seam in tilted light |
| Clothing | No skin showing through in the test moves |
| Minor or unknown age | Chest and glute simulation cannot be enabled in the studio, by file or by MCP |
| Speed | [Budgets](ARCHITECTURE.md#performance-budgets) met on an M2 |

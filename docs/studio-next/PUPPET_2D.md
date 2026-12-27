# 2D puppets

[Back to the plan](README.md)

A 2D puppet is layered art on flexible meshes, moved by values such as head turn, blink and mouth. This is the "Live2D"
feature. We call it a **2D puppet**, because Live2D is a trademark.

## Two ways to make one

### Route 1: from a picture

```mermaid
flowchart LR
  A[Front picture] --> B[Separate into layers] --> C[Fill hidden areas] --> D[Meshes and joints]
  D --> E[Match nine head directions] --> F[Expressions, hair, body] --> G[Checks] --> H[Puppet]
```

1. **Check the art.** Whole figure, facing front, both eyes open, hands away from the body, clean edge.
2. **Separate layers.** Use [See-through](https://github.com/shitagaki-lab/see-through) (Apache-2.0), which produces up
   to 23 filled layers and a PSD. Also accept a PSD made by an artist.
3. **Keep original pixels** wherever they are visible. Paint only what was hidden.
4. **Find joints and curves**: eyes, lids, brows, mouth, chin, neck, shoulders, elbows, wrists, hips, hair roots.
5. **Build the head first** and match nine directions before touching the body.
6. **Add** expressions, vowels, hair, breathing, arms and hands.
7. **Run the checks** and show the user the failures with a suggested fix.

### Route 2: from a Morphora 3D character

The adult V3 bodies are not in the studio yet. They join it through a signed StyleGuard release. Until then only route 1 works.

This is our advantage over other tools. The 3D character already holds what route 1 has to guess.

- Render each part alone, with hidden areas included. No AI painting is needed behind hair or under sleeves.
- Render nine or more head directions from the real head, then fit the 2D meshes to them.
- Copy expressions, vowel shapes, joints and hair chains from the 3D rig.
- Replace the front textures with the original drawing where the user supplied one, so the art style stays theirs.

Morphora then keeps both versions in one project. Changing the hair colour updates the 3D model and the puppet.

## Making head turns believable

Moving flat layers sideways looks like paper. Give each head layer a depth from the 3D head, then rotate and project:

```text
p(turn) = project( Rotation(yaw, pitch, roll) · (x, y, depth(x, y)) ) + correction(turn)
```

- One curved surface drives face, hair and ears together, so eyes and nose never slide apart.
- `correction` is a small mesh change learned from the nine reference pictures. Values between them are blended smoothly.
- The nose, far cheek, far eye and ear have their own limits and draw order at strong turns.
- The eyes lead the head, and the body follows slightly later.
- Starting range is 30 degrees sideways and 20 up or down. The checker lowers it if the art breaks. True profile and
  back views need separate drawings and are outside the first version.

## Format

Morphora's own open file, `.mopuppet`, written and read by [`packages/puppet`](../../packages/puppet/src/format.ts). Like
a GLB it is one file: a short header, a JSON description, then the numbers and pictures.

Version 1 is built from the 3D character (route 2), so it stores the real depth of every point instead of a table of
hand-made shapes for each head direction. Turning the head is then exact between and at the nine directions, and near
parts cover far ones by depth. Hand-made corrections for each direction belong to route 1 and are not in version 1.

| Part of the file | Holds |
| --- | --- |
| `canvas`, `joints`, `eyes` | The visible area and the body, neck, head and eye centres, in metres |
| `parts` | Each layer's role, picture, outline, points with depth, triangles, share of body, neck and head, hair swing |
| `parts[].shapes` | Lids, brows, mouth and breath, as moves of single points |
| `textures` | PNG pictures. Every triangle has its own place, so hidden skin and hair keep their real colour |
| `limits`, `hair` | How far the head may turn, and how the hair springs back |

Values: head yaw, pitch and roll; body yaw, lean and breath; gaze; each eyelid; brows; mouth open, smile, frown, rounded
and pressed. A file is checked when it is opened, and refused with a reason if anything does not add up.

## Runtime

**Built so far:** a TypeScript player on WebGL2 with depth testing instead of clipping masks, seeded idle, pointer and
microphone input. The Rust version, gamepad, webcam, arms and hands below are not built.

`mo-puppet` in Rust computes deformation, springs and draw order. The page draws with WebGL2 and the Mac app uses the
same page. The same crate builds the engine library. It has clipping masks, normal, add and multiply blending, texture
packing, an idle seed for repeatable motion, and no garbage on each frame.

**Input:** mouse, touch, gamepad, clips, microphone level and vowels, and a webcam through MediaPipe. Webcam frames stay
on the device. A neutral-pose button corrects for each face, and smoothing keeps blinks sharp.

## Editor

- **Set up:** layer list with roles, joints and missing parts.
- **Mesh:** brush, density, weights, symmetry.
- **Turn grid:** nine linked views with the reference picture behind each.
- **Expression, hair and motion:** sliders, spring groups, timeline.
- **Test:** automatic moves with problem frames listed.
- Every edit can be undone. Automatic setup never overwrites a part that the user edited.

## Export

| Output | Status in this plan |
| --- | --- |
| Morphora puppet and web player | Yes |
| Transparent video, picture sequence, sprite sheet | Yes |
| [Inochi2D](https://github.com/Inochi2D/inochi2d) | Planned, not built. Open format. `inox2d` can help test but does not support animations yet |
| Layered PSD | Yes, so artists can continue in other tools |
| Unity and Godot | Through the engine library in phase 7 |
| Transparent desktop and streaming window | Mac app |
| Live2D `.moc3` and `.cmo3` | **Not included** without a signed agreement |

**Why no Live2D export.** Live2D's terms call an app that uses its SDK to generate any number of avatars an "Expandable
Application". It needs their review and a special agreement before release, including for individuals, and generally a
paid model with revenue sharing. The terms we read do not settle whether another program may write `.moc3` files without
the SDK, so we leave that out until Live2D confirms it in writing. Artists can import our PSD into the official editor.

## Software to learn from

| Project | Licence | Decision |
| --- | --- | --- |
| [PuppetLoom](https://github.com/CheshireMew/PuppetLoom), from the [0xCheshire post](https://x.com/0xCheshire/status/2090438939652038711) | AGPL-3.0 or later | Learn from its safety poses, revisions and head model. **Copy no current code** |
| [Anime2.5DRig](https://github.com/852wa/Anime2.5DRig) | MIT | Best starting code: browser rig from PSD, shared head surface, lids, multi-segment hair, seeded motion |
| [p2l-runtime](https://github.com/tsunehimatoi/p2l-runtime) | MIT label, origin unclear | **Do not use.** Fast, but its physics closely follows Live2D's own code. See [S5](results/README.md#s5-puppet-runtime) |
| [psd2live](https://github.com/tsunehimatoi/psd2live) | App GPL-3.0, listed modules MIT | Use only modules clearly marked MIT |
| [AutoLive2d](https://github.com/Fenglin-Maple/AutoLive2d) | Apache-2.0 | Compare tracking and automatic setup |
| [inox2d](https://github.com/Inochi2D/inox2d) | BSD-2-Clause | Test Inochi2D files |
| [nijigenerate](https://github.com/nijigenerate/nijigenerate) | BSD-2-Clause | Editor ideas |
| [Umamo](https://github.com/umamoorg/umamo) | GPL-3.0 | Ideas only |
| [Mochi2D](https://github.com/waifucave/Mochi2D) | MIT | Do not use for `.moc3` until the Live2D position is settled |

S5 ruled out `p2l-runtime` on licence history, so Morphora builds its own `mo-puppet`. The same test showed that 27,000
points take 0.26 ms a frame in the browser, so speed is not the hard part.

## Tests

| Test | Pass |
| --- | --- |
| Neutral pose against the source art | At most 1 colour level average difference in visible areas |
| Nine directions | Face landmarks within 2% of head width of the approved picture |
| Thirteen safety poses, including extreme combinations | No holes, flipped triangles, eyes outside the face or detached hair |
| Blink | Lids close with no white line |
| Between directions | No jump in 200 steps across the grid |
| Same seed | Same motion |
| 30, 60 and 120 frames a second | Spring paths within 5% |
| Speed | 60 frames a second at 1080p on an M2 with the detailed level |

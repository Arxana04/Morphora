# Landing hero media

The four illustrated stills use the [model lineup](../../review/studio-cast/lineup.webp) from PR #25 as the reference for image generation. They are concept illustrations, not direct renders or new editor presets. See the [model review notes](../../review/studio-cast/README.md) for limitations. Rights review remains outstanding before public distribution.

| File under `apps/creator/public/site/hero` | Model |
| --- | --- |
| `naruto.webp` | Naruto v4 |
| `sakura.webp` | Sakura 0.1.0 |
| `kakashi.webp` | Kakashi v3 |
| `itachi.webp` | Itachi v2 |

The WebP files were encoded at quality 85. The studio banner in `site/studio/duo.webp` uses both human archetype renders as references, with an illustrative wireframe and transform gizmo. The navigation cards use the cast lineup. The banner keeps both hairlines in frame with a top-aligned crop.

## Art direction

The [Ideogram home page](https://ideogram.ai/) informed the composition and interaction. At 1200 × 760 its hero was 656 px high with 80 px gutters, a 64 px serif headline, 18 px supporting copy and a 104 px tools strip. Product sections used white space, 32 px sans-serif headings and three equal panels with 16 px gaps. The reference showed irregular, iridescent edges spreading through the image while the text remained stationary.

Morphora uses Source Serif 4 with optical sizing for the headline and Geist for navigation, body text and section headings. The WebGL shaders and timing are original. Edit the horizontal focus in `HERO_SLIDES` to keep each face visible on narrow screens.

## Interaction

- The automatic transition starts after eight seconds and lasts 1.65 seconds. Clicking or tapping the artwork starts a 1.05 second reveal from that point. One additional tap can be queued during a reveal.
- Keyboard users can pause automatic cycling or advance to the next scene. A manual change works while paused.
- Reduced motion and browsers without WebGL use still images with manual navigation. Verify the poster and live canvas have the same crop.
- To check a replacement, inspect the initial frame, the moving edge and the settled scene on both mobile and desktop. Verify button clicks and touch scrolling do not trigger a transition.

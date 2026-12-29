# Third-party notices for the creator app

`src/photo/align` is adapted from the Auto Align code of **Humanoit**
(<https://github.com/azakhary/humanoit>), Copyright (c) 2026 Avetis Zakharyan and
Humanoit contributors, MIT License. Each file names its sources and what changed.

| Here | Humanoit, under `src/` |
| --- | --- |
| `solve.ts` | `app/auto-align/solve.js`, `precision/solve/step.js` |
| `outline.ts` | `app/auto-align/silhouette.js`, `drawing.js`, `drawing-contour.js`, `fit-drawing.js`, `drawing-quality.js` |
| `lens.ts` | `app/auto-align/projection.js`, `drawing-camera.js`, `geometry.js` |
| `body.ts` | `app/auto-align/fit-drawing.js`, `drawing-contour.js`, `controls.js`, `contact.js` |
| `portrait.ts` | `app/auto-align/fit-face.js`, `face-outline.js`, `features.js` |
| `brows.ts` | `app/auto-align/brow-trace.js`, `iris-height.js` |

`figure.ts`, `knobs.ts` and the rest of `src/photo` were written for Morphora. No
Humanoit models, textures, presets or artwork are included.

---

MIT License

Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## Anime Pilot

`src/pictureModel/paces.ts` and `src/pictureModel/swing.ts` adapt code from
[Anime Pilot](https://github.com/andrewtdiz/anime-pilot) (commit `acd77b1`), used under the MIT License.

| Morphora (`src/pictureModel`) | Adapted from |
| --- | --- |
| `paces.ts` | `models/gait.ts`, `models/gaits.ts`, `models/poser.ts` |
| `swing.ts` | `src/player/springs.ts` |

Its character, textures and the reference pictures in `prompt/` are not included. The pictures are outside its license.

MIT License

Copyright (c) 2026 Andrew DiZenzo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

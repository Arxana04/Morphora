# Third-party notices

## Humanoit

The realistic look adapts rendering code from [Humanoit](https://github.com/azakhary/humanoit)
(commit `7c9c8984a696cb7cc65d9bc0a5bf421b79cc6da4`), used under the MIT License. Only code was
adapted. Humanoit's models, rigs, textures, baked data, artwork, saved looks and presets are
excluded from its MIT grant and are not part of this repository.

| Morphora | Adapted from |
| --- | --- |
| `packages/material-system/src/humanoit.ts`: skin relief | `src/skin/relief-tile.js` |
| same file: diffusion profile | `src/skin/diffusion.js` |
| same file: iris and vessels | `src/portrait/iris-fibres.js`, `src/portrait/sclera.js` |
| same file: lip creases | `src/portrait/lip-relief.js` |
| same file: twill and loopback cotton | `src/clothing/shader-twill.js`, `src/clothing/night/hoodie-fleece.js` |
| `apps/creator/src/runtime/realistic.ts`: skin lighting, transmission and shadow diffusion | `src/skin/diffusion.js` |
| same file: pore filtering by pixel footprint | `src/skin/micro.js` |
| same file: cornea, soft-box reflection, caustic and tear line | `src/portrait/cornea.js` |
| same file: hair fibre lobes | `src/hair-studio/strand-detail.js` |
| same file: yarn highlight | `src/clothing/shader-glsl.js` |

```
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
```

The skin diffusion weights are the six-Gaussian fit published by Eugene d'Eon and David Luebke in
"Advanced Techniques for Realistic Real-Time Skin Rendering", GPU Gems 3, chapter 14 (2007).

## jiggle-sim

The game-level soft-tissue solver adapts the spring, creep, support and ligament model and its default ratios from
[jiggle-sim](https://github.com/gcnai/jiggle-sim) (commit `0daf9e5d9be542f8fa89701a45d83841b36e59cc`), used under the
MIT License. The frame stepper, the skin field and the volume correction are Morphora's own.

| Morphora | Adapted from |
| --- | --- |
| `packages/mo-engine/src/tissue.ts` | the three-mass model |
| `crates/mo-sim/src/tissue.rs`, and `mo-engine.wasm` built from it | the same model in Rust |

```
MIT License

Copyright (c) 2026 gcnai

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
```

## Mac app

`apps/desktop` is built on [Tauri](https://github.com/tauri-apps/tauri) (MIT or Apache-2.0) and the Rust libraries it uses.
Packaging collects the licence text of every one of them into `LICENCES.txt` inside the app, shown by **Help → Licences**.

Five are under the Mozilla Public License 2.0 and are used unchanged. Their source is at crates.io, under these names:
`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext` and `selectors`.

## Avatar interchange

Morphora reads user-supplied [Charakuru VRM 1.0 outputs](https://github.com/nanocle/Charakuru/blob/main/LICENSE)
and [PuppetLoom portable projects](https://github.com/CheshireMew/PuppetLoom/blob/main/LICENSING.md).
Neither the Charakuru kit (custom source-available terms), PuppetLoom source (AGPL-3.0-or-later),
nor either project's bundled characters, reference art or assets are distributed here.
The rights to the artwork and models remain with their respective owners.

### three-vrm and three-vrm-animation

[Pixiv's VRM libraries](https://github.com/pixiv/three-vrm) load VRM avatars and animations.

```
Copyright (c) 2019-2026 pixiv Inc.

MIT License

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

```

### ag-psd

[ag-psd](https://github.com/Agamnentzar/ag-psd) decodes layered artwork.

```
The MIT License (MIT)

Copyright (c) 2016 Agamnentzar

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



Any image or brush files included in this repository are not covered by this
license and belong to their copyright holders.

```

### pako

PSD decoder dependency.

```
(The MIT License)

Copyright (C) 2014-2017 by Vitaly Puzrin and Andrei Tuputcyn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

```

### base64-js

PSD decoder dependency.

```
The MIT License (MIT)

Copyright (c) 2014 Jameson Little

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

```

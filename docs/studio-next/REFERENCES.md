# References

[Back to the plan](README.md)

Read on 24 and 25 December 2026. Licences come from each repository. Check them again before using any code or weights.

**Use** means the licence allows it, with notices. **Learn** means ideas only, no code. **Avoid** means do not ship.

## The six links supplied

### 1. Image pipeline: [ClaudeCode_UT](https://x.com/ClaudeCode_UT/status/2135938909863657549)

- **Shows:** a drawing turned into a moving 2D character. The editor shows 157 parts, 118,543 vertices and 108 parameters.
- **Read:** the post, its video and the full [linked article](https://note.com/ai_polaris/n/n7d83a61b5219).
- **We take:** seven stages with human approval, about 30 pictures per character, head before body, original pixels kept
  where visible.
- **Limits stated there:** no back view, true profile, body turn or walking.
- **Not checked:** its downloadable kit is shared only through LINE. We did not obtain it, and its sample character may
  not be redistributed or used for AI training. The article uses a Gemini key. The Antigravity route is our design.
- **Goes to:** [Image pipeline](IMAGE_PIPELINE.md), P2.1 to P2.10.

### 2. Live2D: [0xCheshire](https://x.com/0xCheshire/status/2090438939652038711)

- **Shows:** [PuppetLoom](https://github.com/CheshireMew/PuppetLoom), layered art to a desktop puppet with webcam and
  microphone.
- **Licence:** AGPL-3.0 or later. **Learn** only.
- **We take:** one head surface for all face parts, gaze before head, hair with several segments, 13 safety poses,
  automatic limits, saved revisions with evidence.
- **Limits:** accepted by its author on Windows only, and it says it does not equal professional custom rigging.
- **Goes to:** [2D puppets](PUPPET_2D.md), P5.1 to P5.9.

### 3. Images to 3D: [andrew_dizenzo](https://x.com/andrew_dizenzo/status/2136147104963919957)

- **Shows:** a detailed stylised character built by an agent without a paid 3D generator.
- **We take:** capture, make a target from the same camera, compare, fix. Close-ups of the face from several angles.
  A last pass for shadow and contrast.
- **Limits:** one character by a skilled user. The code was published later as
  [Anime Pilot](https://github.com/andrewtdiz/anime-pilot) (MIT). Its reference pictures are not covered by that license.
- **Used:** the computed paces and the springs for hair and cloth, see [Picture models](PICTURE_MODELS.md#movement).
  Its toon lighting and drawn eyes were left out: a picture model already carries the shading and eyes of the picture.
- **Goes to:** [Images to 3D](IMAGE_TO_3D.md#9-the-improvement-loop), P3.13.

### 4. Back physics: [SattyEth](https://x.com/SattyEth/status/2135684369608028252)

- **Shows:** [Soft Lab](https://sndwich.app/soft), interactive soft-tissue contact with pressure, radius and damping.
- **Licence:** closed source, stated by the author. **Learn** from public behaviour only.
- **We take:** few controls, contact that spreads, lighting that reveals a dent. Replies warn that too much ripple looks
  like a water balloon.
- **Goes to:** [Physics](PHYSICS.md#contact), P4.2 and P4.3.

### 5. Chest physics: [RoundtableSpace](https://x.com/RoundtableSpace/status/2136186397438472319)

- **Shows:** a chest-motion simulator with a stress view.
- **Not verified:** the video shows a GitHub icon, but we could not find the exact repository. We studied two public
  projects of the same kind instead:
  - [jiggle-sim](https://github.com/gcnai/jiggle-sim), MIT. **Use.** Three masses, creeping springs, constant volume.
  - [JiggleLab](https://github.com/dubiousvibecoder/JiggleLab), no licence file, some data CC BY-NC-SA. **Learn** only.
- **Goes to:** [Physics](PHYSICS.md), P1.4 to P1.7.

### 6. Leg physics: [liyue_ai](https://x.com/liyue_ai/status/2136131662933316024)

- **Shows:** [Filament](https://play.liyue.io/filament/), stockings that stretch, thin, shine and tear in the browser.
- **Licence:** closed and protected. **Learn** from visible behaviour only. We did not read its protected code.
- **We take:** opacity and shine linked to stretch, tears stored in the garment, better leg and foot shapes first.
- **Goes to:** [Physics](PHYSICS.md#stockings-tights-and-close-fitting-cloth), P4.1, P4.4 and P4.5.

## Agents and image models

| Source | Licence or terms | Decision |
| --- | --- | --- |
| [Antigravity](https://antigravity.google) | Google terms. Headless and tool use allowed, token reuse and proxying not | **Use** through MCP and `agy` |
| [Gemini API image models](https://ai.google.dev/gemini-api/docs/image-generation), [prices](https://ai.google.dev/gemini-api/docs/pricing) | Paid API | **Use** with the user's key |
| [Qwen-Image](https://github.com/QwenLM/Qwen-Image), [Layered](https://github.com/QwenLM/Qwen-Image-Layered) | Apache-2.0 | **Use** after S4 |
| [FLUX.2](https://github.com/black-forest-labs/flux2) | Apache-2.0 repository. Weights vary | Check weights, then S4 |
| [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) | MIT | **Use** |
| [MediaPipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | Already in use |
| [SAM 3](https://github.com/facebookresearch/sam3) | Own licence, gated | User accepts it. Needed by HairDeck |

## Images to 3D

| Source | Licence | Decision |
| --- | --- | --- |
| [AssetFurnace](https://github.com/Bingeljell/image-to-3dlab) | Apache-2.0 | **Use.** First worker to try on Mac |
| [Pixal3D](https://github.com/TencentARC/Pixal3D) | MIT, separate DINOv3 licence | **Use** after S4 |
| [TRELLIS.2](https://github.com/microsoft/TRELLIS.2), [trellis-silicon](https://github.com/sanchez-kim/trellis-silicon) | MIT | **Use** on large Macs |
| [Hunyuan3D-2.1](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1) | Excludes EU, UK and South Korea | **Avoid** |
| [img2threejs](https://github.com/img2threejs/img2threejs) | Apache-2.0 | **Use** for props and its staged checks |
| [Humanoit](https://github.com/azakhary/humanoit) | MIT code, assets excluded | **Use** code. Morphora already adapts parts |
| [HairDeck](https://github.com/hyz317/HairDeck), [paper](https://arxiv.org/abs/2610.40599) | Apache-2.0 | **Use** after S4 |
| [StdGEN](https://github.com/hyz317/StdGEN), [CharacterGen](https://github.com/zjp-shadow/CharacterGen) | Apache-2.0 | Research |
| [TripoSG](https://github.com/VAST-AI-Research/TripoSG) | MIT | Research |
| [Step1X-3D](https://github.com/stepfun-ai/Step1X-3D) | Apache-2.0 | Research |
| [SkinTokens](https://github.com/VAST-AI-Research/SkinTokens), [UniRig](https://github.com/VAST-AI-Research/UniRig) | MIT | Rig imported creatures. Humans keep the Morphora rig |
| [Puppeteer](https://github.com/Seed3D/Puppeteer) | Apache-2.0 | Research |
| [Anny](https://github.com/naver/anny) | Apache-2.0 code. Some optional downloads are non-commercial | **Use** permitted parts |
| [Asuka Create procedural body](https://x.com/asuka__create/status/2135553838740570586) | CC0, as stated in the post. Files not checked | **Learn** first. Adjustable female body without a head, about 145,000 polygons, so it needs a lighter mesh |
| [MHR](https://github.com/facebookresearch/MHR) | Apache-2.0 | Second choice |
| [SAM 3D Body](https://github.com/facebookresearch/sam-3d-body) | Own licence | Optional first estimate |
| [MPFB2](https://github.com/makehumancommunity/mpfb2) | Mixed. Check each part | Learn |
| [AutoRemesher](https://github.com/huxingyi/autoremesher) | MIT | Props |
| [xatlas](https://github.com/jpcy/xatlas), [meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | **Use** |
| [TopoRig](https://arxiv.org/abs/2609.15746), [single-image head topology](https://arxiv.org/abs/2605.04524) | Papers | Fitting ideas |

## Physics

| Source | Licence | Decision |
| --- | --- | --- |
| [three-avbd](https://github.com/sbobyn/three-avbd) | MIT | **Use** for the live cloth trial |
| [webphysics](https://github.com/jure/webphysics) | MIT | Experimental comparison |
| [GalateaSim](https://github.com/Xlucidator/GalateaSim) | None found | **Learn** only |
| [KawaiiPhysics](https://github.com/pafuhana1213/KawaiiPhysics) | MIT | Unreal bone motion |
| [ppf-contact-solver](https://github.com/st-tech/ppf-contact-solver) | Apache-2.0 | Offline reference |
| [Newton](https://github.com/newton-physics/newton), [Warp](https://github.com/NVIDIA/warp) | Apache-2.0 | Offline comparison |

## 2D puppets

| Source | Licence | Decision |
| --- | --- | --- |
| [See-through](https://github.com/shitagaki-lab/see-through), [paper](https://arxiv.org/abs/2602.03749) | Apache-2.0 | **Use** after S4 |
| [See-through for macOS](https://github.com/Shiyukine/See-through-macOS), [second Mac fork](https://github.com/civet/see-through) | Apache-2.0 | Test. The upstream Mac change was closed without merging |
| [Anime2.5DRig](https://github.com/852wa/Anime2.5DRig) | MIT | **Use** |
| [AutoLive2d](https://github.com/Fenglin-Maple/AutoLive2d) | Apache-2.0 | Compare |
| [p2l-runtime](https://github.com/tsunehimatoi/p2l-runtime) | MIT label, origin unclear | **Do not use** after S5 |
| [psd2live](https://github.com/tsunehimatoi/psd2live) | GPL-3.0 app, some MIT modules | MIT modules only |
| [Inochi2D](https://github.com/Inochi2D/inochi2d), [inox2d](https://github.com/Inochi2D/inox2d), [nijigenerate](https://github.com/nijigenerate/nijigenerate) | BSD-2-Clause | **Use** format, test files |
| [Umamo](https://github.com/umamoorg/umamo) | GPL-3.0 | **Learn** only |
| [Mochi2D](https://github.com/waifucave/Mochi2D) | MIT | Hold, because it reads `.moc3` |
| [Live2D licence terms](https://www.live2d.com/en/sdk/license/) | Proprietary | **Avoid** the SDK without an agreement |

## Platform and games

| Source | Licence | Decision |
| --- | --- | --- |
| [wgpu](https://github.com/gfx-rs/wgpu), [Tauri](https://github.com/tauri-apps/tauri) | Apache-2.0 or MIT | **Use** |
| [ort](https://github.com/pykeio/ort), [candle](https://github.com/huggingface/candle), [burn](https://github.com/tracel-ai/burn), [mlx-rs](https://github.com/oxiglade/mlx-rs) | Permissive | Small local models |
| [Bevy](https://github.com/bevyengine/bevy), [egui](https://github.com/emilk/egui) | Apache-2.0 or MIT | Not chosen |
| [three-vrm](https://github.com/pixiv/three-vrm), [UniVRM](https://github.com/vrm-c/UniVRM) | MIT | **Use** |
| [VRM specification](https://github.com/vrm-c/vrm-specification) | See repository | **Use** |
| [Tauri WebGPU discussion](https://github.com/tauri-apps/tauri/issues/6381), [Mac web view report](https://github.com/ArioMoniri/semikap/issues/40) | – | Evidence behind S1 |

## Not verified yet

1. The exact repository behind the RoundtableSpace video.
2. How Soft Lab and Filament work inside. Both are closed.
3. Whether headless Antigravity saves pictures reliably. Its command-line tool was not installed on the machine used.
4. Speed and memory of See-through, Pixal3D and HairDeck on a 16 GB Mac.
5. WebGPU inside a Tauri window on macOS 15 and 26. It works on 27.2.1.
6. The origin of all code in `p2l-runtime`. S5 found enough doubt to leave it out.
7. Whether a separate report is right that Live2D objects to files made outside its tools. We rely only on its official
   terms.
8. Every number marked *target*. None has been measured.

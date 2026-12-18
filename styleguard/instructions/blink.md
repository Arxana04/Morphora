# Facial animation review

A new body should supply named relative POSITION targets `blinkLeft` and `blinkRight` with the same vertex order as the base mesh. Keep the neutral weights at zero. Move lashes with the lids and hold both corners fixed. Use separate targets for squinting. Author anatomical left on the character's left.

Painted faces using Morphora's portrait layout can set the skin mesh or node glTF extras field `blinkAtlas` to `alex`, `anya` (1024 square), or `anyaTall` (1024 × 2048). Use `mat_body_skin` with the portrait in UV0. Verify alignment before using a preset. A different layout requires its own calibrated mask or native targets.

In Creator open **Facial animation**. Disable automatic blinking, compare closure at 0%, 50% and 100%, then test each wink. Capture front, both three-quarter views and both profiles under opposing lights, near and far. Watch for stray highlights, sliding corners, detached lashes and outline drift. Test walking and head rotation at 30, 60 and 120 FPS. Record the model and renderer revisions. Static checks alone cannot certify these visual outcomes.

The exported GLB carries native morphs or the atlas identifier. JavaScript scheduling and painted eyelid shaders require a compatible runtime. For a standalone Three.js reload, instantiate `new FacialAnimation(gltf.scene, '')` from `@character-studio/character-runtime` and call `update(deltaSeconds)` after the body mixer each frame. Assembled characters already expose `instance.face`. Call `dispose()` when unloading a standalone controller. Use `node scripts/blink-review.mjs` from the workspace root for the four reference contact sheets.

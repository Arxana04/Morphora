# Anya v2 illustrated rendering review

The [comparison](comparison.png) shows the original material rendering above Creator’s illustrated pass. Both rows use the same meshes, idle pose, camera, key light, fill light and background. The body, clothing and hair GLBs are unchanged. Creator applies the shading at runtime. Its exported GLBs retain their source materials.

- [Portrait](portrait.png) shows the face and low twin tails from the front, three-quarter and side views.
- [Lighting](lighting.png) uses front, left, right and rear key lights. The fill stays fixed.
- [Wardrobe](wardrobe.png) checks the hoodie with twin tails and the layered bob.
- [Motion](motion.mp4) samples Anya’s idle, walk, run, sprint and jump tracks at 24 frames per second for video delivery. The renderer uses interpolated joint rotations and updates both tail springs continuously.
- [Evidence](review.json) records asset and shader hashes, the V2 rubric, browser frame intervals and draw calls. Timing is from a separate 480 × 768 walk replay without video readback. It does not measure the full editor UI.

Run `node scripts/anya/anime-review.mjs` at the repository root to regenerate the files. Set `FFMPEG` to the encoder path or install the Python package `imageio-ffmpeg`. For a comparison without animation, use `--still`. Run the full review after a shader or asset change to refresh the evidence.

## Review status

Artistic approval is pending. Compare these renders with the V2 rubric in StyleGuard. V1 examples and approvals are excluded. The tee and shorts have an uneven meeting edge, visible in the idle comparison. The shading pass preserves that underlying fit. Motion footage is a visual check and does not certify collision clearance.

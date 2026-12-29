# Avatar workshop and 2D Live

Open **2D Live** on the studio home screen or go to `#/studio/live`. The studio has three work areas for drawing and rigging, 3D avatars and 2D puppets. The workshop saves its own projects in the local browser profile. Export work before clearing site data or moving to another device.

## Make a character

1. For a new drawing, describe an original adult character, add a reference, or do both. **Generate with Antigravity** requests a front view and rigs it automatically. An available installation offers **Connect and generate** on first use. Generation sends the brief and the selected drawing to your signed-in Antigravity account and uses its quota.
2. With a suitable existing drawing, choose **Rig this T-pose locally**. This route needs no account. Use a complete, high-resolution front figure with horizontal arms, visible cuffs, open eyes and clear space around the fingertips and boots. Transparent PNG is ideal. Flat color backgrounds also work. PNG, JPEG and WebP references can be up to 12 MB and 36 megapixels.
3. The worker separates paint, estimates joints and checks the result. The editor opens the character and its greeting and saves a local copy. Inspect **Hands** and **Full** at half speed. The original front drawing is available as a transparent PNG. Return the arm sliders to 65 degrees to check the T-pose on automatic rigs.
4. Save the puppet for editing. Save the take separately for interchange or use the offline HTML viewer to play both. An offline viewer embeds the artwork and any included credit metadata. Share only material you have permission to distribute.

One front view cannot establish hidden hair, palm markings, jewelry or the back of the clothing. The fit estimates occluded paint and uses a shaded hand at each detected wrist. The movement tests check geometry. Review the likeness, eye outlines, shoulders, wrists and hair yourself. If a generation fails the rig check, save the drawing and try a clearer front view. Use a layered PSD for more control.

## Local generation

Use Node 24, the locked pnpm version and a signed-in `agy` CLI for local generation. Run `pnpm install --frozen-lockfile` and `pnpm dev` at the repository root. The website supports local rigging. Antigravity needs the local server or the Mac app.

The dedicated `morphora-live` stdio MCP server exposes one read-only tool, `morphora_live_brief`. The first connection uses `agy mcp add`. Check the registration with `agy mcp list`. A disabled or conflicting registration is left alone. A job lives under `~/.morphora/live` with a random ID and five-minute read lifetime. The helper deletes its working folder on success, error or cancellation. Antigravity manages its own account history and generated files. Studio sheet approvals and unrelated MCP tools are separate.

Generation and direct project export require loopback, same-origin browser requests. The Mac app calls the bundled helper through a fixed set of native commands. It uses local Node, including the user installation under `~/.local/share/morphora/runtime/bin/node`. The app and local server do not need browser automation or a public tunnel.

Local developers can place their own relaxed, articulated models under `.morphora/live-examples` as `Name.mopuppet`. Only loopback previews serve these. To include them deliberately in a private Mac bundle, run `MORPHORA_INCLUDE_LIVE_EXAMPLES=1 node scripts/mac-app.mjs` after building at the root URL. The public build excludes the sample library.

## Interchange

| File | What the workshop transfers |
| --- | --- |
| Morphora puppet | Layer meshes, textures, optional hand attachments and channel bindings. Earlier puppets without attachments keep their painted hands. |
| [Charakuru](https://github.com/nanocle/Charakuru) | Select the adopted front view or source image from a Charakuru 2 version 5 stored .charakit project. The importer verifies the archive and image digest. VRM files use the 3D avatar tab. The kit, donor assets and its skills stay outside Morphora. |
| VRM 1.0 and VRMA | Review the skeleton, expressions and metadata, edit poses, save colors or animation and bake a front puppet. Receiver support depends on the original bones, expression bindings and materials. Preserve the author's terms. |
| PSD and [PuppetLoom](https://github.com/CheshireMew/PuppetLoom) | Import supported raster layers or an unpacked project. Export layered artwork, expressions and a timed input session. Interchange projects may bind fewer channels. |
| Cubism via an optional external exporter | PuppetLoom builds a separate rig from the art and verifies the exported model. Only mapped parameter curves are translated. Check the result in your target editor or player. For the articulated greeting use the Morphora viewer. |

The greeting runs continuously in time. The generated timeline samples it at 60 Hz. Shoulder lift, elbow flexion, forearm depth, wrist rotation and five finger chains have separate timing. A cuff attachment follows the deformed triangle under the wrist. Waving during another action blends from the displayed pose. VRM uses anatomical sides, so a hand on screen right is the character's left hand.

## Optional PuppetLoom toolchain

Install PuppetLoom separately according to its documentation and terms. Put the built CLI at `~/.local/share/morphora/PuppetLoom/apps/cli/dist/index.js` or set `MORPHORA_PUPPETLOOM_CLI` to its absolute path before starting the server. A configured external Cubism exporter enables the extra option. Neither toolchain is bundled with the website. Check the terms of your tools, source art and model before distributing anything.

The project export button sends the same kit the user can download to the local helper. For a reproducible command-line build, extract the kit and specify a fresh output directory.

```sh
pnpm puppetloom:build --cli /path/to/PuppetLoom/apps/cli/dist/index.js --input ./kit --output ./result
```

Append `--cubism` to also run the configured Cubism exporter. Review its reports and the model in the receiving application. Keep the original puppet, layered artwork and take.

## Verification

Run `pnpm check`, `pnpm build`, then `pnpm test:e2e`. The live tests use a synthetic drawing and a stub transport so CI cannot spend generation quota. They cover the local route, one-submit generation, playback, cuff continuity, independent finger tracks, interrupted waves, VRM transfer, the restricted MCP job and cleanup. The avatar tests export and reopen both studio bodies. Provider availability and visual quality require a separate local check.

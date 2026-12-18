# Mesh Sculpt

The current workspace has a separate, uncommitted Mesh Sculpt implementation. This branch leaves that implementation and its garment bridge untouched. The inspector reads the evaluated bind buffer, regardless of whether an editor session is available. It compares against the original geometry with the same current sliders. A changed bind buffer invalidates the sculpt and collision revisions and requires review.

For editor owners, the optional typed port forwards existing history operations. Create a bridge per session before the first edit.

```ts
const bridge = new SculptBridge(session, (event, state) => {
  scheduler.cancel()
  invalidateDependentFits(revision(state).shape)
})
const capture = bridge.capture('committed')
const profile = analyze(capture.state, true)
```

Call capture once after each accepted stroke. Use `bridge.undo()`, `redo()` or `reset()` to dispatch through the editor. The bridge verifies asset ID, version, session topology, original reference, sparse indices, weights and the actual edited buffer within 2 µm. It supports one editable primitive. The editor already applies local displacements before relative morph accumulation and linear skinning. Applying its layers a second time would double the edit. Structural corrections require another verified rest capture. A changed preset or incompatible reference rejects capture. Reopen on a verified base before transferring edits.

The independent `SculptHistory` contract accepts ordered sparse layers in evaluated rest metres. Every layer carries the reference shape, asset revision and topology. It always recomposes from the base. Region reset removes entire matching layers, so split mixed edits into separate layers if independent resets are required. The provisional callback is for local display. Do not certify it or run a full audit during dragging.

Tests exercise four reversible bind edits on both V2 bodies. A separate local check against the in-progress Alex Grab session verified capture, undo, redo and full reset. That editor is absent from the integration branch. Automatic stroke subscriptions, in-panel history buttons, cross-preset transport, live structural corrections and full user-interface verification remain open. No private edits are uploaded.

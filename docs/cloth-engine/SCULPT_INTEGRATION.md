# Mesh Sculpt

Press **Shift+S** in development. The inspector runs a full cloth analysis after each committed geometry revision. During dragging, measurements are marked pending. The result shows baseline and current millimetres, changes, contact count, collision sign reliability and readiness. The history controls act on the same session as the viewport. Apply validates the edit locally. Exit and use **Shift+A → Cloth** to compare the applied shape, see layer metadata under Body inputs, view displacement or export a profile.

The editable primitive is isolated from the template. Its original index sequence drives analysis even when the render copy has masked faces. The brush picker uses Three's skinned vertex positions. Deltas stay in bind coordinates. The adapter evaluates current body morphs once and uses the adjusted rest skeleton independently of test poses. Committed joint offsets rebuild inverse binds relative to the original bind matrices. Original captures keep the source palette.

For editor owners, the optional typed port forwards existing history operations. Create a bridge per session before the first edit.

```ts
const bridge = new SculptBridge(session, (event, state) => {
  scheduler.cancel()
  invalidateDependentFits(revision(state).shape)
})
const capture = bridge.capture('committed')
const profile = analyze(capture.state, true)
```

Call capture once after each accepted stroke. Use `bridge.undo()`, `redo()` or `reset()` to dispatch through the editor. The bridge verifies asset ID, version, session topology, original reference, sparse indices, weights and the actual edited buffer at Float32 precision. It supports one editable primitive. The editor already applies local displacements before relative morph accumulation and linear skinning. Applying its layers a second time would double the edit. The per-instance rig override is released when the snapshot is cleared. A changed preset or incompatible reference rejects capture. Reopen on a verified base before transferring edits.

The independent `SculptHistory` contract accepts ordered sparse layers in evaluated rest metres. Every layer carries the reference shape, asset revision and topology. It always recomposes from the base. Region reset removes entire matching layers, so split mixed edits into separate layers if independent resets are required. The provisional callback is for local display. Do not certify it or run a full audit during dragging.

The browser test changes shoulder width, checks undo and redo, resets, undoes the reset, applies the result and checks the shape fingerprint in Anatomy View. The V2 tests also exercise waist edits, joint rebinding, exact repeated replay, changed presets and stale validation. See the two local anatomy reports for before and after measurements.

Applied snapshots require the same body revision, preset, topology, morph state and original rig reference. Older records lacking the reference stay in storage and cannot be applied automatically. Cross-body transfer and multi-primitive editing are unsupported. The generic analyzer can still inspect declared multipart surfaces. Saved edits remain local. Publication requires independent review of the edited geometry.

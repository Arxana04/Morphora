# @morphora/engine

ESM character runtime for a Three.js game. Supply your own exported GLB. There is no default content or renderer. Install the local build in the game directory.

```sh
npm install three@0.187.0 ./morphora-engine-0.1.0.tgz
npm install -D @types/three@0.187.0
```

```ts
import { Scene } from 'three';
import { MorphoraEngine } from '@morphora/engine';

const scene = new Scene();
const engine = new MorphoraEngine({scene, assetBaseUrl:'https://game.example/characters/'});

export async function start(sha256: string) {
  const hero = await engine.loadCharacter({id:'player', source:'hero.glb', sha256});
  hero.setPosition(0, 0, 0);
  hero.setRotation(0, Math.PI, 0);
  if (hero.animations.includes('Walk_Forward'))
    hero.playAnimation('Walk_Forward', {loop:true, fadeDuration:0.2});
  return hero;
}

// Call before rendering in the game's existing loop.
export function update(seconds: number) { engine.update(seconds); }
export function leave() { engine.dispose(); }
```

Use a trusted lowercase SHA-256 for URL loads. HTTPS only, no redirects, credentials, escaped paths or traversal. For a file picker or local game bundle pass a Blob, Uint8Array, ArrayBuffer or {manifest, glb} as source instead. A self-declared digest verifies consistency only. Enforce publication rights and approval in your host catalog. Review exports remain review material.

For lazy resolution use engine.register({id, version:'2.0.0', type:'character', source, sha256, rigVersion:'humanoid_v1', dependencies:['expected_body_id']}) and await engine.loadCharacter({id, version:'2.0.0'}). Versions are exact catalog keys. Optional dependencies are IDs required inside the GLB. No external dependency resolution. The SDK checks binary limits, PNG dimensions, glTF, embedded bindings, manifest agreement and supported rig metadata before attachment. Legacy self-contained skinned GLBs lack portable guarantees. Require rigVersion when those guarantees matter.

Each load returns an independent handle. Its object3D is the game transform. Use getBone and getSocket for local bindings. The game supplies world motion. Declared root translation tracks are unavailable for playback. Nonidentity animated scale is unsupported. Keep immutable geometry, textures, clips and inverse binds read-only. Instances own their skeletons, materials, morph weights and mixer. Reuse a pinned URL or the identical immutable source object for request coalescing. Registered source bytes stay referenced until engine disposal.

Use animations, animationDuration(name), playAnimation(name, {loop:false}), pause(), resume(), setAnimationSpeed(multiplier), stopAnimation(name?), resetPose() and onFinished(callback). The latter returns an unsubscribe function. One-shots hold the last pose. Reset restores rest transforms and current customization. Delta time is seconds. Pose blending applies to embedded compatible clips only.

Read capabilities before blink(), setMorph(name, value) or setSecondaryMotion(true, windVector). A blink starts the existing lid controller. Hair simulation is opt-in, samples the supplied world-space Vector3 and releases mutable surfaces when disabled. Atlas blinking needs a recognized blinkAtlas and mapped skin material, or named eyelid morphs. Hair requires a hairAnimation profile and movable geometry. No universal expression, speech, cloth fitting, twin-tail Studio driver or anime postprocessing is implied.

EngineError codes are INVALID, UNAVAILABLE, LOAD and DISPOSED. Failed loads can be retried. Dispose each handle when removed. The last lease releases the template. Engine disposal aborts network fetches, discards late decodes and detaches characters. It leaves host resources intact. diagnostics() reports instances, controllers, cached templates, pending templates, references and encoded source bytes. These bytes do not measure GPU memory.

## StudioEffects

Every loaded character uses the same composite shader as Morphora Studio. The engine applies ink outlines, material-specific cel shading, portrait protection and hair highlights automatically. The host supplies a Three.js WebGLRenderer and its normal lights. Outline width follows the active viewport. No screen pass or editor is required. The handle contains an ink group beside the model, so traverse the model child for mesh statistics. Disposal releases the outline shaders. Generic GLB viewers still display standard glTF materials.

## Facial expressions

Read `character.expressions` for preset IDs. The list is empty on rigs without recognized eyelid controls. A preset drives only the channels available on the loaded character. A blink-only model still needs mouth and brow targets to show a smile or frown.

```ts
character.setExpression('relaxed')
character.setExpression('confidentSmile', 0.8, 0.22)
character.blink('left')
```

Intensity ranges from zero to one. Duration is in seconds and defaults to immediate application. Advance transitions with the usual engine update. Selecting another preset starts from the current blend. Use `setExpression('neutral')` to clear the face while keeping body playback.

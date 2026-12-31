import { illustrate } from '../src/runtime/anime';
import { newStudioConfig } from '../src/store/newStudioConfig';
import * as T from 'three';
import { getCreatorRuntime } from '../src/runtime/runtimeBridge';
import { motionFor } from '../src/runtime/alexMotion';
import { Morphora } from '@character-studio/character-runtime';
import { exportCharacterGlb } from '@character-studio/character-exporter';
import { createDefaultCharacterConfig, migrateFemaleBodyV1ToV2 } from '@character-studio/shared-types';
import { upperFitDrivers, applyPoseCorrectives } from '@character-studio/character-assembler';

export async function run(gender: 'male' | 'female', capture = false) {
  const review = capture
    ? (await import('../../../examples/threejs-engine-consumer/views')).reviewer()
    : undefined;
  const rt = await getCreatorRuntime();
  const config =
    gender === 'male'
      ? newStudioConfig('male')
      : migrateFemaleBodyV1ToV2(createDefaultCharacterConfig('female')).config;
  if (
    gender === 'male' &&
    (config.body.assetId !== 'body_male_alex_v2' ||
      config.body.assetVersion !== '2.0.0' ||
      config.appearance.alexEyes !== 'composed')
  )
    throw Error('Engine verification requires the current Studio Alex v2 preset');
  if (gender === 'female') config.slots.hair = { assetId: 'anya_low_twins', assetVersion: '1.0.0' };
  const exerciseSculpt = !capture || gender === 'female';
  if (exerciseSculpt) {
    config.body.morphs.bodyMass = 0.18;
    config.body.proportions.armProportion = 1.02;
  }
  const original = await rt.spawn({ config });
  const motion = await motionFor(original.dependencies().find((a) => a.slot === 'body')!);
  const source = original.object3D;
  function meshes(root: T.Object3D) {
    const list: T.Mesh[] = [];
    root.traverseVisible((m) => {
      if (m instanceof T.Mesh) list.push(m);
    });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }
  function assert(ok: unknown, where: string): asserts ok {
    if (!ok) throw Error(where);
  }
  const body = meshes(source).find((m) => m instanceof T.SkinnedMesh && m.name.endsWith('Body'))!;
  const base = original.dependencies().find((a) => a.slot === 'body')!;
  const pos = body.geometry.getAttribute('position');
  // Exercise a nonzero, already evaluated displacement on an isolated copy.
  body.geometry = body.geometry.clone();
  if (exerciseSculpt) body.geometry.getAttribute('position').setX(0, pos.getX(0) + 0.001);
  const sculpt = {
    version: 1 as const,
    base: base.sha256,
    topology: base.topology,
    vertexCount: pos.count,
    deltas: [[0, [0.001, 0, 0]]] as [number, [number, number, number]][],
    landmarks: {},
    fittingReferences: [],
    collisionRevision: null,
  };
  function frame(root: T.Object3D) {
    root.updateMatrixWorld(true);
    const point = new T.Vector3(),
      bounds = new T.Box3();
    const parts = meshes(root).map((m) => {
      if (m instanceof T.SkinnedMesh) applyPoseCorrectives(m);
      const coords = new Float32Array(m.geometry.getAttribute('position').count * 3);
      for (let i = 0; i < coords.length / 3; i++) {
        m.getVertexPosition(i, point).applyMatrix4(m.matrixWorld);
        bounds.expandByPoint(point);
        point.toArray(coords, i * 3);
      }
      return { name: m.name, coords, morphs: [...(m.morphTargetInfluences ?? [])] };
    });
    return { parts, bounds };
  }
  function inventory(root: T.Object3D) {
    const bones: string[] = [];
    root.traverse((n) => {
      if (n instanceof T.Bone)
        bones.push(n.name + '@' + (n.parent instanceof T.Bone ? n.parent.name : 'root'));
    });
    const parts = meshes(root).map((m) => {
      const g = m.geometry;
      const attributes = Object.fromEntries(
        Object.keys(g.attributes)
          .sort()
          .map((k) => {
            const a = g.getAttribute(k),
              w = g.getAttribute('skinWeight');
            return [k, Array.from(a.array, (v, i) => (k === 'skinIndex' && w.array[i] === 0 ? 0 : v))];
          }),
      );
      return {
        name: m.name,
        indices: Array.from(g.index!.array),
        attributes,
        targets: Object.keys(m.morphTargetDictionary ?? {}),
        morphs: g.morphAttributes.position?.map((t) => Array.from(t.array)),
        bind:
          m instanceof T.SkinnedMesh
            ? m.skeleton.boneInverses.map((mat) =>
                mat.clone().multiply(m.bindMatrix).elements.map(Math.fround),
              )
            : [],
        materials: [m.material].flat().map((mat) => {
          const tex = (mat as T.MeshStandardMaterial).map;
          if (!tex) return [mat.name];
          assert(
            tex.image instanceof ImageBitmap ||
              tex.image instanceof HTMLImageElement ||
              tex.image instanceof HTMLCanvasElement,
            'Decoded texture',
          );
          const c = document.createElement('canvas');
          c.width = tex.image.width;
          c.height = tex.image.height;
          c.getContext('2d')!.drawImage(tex.image, 0, 0);
          return [mat.name, c.toDataURL()];
        }),
      };
    });
    return { bones: bones.sort(), parts };
  }
  const heap = () =>
    (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  const mixer = new T.AnimationMixer(source),
    fit = upperFitDrivers(source);
  const clips = motion?.clips ?? original.animations;
  const fractions = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
  const samples = new Map<string, ReturnType<typeof frame>>();
  const before = inventory(source);
  samples.set('rest', frame(source));
  function captureStudio(pose?: string) {
    if (!review) return;
    const mount = new T.Group();
    const parent = source.parent;
    mount.add(source);
    const effects = illustrate(source, mount);
    try {
      effects.update(1024, 1024, 0);
      review.capture(mount, pose);
    } finally {
      effects.dispose();
      source.removeFromParent();
      parent?.add(source);
    }
  }
  captureStudio();
  for (const clip of clips) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const f of fractions) {
      mixer.setTime(f * clip.duration);
      fit();
      samples.set(clip.name + '@' + f, frame(source));
      if (clip.name === 'Walk_Forward' && (f === 0.25 || f === 0.75)) captureStudio('walk' + f);
    }
  }
  mixer.stopAllAction();
  if (clips.length) mixer.clipAction(clips[0]!).reset().play();
  mixer.setTime(0.23);
  fit();
  original.setWireframe(true);
  const helper = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  helper.userData.editorOnly = true;
  source.add(helper);
  const frozen = frame(source);
  const t = performance.now();
  const result = await exportCharacterGlb(original, { motion, sculpt: exerciseSculpt ? sculpt : undefined });
  const exportMs = performance.now() - t;
  async function rejects(operation: Promise<unknown>, message: string) {
    try {
      await operation;
    } catch (error) {
      if (String(error).includes(message)) return;
      throw error;
    }
    throw Error('Expected rejection: ' + message);
  }
  await rejects(exportCharacterGlb(original, { mode: 'production' }), 'StyleGuard');
  await rejects(exportCharacterGlb(original, { sculpt: { ...sculpt, topology: 'changed' } }), 'topology');
  const tampered = result.buffer.slice(0);
  new Uint8Array(tampered)[100] = 0;
  await rejects(Morphora.load({ manifest: result.manifest, glb: tampered }), 'hash mismatch');
  const after = frame(source);
  assert(
    after.parts.every((part, i) => part.coords.every((v, j) => v === frozen.parts[i]!.coords[j])),
    'Live scene changed',
  );
  assert(
    [body.material].flat().every((m) => 'wireframe' in m && m.wireframe),
    'Live wireframe lost',
  );
  helper.removeFromParent();
  helper.geometry.dispose();
  helper.material.dispose();
  mixer.stopAllAction();
  mixer.uncacheRoot(source);
  body.geometry.dispose();
  original.dispose();
  rt.disposeUnusedAssets();
  const start = performance.now(),
    initialHeap = heap();
  const actor = await Morphora.load({ glb: result.buffer, manifest: result.manifest });
  const loadMs = performance.now() - start,
    loadedHeap = heap();
  const issues = actor.validationReport.issues;
  assert(!issues.numErrors && !issues.numWarnings, 'Khronos findings ' + JSON.stringify(issues));
  const reloaded = inventory(actor.object3D);
  assert(before.bones.join() === reloaded.bones.join(), 'Joint hierarchy');
  assert(before.parts.length === reloaded.parts.length, 'Part count');
  for (const [i, part] of before.parts.entries()) {
    const other = reloaded.parts[i]!;
    for (const k of Object.keys(part) as (keyof typeof part)[]) {
      if (k === 'attributes') {
        for (const [key, values] of Object.entries(part.attributes)) {
          const dst = other.attributes[key]!;
          assert(
            dst && values.length === dst.length && values.every((v, j) => Math.abs(v - dst[j]!) < 1e-6),
            part.name + ' attribute ' + key,
          );
        }
      } else assert(JSON.stringify(part[k]) === JSON.stringify(other[k]), part.name + ' differs in ' + k);
    }
  }
  review?.dispose();
  const peak: Record<string, number> = {};
  let heightMm = 0,
    groundMm = 0,
    morph = 0;
  function compare(key: string) {
    const a = samples.get(key)!,
      b = frame(actor.object3D);
    heightMm = Math.max(
      heightMm,
      Math.abs(a.bounds.getSize(new T.Vector3()).y - b.bounds.getSize(new T.Vector3()).y) * 1000,
    );
    groundMm = Math.max(groundMm, Math.abs(a.bounds.min.y - b.bounds.min.y) * 1000);
    for (const [i, part] of a.parts.entries()) {
      const other = b.parts[i]!,
        label = key.split('@')[0] + '/' + part.name;
      let delta = 0;
      for (let j = 0; j < part.coords.length; j += 3) {
        const diff = (k: number) => part.coords[k]! - other.coords[k]!;
        delta = Math.max(delta, Math.hypot(diff(j), diff(j + 1), diff(j + 2)) * 1000);
      }
      for (const [j, v] of part.morphs.entries()) morph = Math.max(morph, Math.abs(v - other.morphs[j]!));
      peak[label] = Math.max(peak[label] ?? 0, delta);
      assert(delta <= (key === 'rest' ? 0.1 : 0.5), key + ' ' + part.name + ' displacement mm ' + delta);
    }
  }
  compare('rest');
  for (const clip of clips) {
    actor.play(clip.name);
    const a = actor.mixer
      .clipAction(actor.animations.find((c) => c.name === clip.name)!)
      .setLoop(T.LoopOnce, 1);
    a.clampWhenFinished = true;
    for (const f of fractions) {
      actor.mixer.setTime(f * clip.duration);
      actor.update(0);
      compare(clip.name + '@' + f);
    }
  }
  assert(
    heightMm <= 0.5 && groundMm <= 0.5 && morph <= 0.0001,
    'Height, floor or morph mismatch ' + [heightMm, groundMm, morph],
  );
  actor.resetPose();
  const twin = await Morphora.load(new File([result.buffer], 'copy.glb'));
  assert(twin.skeleton !== actor.skeleton && twin.mixer !== actor.mixer, 'Shared state');
  twin.setMorph('bodyMass', 0.4);
  assert(actor.getMorph('bodyMass') !== 0.4, 'Shared morph');
  let disposed = 0;
  for (const m of actor.meshes) m.geometry.addEventListener('dispose', () => disposed++);
  const t0 = performance.now();
  for (let i = 0; i < 240; i++) actor.update(1 / 60);
  const updateMs = (performance.now() - t0) / 240;
  actor.dispose();
  actor.dispose();
  assert(disposed === actor.meshes.length, 'Resource disposal');
  twin.update(0.1);
  twin.dispose();
  const read = new FileReader();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    read.onerror = reject;
    read.onload = () => resolve(String(read.result));
    read.readAsDataURL(new Blob([result.buffer]));
  });
  return {
    dataUrl,
    manifest: result.manifest,
    gender,
    assets: result.manifest.character.assets,
    clips: clips.map((c) => c.name),
    fractions,
    parts: reloaded.parts.map((p) => ({
      name: p.name,
      vertices: p.attributes.position!.length / 3,
      attributes: Object.keys(p.attributes),
    })),
    bones: before.bones.length,
    peakMm: peak,
    heightMm,
    groundMm,
    morph,
    bytes: result.byteLength,
    exportMs,
    loadMs,
    updateMs,
    initialHeap,
    loadedHeap,
    frames: review?.frames,
    disposed,
    report: actor.validationReport,
  };
}

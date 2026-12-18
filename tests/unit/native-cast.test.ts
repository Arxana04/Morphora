import fs from 'node:fs';
import path from 'node:path';
import { it, expect } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { garmentProbe } from '@character-studio/cloth-engine';
import { AnimationMixer, SkinnedMesh, Vector3 } from 'three';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import { validateHumanoidRig } from '@character-studio/rigging';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { prepareReference, referenceVersion } from '../../apps/creator/src/animeModels/referenceExport';
import { exportPart } from '../../apps/creator/src/animeModels/partExport';
import { NativeLoader, registerCast } from '../../apps/creator/src/animeModels/native';
import {
  nativeId,
  castNames,
  outfit,
  profiles,
  version,
} from '../../apps/creator/src/animeModels/nativeProfiles';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { SculptSession, applySculptSnapshotToInstance } from '../../apps/creator/src/mesh-sculpt';

const registry = registerCast(
  withAlexPreview(new AssetRegistry(JSON.parse(fs.readFileSync('assets/registry.json', 'utf8')))),
);
const brush = {
  radius: 0.04,
  strength: 0.55,
  falloff: 'smooth',
  hardness: 0.25,
  spacing: 0.15,
  pressureSensitivity: false,
  inverted: false,
  frontFacingOnly: false,
  connectedOnly: true,
  axisConstraint: 'free',
  precisionMode: false,
} as const;
const symmetry = { enabled: true, toleranceMm: 8, centerlineLock: true, centerlineThresholdMm: 2 };

it.each(castNames)(
  'reconstructs, sculpts and round-trips %s',
  async (name) => {
    const loader = new NativeLoader({
      fetchImpl: async (input) => {
        const file = String(input)
          .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
          .replace(/^\//, '');
        return new Response(fs.readFileSync(file));
      },
    });
    const config = createDefaultCharacterConfig(profiles[name].gender);
    config.name = name;
    config.body.assetId = nativeId(name);
    config.body.assetVersion = version;
    config.body.height = Number((1.795 * profiles[name].size).toFixed(3));
    config.appearance.skinTone = profiles[name].skin;
    Object.assign(config.slots, outfit(name));
    const instance = await spawnCharacter({ config, registry, loader });
    try {
      const rig = validateHumanoidRig(instance.object3D);
      expect(rig.errors).toEqual([]);
      expect(rig.allBones).toHaveLength(62);
      const body = instance.object3D.getObjectByName(name + 'Body') as SkinnedMesh;
      const weights = body.geometry.getAttribute('skinWeight');
      let blended = 0;
      for (let i = 0; i < weights.count; i++) {
        const w = [0, 1, 2, 3].map((c) => weights.getComponent(i, c));
        if (w.filter((k) => k > 0).length > 1) blended++;
        if (Math.abs(w.reduce((s, k) => s + k, 0) - 1) > 1e-5) throw Error('Unnormalized vertex ' + i);
      }
      expect(blended).toBeGreaterThan(1000);
      const edges = new Map<string, number>();
      const idx = body.geometry.index!;
      for (let i = 0; i < idx.count; i += 3)
        for (let j = 0; j < 3; j++) {
          const a = idx.getX(i + j),
            b = idx.getX(i + ((j + 1) % 3));
          const key = Math.min(a, b) + '/' + Math.max(a, b);
          edges.set(key, 1 + (edges.get(key) ?? 0));
        }
      expect([...edges.values()].filter((n) => n !== 2)).toHaveLength(0);
      expect(instance.object3D.getObjectByName(name + '_shirt')?.type).toBe('SkinnedMesh');
      const shirt = instance.object3D.getObjectByName(name + '_shirt') as SkinnedMesh;
      expect(shirt.morphTargetDictionary).toEqual(body.morphTargetDictionary);
      const { buffer } = await exportCharacterGlb(instance);
      const report = await validateExportedGlb(buffer);
      expect(report.errors).toEqual([]);
      expect(report.boneCount).toBe(62);
      const reference = await prepareReference(
        instance,
        async (url) => new Uint8Array(fs.readFileSync(url.slice(1))).buffer,
      );
      const neutral = await reference();
      expect((await validateExportedGlb(neutral)).boneCount).toBe(62);
      const length = new DataView(neutral).getUint32(12, true);
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(neutral, 20, length)));
      const nodes = json.nodes.filter((n: { mesh?: number }) => n.mesh !== undefined);
      expect(nodes.every((n: { skin?: number }) => n.skin !== undefined)).toBe(true);
      expect(nodes.map((n: { name: string }) => n.name)).not.toContain('AlexBody_Hair');
      if (process.env.NATIVE_CAST_DIR) {
        const dir = process.env.NATIVE_CAST_DIR;
        const parts = path.join(dir, 'parts');
        fs.mkdirSync(parts, { recursive: true });
        const ids = new Set<string>();
        instance.object3D.traverse((node) => {
          if (node.userData.nativeId) ids.add(node.userData.nativeId);
        });
        for (const id of ids) {
          await exportPart(instance, id);
          const part = await reference(id);
          fs.writeFileSync(path.join(parts, id + '.glb'), new Uint8Array(part));
          const kind = id.split('_').at(-1)!;
          const category =
            (
              {
                upperClothing: 'upper-clothing',
                lowerClothing: 'lower-clothing',
                body: 'body',
                hair: 'hair',
                footwear: 'footwear',
              } as Record<string, string>
            )[kind] ?? 'accessory';
          fs.writeFileSync(
            path.join(parts, id + '.json'),
            JSON.stringify({
              schemaVersion: 1,
              id,
              name: name + ' ' + kind,
              category,
              version: referenceVersion,
              bodyTypes: [config.body.preset],
              skeleton: 'humanoid_v1',
              sockets: [],
              materialProfile: category === 'hair' ? 'hair' : category === 'body' ? 'mixed' : 'fabric',
              physicsProfile: 'none',
              ...(category === 'body'
                ? { materialProfiles: { mat_body_skin: 'skin', [name + '_face']: 'skin' } }
                : {}),
              requiredMorphs:
                category === 'body' || category.includes('clothing')
                  ? Object.keys(body.morphTargetDictionary!)
                  : [],
              contributor: 'Morphora reconstruction',
              source: 'Morphora v2 and JayDev-27/anime-world',
              license: 'Experimental composite. MIT procedural code. Franchise rights unverified.',
            }),
          );
        }
        fs.writeFileSync(path.join(dir, name + '.glb'), new Uint8Array(neutral));
        fs.writeFileSync(
          path.join(dir, name + '.json'),
          JSON.stringify(
            {
              schemaVersion: 1,
              id: nativeId(name),
              name,
              category: 'body',
              version: referenceVersion,
              bodyTypes: [config.body.preset],
              skeleton: 'humanoid_v1',
              sockets: [],
              materialProfile: 'mixed',
              materialProfiles: {
                mat_body_skin: 'skin',
                [name + '_face']: 'skin',
                [name + '_hair']: 'hair',
                [name + '_upper']: 'fabric',
                [name + '_lower']: 'fabric',
                [name + '_shoes']: 'leather',
                [name + '_mask']: 'fabric',
                [name + '_protector']: 'fabric',
              },
              physicsProfile: 'none',
              requiredMorphs: Object.keys(body.morphTargetDictionary!),
              contributor: 'Morphora reconstruction',
              source: 'Morphora v2 and JayDev-27/anime-world',
              license: 'Experimental composite. MIT procedural code. Franchise rights unverified.',
            },
            null,
            2,
          ),
        );
      }
      const portrait = instance.object3D.getObjectByName(name + '_face') as SkinnedMesh;
      const coords = (mesh: SkinnedMesh) => mesh.geometry.getAttribute('position').array.slice();
      const originalFace = coords(portrait);
      const faceNormals = portrait.geometry.getAttribute('normal').array.slice();
      const originalTop = coords(shirt);
      const session = new SculptSession(instance);
      session.setAnatomicalParam('headWidth', 10, true);
      const widened = coords(portrait);
      expect(widened.some((v, i) => v !== originalFace[i])).toBe(true);
      expect(session.undo()).toBe(true);
      expect(coords(portrait).every((v, i) => v === originalFace[i])).toBe(true);
      expect(faceNormals.every((v, i) => v === portrait.geometry.getAttribute('normal').array[i])).toBe(true);
      expect(session.redo()).toBe(true);
      expect(coords(portrait).every((v, i) => v === widened[i])).toBe(true);
      const pos = session.geometry.computeWorldSpacePositions();
      for (const region of ['LeftUpperArm', 'Spine'] as const) {
        const target = instance.boneMap[region]!.getWorldPosition(new Vector3());
        let distance = Infinity,
          seed = 0;
        for (let i = 0; i < pos.length; i += 3) {
          const d = target.distanceToSquared(new Vector3().fromArray(pos, i));
          if (d < distance) {
            seed = i / 3;
            distance = d;
          }
        }
        const hit = new Vector3().fromArray(pos, 3 * seed),
          normal = new Vector3(0, 0, 1),
          delta = new Vector3(0.004, 0, 0);
        expect(session.beginBrushStroke('grab', hit, normal, seed, brush)).toBe(true);
        expect(
          session.stepBrushStroke(
            hit.clone().add(delta),
            normal,
            seed,
            delta,
            new Vector3(0, 0, -1),
            1,
            brush,
            symmetry,
            'original',
          ).length,
        ).toBeGreaterThan(0);
        expect(session.endBrushStroke()).toBe(true);
        expect(session.undo()).toBe(true);
        expect(session.redo()).toBe(true);
      }
      const fitted = coords(shirt);
      expect(fitted.some((v, i) => v !== originalTop[i])).toBe(true);
      const snapshot = session.buildAppliedSnapshot();
      const before = session.geometry.resolvedBindPositions.slice();
      session.dispose(true);
      expect(coords(shirt).every((v, i) => v === originalTop[i])).toBe(true);
      expect(coords(portrait).every((v, i) => v === originalFace[i])).toBe(true);
      expect(applySculptSnapshotToInstance(instance, snapshot)).toBe(true);
      expect(body.geometry.getAttribute('position').array).toEqual(before);
      expect(coords(shirt).every((v, i) => v === fitted[i])).toBe(true);
      expect(coords(portrait).every((v, i) => v === widened[i])).toBe(true);
      if (process.env.POSE_REPORT) {
        const bytes = new Uint8Array(fs.readFileSync('review/alex-v2/creator-dev/Alex-motion.glb'));
        const { animations } = await new GLTFLoader().parseAsync(bytes.buffer, '');
        const mixer = new AnimationMixer(instance.object3D);
        const point = new Vector3();
        const posed = (mesh: SkinnedMesh) => {
          const g = mesh.geometry.clone();
          const p = g.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
            if (!Number.isFinite(point.lengthSq())) throw Error('Invalid pose ' + mesh.name);
            p.setXYZ(i,point.x,point.y,point.z);
          }
          return g;
        };
        expect(animations.length).toBe(5);
        for (const clip of animations) {
          mixer.clipAction(clip).play();
          mixer.setTime(clip.duration * .5);
          instance.object3D.updateMatrixWorld(true);
          const skin = posed(body), top = posed(shirt);
          const result = garmentProbe(skin)(top);
          fs.appendFileSync(process.env.POSE_REPORT, JSON.stringify({ name, clip:clip.name, ...result })+'\n');
          skin.dispose();
          top.dispose();
          mixer.stopAllAction();
        }
      }
    } finally {
      instance.dispose();
      loader.disposeAll();
    }
  },
  60000,
);

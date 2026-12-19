import * as T from 'three';
import { expect, it } from 'vitest';
import { illustrate } from '../../apps/creator/src/runtime/anime';
import { DebugMaterialManager } from '../../apps/creator/src/anatomy/DebugMaterialManager';
import {
  captureBoneSnapshot,
  restoreBoneSnapshot,
} from '../../apps/creator/src/anatomy/DeformationInspector';

it('restores ink, shader, clipping, material, bone and visibility on successive characters', () => {
  const renderer = { localClippingEnabled: false } as T.WebGLRenderer;
  const scene = new T.Scene();
  const light = new T.DirectionalLight(0xffffff, 1.75);
  scene.add(light);
  for (const name of ['AlexBody', 'AnyaBody']) {
    const character = new T.Group();
    const bone = new T.Bone();
    const material = new T.MeshStandardMaterial({ name: 'mat_body_skin' });
    const mesh = new T.Mesh(new T.SphereGeometry(), material);
    mesh.name = name;
    character.add(mesh, bone);
    scene.add(character);
    const plain = material.onBeforeCompile;
    const ink = illustrate(character, scene);
    const shader = material.onBeforeCompile;
    const lines = scene.children.at(-1)!;
    ink.update(800, 600, 1 / 60);
    expect(lines.visible).toBe(true);
    // An assembly swap can detach the rig before the next frame.
    scene.remove(character);
    ink.update(800, 600, 1 / 60);
    expect(lines.visible).toBe(false);
    scene.add(character);
    ink.update(800, 600, 1 / 60);
    expect(lines.visible).toBe(true);
    const pose = captureBoneSnapshot([bone]);
    const overlays = new T.Group();
    scene.add(overlays);
    const debug = new DebugMaterialManager(renderer, character, overlays);
    bone.position.y = 1;
    debug.applyMode({
      mode: 'clay',
      clayAOEnabled: false,
      hiddenMeshes: {},
      categoryVisibility: {},
      clipPlanes: [new T.Plane()],
    } as Parameters<typeof debug.applyMode>[0]);
    ink.update(800, 600, 1 / 60, true);
    expect(lines.visible).toBe(false);
    expect(renderer.localClippingEnabled).toBe(true);
    mesh.visible = false;
    restoreBoneSnapshot(pose);
    debug.dispose();
    expect(overlays.children).toEqual([]);
    scene.remove(overlays);
    ink.update(800, 600, 1 / 60);
    expect(bone.position.y).toBe(0);
    expect(renderer.localClippingEnabled).toBe(false);
    expect(mesh.material).toBe(material);
    expect(mesh.material.onBeforeCompile).toBe(shader);
    expect(mesh.visible && lines.visible).toBe(true);
    expect(light.intensity).toBe(1.75);
    ink.dispose();
    expect(material.onBeforeCompile).toBe(plain);
    scene.remove(character);
    expect(scene.children).toEqual([light]);
  }
});

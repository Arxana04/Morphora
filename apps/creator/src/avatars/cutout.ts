import * as T from 'three';
import { VRMExpressionMorphTargetBind, type VRMHumanBoneName } from '@pixiv/three-vrm';
import { avatarJson } from '@character-studio/character-exporter';
import { readPuppet, type ShapeId } from '@character-studio/puppet';
import { bakeCutout, type CutoutRig } from '../puppet/bake';
import { applyPose, canModify, loadAvatar, setPalette, type Avatar, type AvatarEdits } from './vrm';

const roleOf: CutoutRig['roles'] = (mesh, material) => {
  const match = (text: string) => {
    if (/lash|eyeline|まつげ|睫/.test(text)) return 'lashes';
    if (/brow|眉/.test(text)) return 'prop';
    if (/eye|iris|pupil|瞳|白目|眼/.test(text)) return 'eyes';
    if (/mouth|tongue|teeth|lip|口|歯|牙/.test(text)) return 'mouth';
    if (/hair|bang|髪|发/.test(text)) return 'hair';
    if (/skin|head|face|body|顔|肌|素体/.test(text)) return 'body';
    if (/shirt|top|cloth|skirt|dress|shorts|wear|outfit|服|衣/.test(text)) return 'clothing';
    return undefined;
  };
  return match(material.name.toLowerCase()) ?? match(mesh.name.toLowerCase()) ?? (mesh instanceof T.SkinnedMesh ? 'body' : 'prop');
};

function bindings(avatar: Avatar): CutoutRig['shapes'] {
  const map = new Map<T.Mesh, ReturnType<CutoutRig['shapes']>>();
  for (const [id, candidates] of [
    ['eye.left', ['blinkRight']], ['eye.right', ['blinkLeft']], ['mouth.smile', ['happy']],
    ['mouth.frown', ['sad']], ['mouth.open', ['aa']], ['mouth.o', ['oh','ou']],
  ] as [ShapeId, string[]][]) {
    for (const candidate of candidates) {
      const expression = avatar.vrm.expressionManager?.getExpression(candidate);
      if (!expression) continue;
      let found = false;
      for (const bind of expression.binds) if (bind instanceof VRMExpressionMorphTargetBind) {
        for (const mesh of bind.primitives) {
          const name = Object.entries(mesh.morphTargetDictionary ?? {}).find(([, index]) => index === bind.index)?.[0];
          if (!name) continue;
          const targets = map.get(mesh) ?? {};
          (targets[id] ??= Object.create(null))[name] = bind.weight;
          map.set(mesh, targets); found = true;
        }
      }
      if (found) break;
    }
  }
  return (mesh) => map.get(mesh) ?? {};
}

/** A disposable avatar and renderer keep the active stage, animations and undo stack untouched. */
export async function avatarCutout(original: Avatar, edits: AvatarEdits, progress: (step: string) => void) {
  if (!canModify(original)) throw Error('The avatar metadata does not permit conversion.');
  progress('Opening an independent copy');
  const avatar = await loadAvatar(original.buffer);
  let gl: T.WebGLRenderer | undefined;
  try {
    setPalette(avatar, edits.palette);
    applyPose(avatar, { ...edits, gaze: undefined, expression: {} }, 0, false);
    avatar.vrm.update(0);
    avatar.scene.updateMatrixWorld(true);
    const raw = (id: VRMHumanBoneName) => avatar.vrm.humanoid.getRawBoneNode(id);
    const world = (id: VRMHumanBoneName) => raw(id)?.getWorldPosition(new T.Vector3());
    const head = world('head')!, hips = world('hips')!, neck = world('neck');
    const eyes = [world('leftEye'),world('rightEye')].filter((v): v is T.Vector3 => !!v).sort((a,b) => a.x-b.x);
    const joints = { Head: head, Hips: hips, Neck: neck ?? head.clone().lerp(hips, 0.1),
      LeftEye: eyes[0] ?? head, RightEye: eyes[1] ?? head };
    const boneNames = new Map<T.Object3D, string>();
    for (const bone of avatar.bones) boneNames.set(raw(bone)!, bone[0]!.toUpperCase() + bone.slice(1));
    const source = avatarJson(avatar.buffer).extensions!.VRMC_vrm as { meta: unknown };
    const scene = new T.Scene(), sun = new T.DirectionalLight(0xfff5e7, 1.85), rim = new T.DirectionalLight(0xc3cdff, 1.4);
    sun.position.set(-2,4,3); rim.position.set(2,3,-3);
    scene.add(new T.HemisphereLight(0xfffaff, 0xdac9ff, 1.85), sun, rim);
    gl = new T.WebGLRenderer({ alpha: true });
    const rig: CutoutRig = { boneNames, joints, roles: roleOf, shapes: bindings(avatar), renderer: { gl, scene },
      gaze: avatar.vrm.lookAt ? (yaw, pitch) => {
        avatar.vrm.lookAt!.yaw = yaw; avatar.vrm.lookAt!.pitch = pitch;
        avatar.vrm.update(0); avatar.scene.updateMatrixWorld(true);
      } : undefined,
      credit: { authors: avatar.meta.authors, metadata: JSON.stringify(source.meta) }, hasEyes: eyes.length === 2 };
    const file = await bakeCutout(avatar.scene, rig, { name: avatar.meta.name, progress });
    const puppet = readPuppet(file), shapes = new Set(puppet.layers.flatMap((l) => l.shapes.map((shape) => shape.id)));
    const notes = ['Baked from a VRM using its current joint angles, colors and neutral expression. Materials and hair motion are approximations. Original avatar terms apply.'];
    if (!shapes.has('eye.left') || !shapes.has('eye.right')) notes.push('No independent eyelid shapes for both eyes. Painted eyes remain open.');
    if (!shapes.has('mouth.open')) notes.push('No bound AA mouth shape. The mouth cannot open for speech.');
    if (!shapes.has('gaze.x') && !puppet.layers.some((layer) => layer.part.eye !== undefined)) notes.push('No driven pupil surfaces. Gaze stays fixed.');
    if (!neck) notes.push('The neck pivot is estimated between head and hips.');
    return { file, notes };
  } finally {
    gl?.dispose(); gl?.forceContextLoss();
    avatar.dispose();
  }
}

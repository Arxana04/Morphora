import { Quaternion, Vector3, type Object3D } from 'three';
import { SECURITY_LIMITS } from '@character-studio/shared-types';

/** The binary chunk is never re-encoded when a material or extension changes. */
interface NodeDef { name?: string; mesh?: number; children?: number[]; scale?: number[] }
interface MaterialDef {
  name?: string;
  pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number } };
  extensions?: Record<string, unknown>;
}
export interface AvatarJson {
  nodes: NodeDef[];
  skins?: { joints: number[] }[];
  materials?: MaterialDef[];
  meshes?: { primitives?: { material?: number; attributes?: Record<string, number> }[]; extras?: { targetNames?: string[] } }[];
  extensionsUsed?: string[];
  extensions?: Record<string, unknown>;
}

export function avatarJson(buffer: ArrayBuffer): AvatarJson {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || buffer.byteLength > SECURITY_LIMITS.maxGlbBytes ||
      view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== buffer.byteLength || view.getUint32(16, true) !== 0x4e4f534a) {
    throw Error('Expected a complete GLB 2.0 file up to 50 MB.');
  }
  const length = view.getUint32(12, true);
  if (length % 4 || length + 20 > buffer.byteLength || length > 8 * 1024 * 1024) throw Error('Invalid avatar metadata length.');
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
  if (!Array.isArray(data?.nodes) || data.nodes.length > 20000) throw Error('Invalid avatar node list.');
  return data;
}

function replaceJson(source: ArrayBuffer, data: AvatarJson) {
  const rest = new Uint8Array(source, 20 + new DataView(source).getUint32(12, true));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const length = Math.ceil(encoded.length / 4) * 4;
  if (length > 8 * 1024 * 1024 || 20 + length + rest.length > SECURITY_LIMITS.maxGlbBytes) throw Error('Avatar exceeds the file size limit.');
  const bytes = new Uint8Array(20 + length + rest.length), view = new DataView(bytes.buffer);
  bytes.set(new Uint8Array(source, 0, 20));
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, length, true);
  bytes.fill(32, 20, 20 + length);
  bytes.set(encoded, 20);
  bytes.set(rest, 20 + length);
  return bytes.buffer;
}

export type Palette = Record<number, [number, number, number]>;

/** Inputs are linear sRGB factors. Preserve alpha, texture, MToon, attribution and all unknown extensions. */
export function recolorVrm(buffer: ArrayBuffer, palette: Palette) {
  const json = avatarJson(buffer);
  const vrm = json.extensions?.VRMC_vrm as { meta?: { modification?: string } } | undefined;
  if (!vrm) throw Error('Expected a VRM 1.0 avatar.');
  if (!['allowModification', 'allowModificationRedistribution'].includes(vrm.meta?.modification ?? '')) {
    throw Error('The avatar metadata does not permit modification.');
  }
  for (const [key, rgb] of Object.entries(palette)) {
    const mat = json.materials?.[Number(key)];
    if (!mat || rgb.length !== 3 || !rgb.every((n) => n >= 0 && n <= 1)) throw Error('Invalid material color.');
    const pbr = mat.pbrMetallicRoughness ??= {};
    pbr.baseColorFactor = [...rgb, pbr.baseColorFactor?.[3] ?? 1];
  }
  return replaceJson(buffer, json);
}

// Align only the disposable snapshot. The binding matrices still describe the original mesh.
export function avatarRestPose(root: Object3D) {
  for (const side of ['Left', 'Right']) {
    for (const [joint, end] of [['UpperArm', 'LowerArm'], ['LowerArm', 'Hand']] as const) {
      const bone = root.getObjectByName(side + joint), tip = root.getObjectByName(side + end);
      if (!bone || !tip || !bone.parent) throw Error('Missing ' + side + joint + ' chain for VRM.');
      const from = tip.getWorldPosition(new Vector3()).sub(bone.getWorldPosition(new Vector3()));
      if (from.lengthSq() < 1e-10) throw Error('Invalid arm length.');
      const parent = bone.parent.getWorldQuaternion(new Quaternion());
      const turn = new Quaternion().setFromUnitVectors(from.normalize(), new Vector3(side === 'Left' ? 1 : -1, 0, 0));
      bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent)).normalize();
      bone.updateMatrixWorld(true);
    }
  }
}

const core = ['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head', 'Jaw'];
const required = ['hips', 'spine', 'head'];
const lowerFirst = (s: string) => s[0]!.toLowerCase() + s.slice(1);
const bones = new Map(core.map((id) => [id, lowerFirst(id)]));
for (const side of ['Left', 'Right']) {
  for (const joint of ['Eye', 'Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Toes']) {
    const id = lowerFirst(side + joint);
    bones.set(side + joint, id);
    if (!['Eye', 'Shoulder', 'Toes'].includes(joint)) required.push(id);
  }
  for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
    const chain = finger === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
    chain.forEach((part, i) => bones.set(side[0] + finger + i, lowerFirst(side + finger + part)));
  }
}

interface Bind { node: number; index: number; weight: number }
const expressions: Record<string, string[]> = {
  blink: ['blink'], blinkLeft: ['blinkLeft', 'eyeBlinkLeft'], blinkRight: ['blinkRight', 'eyeBlinkRight'],
  happy: ['happy', 'mouthSmileLeft', 'mouthSmileRight'], sad: ['sad', 'mouthFrownLeft', 'mouthFrownRight'],
  angry: ['angry'], relaxed: ['relaxed'], surprised: ['surprised'], aa: ['aa', 'jawOpen', 'mouthOpen'],
  ih: ['ih', 'mouthWide'], ou: ['ou', 'mouthPucker'], ee: ['ee'], oh: ['oh', 'mouthFunnel'],
};

/** Only for a Morphora snapshot in rest pose. Never invent missing bones, springs or expression targets. */
export function studioVrm(buffer: ArrayBuffer, name: string, author: string, toon: boolean) {
  if (!name.trim() || !author.trim()) throw Error('Supply the character name and creator credit.');
  const data = avatarJson(buffer);
  const joints = new Set(data.skins?.flatMap((skin) => skin.joints));
  const humanBones: Record<string, { node: number }> = {};
  const preset: Record<string, { morphTargetBinds: Bind[]; overrideMouth?: 'blend' }> = {};
  data.nodes.forEach((n, node) => {
    const id = bones.get(n.name ?? '');
    if (id && joints.has(node)) {
      if (humanBones[id]) throw Error('Duplicate humanoid bone ' + id);
      if (n.scale?.some((x) => !(x > 0))) throw Error('Invalid scale on ' + id);
      humanBones[id] = { node };
    }
    if (n.mesh === undefined) return;
    const names = data.meshes?.[n.mesh]?.extras?.targetNames ?? [];
    for (const [key, aliases] of Object.entries(expressions)) {
      const indices = aliases.map((alias) => names.indexOf(alias)).filter((i) => i >= 0);
      for (const index of indices) (preset[key] ??= { morphTargetBinds: [] }).morphTargetBinds.push({ node, index, weight: 1 });
    }
  });
  const missing = required.filter((id) => !humanBones[id]);
  if (missing.length) throw Error('Missing required humanoid joints · ' + missing.join(', '));
  if (!preset.blink && preset.blinkLeft && preset.blinkRight) {
    preset.blink = { morphTargetBinds: [...preset.blinkLeft.morphTargetBinds, ...preset.blinkRight.morphTargetBinds] };
  }
  if (preset.happy && preset.aa) preset.happy.overrideMouth = 'blend';
  const hasEyes = humanBones.leftEye && humanBones.rightEye;
  const horizontal = { inputMaxValue: 45, outputScale: 10 }, vertical = { inputMaxValue: 35, outputScale: 7 };
  const ext = data.extensions ??= {};
  ext.VRMC_vrm = {
    specVersion: '1.0',
    meta: {
      name: name.trim(), authors: [author.trim()], licenseUrl: 'https://vrm.dev/licenses/1.0/',
      avatarPermission: 'onlyAuthor', commercialUsage: 'personalNonProfit', creditNotation: 'required',
      allowRedistribution: false, modification: 'allowModification',
    },
    humanoid: { humanBones },
    ...(Object.keys(preset).length && { expressions: { preset } }),
    ...(hasEyes && { lookAt: { type: 'bone', offsetFromHeadBone: [0, 0.05, 0],
      rangeMapHorizontalInner: horizontal, rangeMapHorizontalOuter: horizontal,
      rangeMapVerticalDown: vertical, rangeMapVerticalUp: vertical } }),
  };
  const used = new Set(data.extensionsUsed);
  used.add('VRMC_vrm');
  // Keep glTF shading on materials that depend on vertex colors, including painted skin and hair.
  const painted = new Set(data.meshes?.flatMap((m) => m.primitives?.filter((p) => p.attributes?.COLOR_0 !== undefined).map((p) => p.material) ?? []));
  if (toon) for (const [index, mat] of (data.materials ?? []).entries()) {
    if (painted.has(index)) continue;
    const props = mat.pbrMetallicRoughness;
    const shade = (props?.baseColorFactor ?? [1, 1, 1]).slice(0, 3).map((v, i) => v * [0.62, 0.56, 0.72][i]!);
    mat.extensions = { ...mat.extensions, KHR_materials_unlit: {}, VRMC_materials_mtoon: {
      specVersion: '1.0', shadeColorFactor: shade, shadeMultiplyTexture: props?.baseColorTexture,
      shadingShiftFactor: -0.12, shadingToonyFactor: 0.86,
      outlineWidthMode: 'worldCoordinates', outlineWidthFactor: 0.001, outlineColorFactor: [0.035, 0.021, 0.055],
    } };
    used.add('KHR_materials_unlit'); used.add('VRMC_materials_mtoon');
  }
  data.extensionsUsed = [...used];
  const result = replaceJson(buffer, data);
  if (new DataView(result).getUint32(12, true) > SECURITY_LIMITS.maxJsonBytes) throw Error('VRM snapshot metadata exceeds 1 MB.');
  return { buffer: result, bones: Object.keys(humanBones).length, expressions: Object.keys(preset) };
}

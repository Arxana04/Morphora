import * as THREE from 'three';
import {
  bakePortrait,
  dataTexture as rawTexture,
  detailImage,
  detailNormal,
  FABRICS,
  PORE_TILE,
  PORTRAIT_SKIN,
  skinAlbedo,
  strandShade,
  surfaceKind,
  type DetailImage,
  type PortraitProfile,
} from '@character-studio/material-system';

/** Everything the realistic viewport does that glTF materials cannot carry. */
export const REALISTIC_EXPORT_NOTES = [
  'Skin subsurface scattering, red shadow edges and light through thin parts: glTF has no ratified extension for them. Enable your engine\'s skin profile.',
  'Two-lobe strand highlights, light through hair and frayed tips: replaced by KHR_materials_anisotropy and strand textures.',
  'Eye refraction, the domed cornea, soft-box reflections and the tear line: the iris, pupil and vessels are baked into the face texture under a clearcoat.',
  'Separate lashes and brow hairs: the painted strokes are exported.',
  'Soft cloth folds and gathering at joints: only the weave is in the normal maps.',
  'Texture-driven blinking and gaze run in the Morphora runtime, not in the materials.',
  'Studio lights, contact shadows, environment and tone mapping belong to the scene, so add your own.',
];

function readPixels(texture: THREE.Texture): DetailImage | null {
  const image = texture.image as { width: number; height: number; data?: ArrayLike<number> } | null;
  if (!image?.width) return null;
  if (image.data) return image.data.length === image.width * image.height * 4 ? { data: Uint8Array.from(image.data), width: image.width, height: image.height } : null;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image as unknown as CanvasImageSource, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  return { data: new Uint8Array(data.buffer), width: image.width, height: image.height };
}

/** GLTFExporter draws normal maps onto a canvas, which raw pixel arrays cannot do. */
function dataTexture(image: DetailImage, name: string, repeat = true): THREE.Texture {
  const raw = rawTexture(image, name, repeat);
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return raw;
  canvas.width = image.width;
  canvas.height = image.height;
  const pixels = context.createImageData(image.width, image.height);
  pixels.data.set(image.data);
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas, undefined, raw.wrapS, raw.wrapT, raw.magFilter, raw.minFilter);
  texture.name = name;
  texture.flipY = false;
  raw.dispose();
  return texture;
}

function gather(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, from: number[]) {
  const { itemSize } = attribute;
  const interleaved = attribute instanceof THREE.InterleavedBufferAttribute;
  const source = interleaved ? attribute.data.array : attribute.array;
  const stride = interleaved ? attribute.data.stride : itemSize,
    offset = interleaved ? attribute.offset : 0;
  const array = new (source.constructor as new (n: number) => THREE.TypedArray)(from.length * itemSize);
  from.forEach((id, i) => {
    for (let k = 0; k < itemSize; k++) array[i * itemSize + k] = source[id * stride + offset + k]!;
  });
  return new THREE.BufferAttribute(array, itemSize, attribute.normalized);
}

/**
 * Adds a UV set in tile units, projected along the dominant bind axis of each triangle.
 * Vertices split where the axis changes, so no triangle is smeared across two projections.
 * Triangles that touch the portrait go into their own group.
 */
export function projectTiles(geometry: THREE.BufferGeometry, tile: number, portrait?: (vertex: number) => boolean) {
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal');
  const index = geometry.index;
  const count = index?.count ?? position.count;
  const from: number[] = [],
    axes: number[] = [];
  const known = new Map<number, number>();
  const faces: [number[], number[]] = [[], []];
  const sum = [0, 0, 0];
  for (let f = 0; f + 2 < count; f += 3) {
    const ids = [0, 1, 2].map((k) => index?.getX(f + k) ?? f + k);
    for (let k = 0; k < 3; k++) sum[k] = Math.abs(ids.reduce((s, id) => s + normal.getComponent(id, k), 0));
    const axis = sum[0]! > sum[1]! && sum[0]! > sum[2]! ? 0 : sum[1]! > sum[2]! ? 1 : 2;
    const group = portrait && ids.some(portrait) ? 0 : 1;
    for (const id of ids) {
      const key = id * 3 + axis;
      let to = known.get(key);
      if (to === undefined) {
        known.set(key, (to = from.length));
        from.push(id);
        axes.push(axis);
      }
      faces[group].push(to);
    }
  }
  const out = new THREE.BufferGeometry();
  out.name = geometry.name;
  out.userData = geometry.userData;
  for (const [name, attribute] of Object.entries(geometry.attributes)) out.setAttribute(name, gather(attribute as THREE.BufferAttribute, from));
  for (const [name, list] of Object.entries(geometry.morphAttributes))
    out.morphAttributes[name as 'position'] = list!.map((attribute) => {
      const copy = gather(attribute as THREE.BufferAttribute, from);
      copy.name = attribute.name;
      return copy;
    });
  out.morphTargetsRelative = geometry.morphTargetsRelative;
  const uv = new Float32Array(from.length * 2);
  from.forEach((id, i) => {
    uv[i * 2] = (axes[i] === 0 ? position.getZ(id) : position.getX(id)) / tile;
    uv[i * 2 + 1] = -(axes[i] === 1 ? position.getZ(id) : position.getY(id)) / tile;
  });
  // glTF requires UV sets to be numbered without gaps.
  const channel = [0, 1, 2, 3].find((n) => !out.getAttribute(n ? 'uv' + n : 'uv'))!;
  out.setAttribute(channel ? 'uv' + channel : 'uv', new THREE.BufferAttribute(uv, 2));
  const indices = [...faces[0], ...faces[1]];
  out.setIndex(indices);
  if (faces[0].length && faces[1].length) {
    out.addGroup(0, faces[0].length, 0);
    out.addGroup(faces[0].length, faces[1].length, 1);
  }
  return { geometry: out, channel, portraitOnly: !faces[1].length, hasPortrait: faces[0].length > 0 };
}

/** Garments usually carry their colour in the vertices, with a white base colour. */
function meanColor(mesh: THREE.Mesh, material: THREE.Material) {
  const mean = new THREE.Color(1, 1, 1);
  const colors = material.vertexColors ? mesh.geometry.getAttribute('color') : undefined;
  if (!colors?.count) return mean;
  mean.setScalar(0);
  for (let i = 0; i < colors.count; i++) {
    mean.r += colors.getX(i);
    mean.g += colors.getY(i);
    mean.b += colors.getZ(i);
  }
  return mean.multiplyScalar(1 / colors.count);
}

/** Which vertices show the shared portrait. Mirrors the viewport shader. */
function portraitTest(mesh: THREE.Mesh) {
  const zone = mesh.geometry.getAttribute('_facezone');
  if (zone) return (i: number) => zone.getX(i) > 0;
  const uv = mesh.geometry.getAttribute('uv'),
    position = mesh.geometry.getAttribute('position');
  return (i: number) => Math.hypot(uv.getX(i) - 0.032, uv.getY(i) - 0.05) > 0.001 && position.getY(i) > 1.279 && position.getZ(i) > -0.02;
}

/** Swaps the snapshot's materials for standard glTF PBR ones with baked detail. */
export function bakeRealistic(meshes: THREE.Mesh[], options: { alex: boolean; keepTopology: boolean }) {
  const textures = new Map<string, THREE.Texture>();
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const notes = [...REALISTIC_EXPORT_NOTES];
  const own = (key: string, make: () => THREE.Texture) => {
    let texture = textures.get(key);
    if (!texture) textures.set(key, (texture = make()));
    return texture;
  };
  const image = (key: string, make: () => DetailImage, repeat = true) => own(key, () => dataTexture(make(), key, repeat));
  const onChannel = (texture: THREE.Texture, channel: number) =>
    own(texture.name + '@' + channel, () => {
      const copy = texture.clone();
      copy.channel = channel;
      return copy;
    });
  function physical(source: THREE.MeshStandardMaterial) {
    const material = new THREE.MeshPhysicalMaterial({
      name: source.name,
      color: source.color,
      map: source.map,
      vertexColors: source.vertexColors,
      side: source.side,
      transparent: source.transparent,
      opacity: source.opacity,
      alphaTest: source.alphaTest,
      metalness: source.metalness,
      roughness: source.roughness,
    });
    materials.push(material);
    return material;
  }

  function skin(mesh: THREE.Mesh, source: THREE.MeshStandardMaterial) {
    const blink = mesh.userData.blinkAtlas as string | undefined;
    const profile: PortraitProfile = options.alex || blink === 'alex' ? 'alex' : 'anya';
    const mapped = !!source.map && !!mesh.geometry.getAttribute('uv') && blink !== 'anyaTall' && (!!blink || !!mesh.geometry.getAttribute('_facezone'));
    const pixels = mapped ? readPixels(source.map!) : null;
    const tone = source.color.toArray();
    const base = physical(source);
    base.roughness = 0.6;
    base.metalness = 0;
    base.ior = 1.4;
    if (mapped && !pixels) notes.push('The face texture could not be read, so the painted face was exported unchanged.');
    if (!pixels) base.color.setRGB(...skinAlbedo(...(tone as [number, number, number])));
    // One vertex per authored vertex is a contract while sculpt edits are attached.
    if (options.keepTopology) {
      if (!notes.some((n) => n.startsWith('Skin pores'))) notes.push('Skin pores and cloth weave: left out because sculpt edits require the original vertices.');
      if (!pixels) return base;
    }
    const pores = () => image('skin_pores_normal', () => detailNormal('skin', 0.42));
    let face: THREE.MeshPhysicalMaterial | null = null;
    if (pixels) {
      const key = `portrait-${profile}-${source.map!.uuid}-${source.color.getHexString()}`;
      if (!textures.has(key + '-color')) {
        const baked = bakePortrait(profile, pixels, tone, detailImage('skin'), source.map!.name === 'AlexComposedEyes');
        for (const [part, value] of Object.entries(baked)) {
          const texture = dataTexture(value, 'portrait_' + part, false);
          textures.set(key + '-' + part, texture);
        }
        textures.get(key + '-color')!.colorSpace = THREE.SRGBColorSpace;
      }
      face = physical(source);
      face.name = source.name + '_face';
      face.color.setScalar(1);
      face.map = textures.get(key + '-color')!;
      face.normalMap = textures.get(key + '-normal')!;
      face.roughnessMap = face.metalnessMap = face.clearcoatMap = textures.get(key + '-surface')!;
      face.roughness = 1;
      face.metalness = 0;
      face.ior = 1.4;
      // Without a domed cornea a full coat mirrors one flat patch of sky across the iris.
      face.clearcoat = 0.4;
      face.clearcoatRoughness = 0.12;
      if (options.keepTopology) return face;
      // The rest of the body samples one flat swatch, so it needs no colour map.
      base.map = null;
      base.color.setRGB(...skinAlbedo(...(tone.map((c, k) => c * PORTRAIT_SKIN[k]!) as [number, number, number])));
    }
    const split = projectTiles(mesh.geometry, PORE_TILE, face ? portraitTest(mesh) : undefined);
    geometries.push((mesh.geometry = split.geometry));
    base.normalMap = onChannel(pores(), split.channel);
    if (!face || !split.hasPortrait) return base;
    return split.portraitOnly ? face : [face, base];
  }

  function hair(mesh: THREE.Mesh, source: THREE.MeshStandardMaterial) {
    const material = physical(source);
    material.roughness = 0.62;
    material.metalness = 0;
    material.specularIntensity = 0.35;
    if (!mesh.geometry.getAttribute('uv')) return material;
    // U runs across a lock and V along it, so the highlight stretches across U.
    material.anisotropy = 0.45;
    material.anisotropyRotation = Math.PI / 2;
    const repeat = (texture: THREE.Texture) => {
      texture.repeat.set(1.6, 0.9);
      return texture;
    };
    material.normalMap = own('hair_strands_normal', () => repeat(dataTexture(detailNormal('strands', 0.8), 'hair_strands_normal')));
    if (!material.map)
      material.map = own('hair_strands_color', () => {
        const texture = repeat(dataTexture(strandShade(), 'hair_strands_color'));
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
      });
    return material;
  }

  function cloth(mesh: THREE.Mesh, source: THREE.MeshStandardMaterial) {
    const kind = surfaceKind(source.name) as keyof typeof FABRICS;
    const [tile, sheen, roughness] = FABRICS[kind];
    const material = physical(source);
    material.roughness = roughness;
    if (kind === 'metal') material.metalness = Math.max(source.metalness, 0.85);
    material.color.multiplyScalar(0.86);
    if (sheen) {
      material.sheen = 1;
      material.sheenRoughness = 0.55;
      material.sheenColor.copy(source.color).multiply(meanColor(mesh, source)).lerp(new THREE.Color(0.6, 0.6, 0.6), 0.1).multiplyScalar(sheen * 1.6);
    }
    if (kind === 'metal' || options.keepTopology) return material;
    const split = projectTiles(mesh.geometry, tile);
    geometries.push((mesh.geometry = split.geometry));
    material.normalMap = onChannel(image('weave_' + kind + '_normal', () => detailNormal(kind, 0.5)), split.channel);
    return material;
  }

  for (const mesh of meshes) {
    const source = mesh.material;
    // Shared multi-material props keep their authored look.
    if (Array.isArray(source) || !(source instanceof THREE.MeshStandardMaterial) || !mesh.geometry.getAttribute('normal')) continue;
    const kind = surfaceKind(source.name);
    mesh.material = kind === 'skin' ? skin(mesh, source) : kind === 'hair' ? hair(mesh, source) : cloth(mesh, source);
  }
  return {
    notes,
    materials,
    textures,
    dispose() {
      for (const list of [materials, geometries, [...textures.values()]]) for (const item of list) item.dispose();
    },
  };
}

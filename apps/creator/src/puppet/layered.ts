import { readLayerProject, rigLayers, writePuppet, type ArtProject } from '@character-studio/puppet';
import { coverEdges } from './artGrid';
import { packLayers } from './picture/rigPicture';
import type { Art } from './picture/pixels';

const MB = 1024 * 1024;
const localName = (f: File) => f.webkitRelativePath || f.name;

/** Resolve exact names against the chosen directory only. A selected project can never request a URL. */
export function loomDirectory(files: File[]) {
  const manifests = files.filter((f) => f.name === 'puppetloom.json');
  if (manifests.length !== 1) throw Error('Choose one exported folder containing puppetloom.json and its textures.');
  const manifest = manifests[0]!, root = localName(manifest).slice(0, -manifest.name.length);
  const entries = new Map(files.map((f) => [localName(f), f]));
  if (entries.size !== files.length) throw Error('The folder contains duplicate file paths.');
  return { manifest, get: (path: string) => entries.get(root + path) };
}

async function json(file: File, limit: number) {
  if (file.size > limit * MB) throw Error(file.name + ' exceeds ' + limit + ' MB.');
  try { return JSON.parse(await file.text()); } catch { throw Error('Cannot read ' + file.name + '. Check the exported folder.'); }
}

async function decodeLoom(files: File[], cover: boolean, progress: (s: string) => void) {
  const { manifest, get } = loomDirectory(files);
  const current = get('calibration/current.json');
  if (current) {
    const calibration = await json(current, 8);
    if (calibration.revision !== 0 || Object.keys(calibration.overrides ?? {}).length) {
      throw Error('This folder has separate calibration edits. Use PuppetLoom export and open its portable folder to include your changes.');
    }
  }
  const project = readLayerProject(await json(manifest, 48));
  const pictures: Art[] = [];
  let pixels = 0, bytes = 0;
  for (const l of project.layers) {
    const file = get(l.texture);
    if (!file) throw Error('Missing texture ' + l.texture + '. Choose the entire exported folder.');
    bytes += file.size;
    if (bytes > 100 * MB) throw Error('The PNG files exceed 100 MB.');
    const header = new DataView(await file.slice(0, 24).arrayBuffer());
    if (header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(12) !== 0x49484452) {
      throw Error('Invalid PNG for ' + l.sourceName);
    }
    const width = header.getUint32(16), height = header.getUint32(20);
    pixels += width * height;
    if (!width || !height || width > 8184 || height > 8184 || pixels > 32_000_000) throw Error('Reduce the texture size to 32 megapixels total.');
    progress('Reading layer ' + (pictures.length + 1) + ' of ' + project.layers.length);
    const image = await createImageBitmap(file, { colorSpaceConversion: 'none' });
    try {
      if (image.width !== width || image.height !== height) throw Error('Unexpected PNG dimensions.');
      const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      pictures.push(ctx.getImageData(0, 0, width, height));
      canvas.width = canvas.height = 1;
    } finally { image.close(); }
  }
  const budget = { left: 12_000_000 };
  const filled = cover ? project.layers.filter((l, i) => coverEdges(l, pictures[i]!.width, pictures[i]!.height, budget)).length : 0;
  const notes = ['PuppetLoom v' + project.version + ' · ' + (filled
    ? filled + ' full-texture grids, ' + (pictures.length - filled) + ' original meshes.'
    : 'Original meshes and textures.') + ' Motion uses Morphora. Custom deformers, keyforms, actions and physics are not replayed.'];
  return { pictures, project, notes };
}

async function build(project: ArtProject, pictures: Art[]) {
  pictures.forEach((picture, i) => {
    const alpha = project.layers[i]!.opacity;
    if (alpha < 1) for (let j = 3; j < picture.data.length; j += 4) picture.data[j]! *= alpha;
  });
  const { size, art, places } = packLayers(pictures);
  const { input, notes } = rigLayers(project, { size, places: places.map((place, i) => ({
    ...place, width: pictures[i]!.width, height: pictures[i]!.height,
  })) });
  const canvas = new OffscreenCanvas(size, size);
  canvas.getContext('2d')!.putImageData(new ImageData(art.data as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  return { file: writePuppet({ ...input, pictures: [{ bytes, size, type: 'image/png' }] }), notes };
}

export async function importLayers(files: File[], progress: (status: string) => void, cover = true) {
  let source;
  if (files.length === 1 && /\.psd$/i.test(files[0]!.name)) {
    const file = files[0]!;
    if (file.size > 100 * MB) throw Error('Choose a PSD up to 100 MB.');
    progress('Reading PSD layers');
    const { decodePsd } = await import('./layeredPsd');
    source = decodePsd(await file.arrayBuffer(), file.name.slice(0, -4));
  } else {
    source = await decodeLoom(files, cover, progress);
  }
  progress('Rigging ' + source.pictures.length + ' layers');
  const { file, notes } = await build(source.project, source.pictures);
  return { file, notes: [...source.notes, ...notes] };
}

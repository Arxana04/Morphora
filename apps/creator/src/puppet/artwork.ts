import {
  PuppetPlayer, vowels, writeLoomPerformance, writePsd, zip,
  type Performance2D, type PsdLayer, type Puppet, type PuppetPart, type Values,
} from '@character-studio/puppet';

const depth = ({role, id}: PuppetPart) => role === 'hair' ? (/ back/.test(id) ? 0 : 8)
  : ({ body: 1, clothing: 2, mouth: 4, eyes: 3, face: 5, lashes: 6, prop: 7 } as const)[role];

export function cropLayer(all: Uint8ClampedArray, width: number, height: number, name: string, visible: boolean): PsdLayer | undefined {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0, i = 3; y < height; y++) for (let x = 0; x < width; x++, i += 4) if (all[i]) {
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    bottom = y;
  }
  if (right < 0) return;
  const w = right - left + 1, h = bottom - top + 1;
  const pixels = new Uint8ClampedArray(4 * w * h);
  for (let y = 0; y < h; y++) {
    const start = 4 * ((top + y) * width + left);
    pixels.set(all.subarray(start, start + 4 * w), 4 * y * w);
  }
  return { name, left, top, width: w, height: h, pixels, visible };
}

/** For paired parts derive the anatomical side from the visible paint. Studio names can use screen sides. */
export function loomLayerName(part: PuppetPart, image: PsdLayer, middle: number, behindFace: boolean) {
  const side = image.left + image.width / 2 < middle ? 'Right ' : 'Left ';
  const id = part.id.toLowerCase().replace(/[_.-]/g, ' ');
  if (/brow/.test(id)) return side + 'eyebrow';
  if (part.role === 'lashes') return side + (part.fade && !part.fade.reverse ? 'closed eye' : 'eyelash');
  if (part.role === 'eyes') return side + (part.eye !== undefined || /iris|pupil/.test(id) ? 'iris' : 'eye white');
  if (part.role === 'mouth') return 'Mouth';
  if (part.role === 'hair') {
    if (/braid|side/.test(id)) return side + 'side hair';
    if (/back|rear/.test(id)) return 'Back hair';
    if (/front|bang|fringe/.test(id)) return 'Front hair';
    return behindFace ? 'Back hair' : 'Front hair';
  }
  if (/neck/.test(id)) return 'Neck';
  if (part.role === 'face') return /\bear\b/.test(id) ? side + 'ear' : /\bnose\b/.test(id) ? 'Nose' : 'Face';
  if (/arm|sleeve|shoulder/.test(id)) return side + (/forearm/.test(id) ? 'arm lower' : /shoulder/.test(id) ? 'arm shoulder' : 'arm');
  if (/hand|glove/.test(id)) return side + 'hand';
  if (/skirt|pants|shorts/.test(id)) return 'Bottom wear';
  if (/leg|stocking|thigh/.test(id) && !/torso/.test(id)) return side + 'leg';
  if (/boot|shoe|foot/.test(id)) return side + 'foot wear';
  if (part.role === 'body' || part.role === 'clothing') return 'Top wear';
  return 'Accessory';
}

/**
 * A painted blink may cover the open eye with a skin patch. PuppetLoom hides the underlying eyes itself
 * and needs just the ink. Extract dark lashes only on layers dominated by a light, warm backing.
 * Leave transparent or differently coloured drawings untouched. The native PSD stays lossless.
 */
export function separateLashes(data: Uint8ClampedArray) {
  let pixels = 0, backing = 0, dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 32) continue;
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    pixels++;
    if (r > 192 && r > g && r > b && g > 117 && b > 100) backing++;
    if (r < 130 && g < 120 && b < 130) dark++;
  }
  if (!pixels || backing < 0.55 * pixels || dark < 0.01 * pixels) return false;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const light = 0.5 * data[i]! + 0.3 * data[i + 1]! + 0.2 * data[i + 2]!;
    data[i + 3]! *= Math.min(1, Math.max(0, (168 - light) / 50));
  }
  return true;
}

type FileEntry = { name: string; data: Uint8Array };
const jsonFile = (name: string, value: unknown): FileEntry =>
  ({ name, data: new TextEncoder().encode(JSON.stringify(value)) });
const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const png = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error('Could not encode the painted layer.')), 'image/png'));

interface Options {
  height?: number;
  loom?: boolean;
  pose?: Values;
  take?: Performance2D;
  progress?: (fraction: number) => void;
}

/** Render native layer art, or a separate, named PSD and registered alternate drawings for PuppetLoom.
 * The kit never runs an external command or sends art to a service. Its PNGs use the original canvas. */
export async function renderArtwork(puppet: Puppet, options: Options = {}) {
  const { header } = puppet, { left, right, bottom, top } = header.canvas;
  const source = options.height ? undefined : header.resolution;
  const height = source?.height ?? options.height ?? 3072;
  const width = source?.width ?? 2 * Math.round(height * (right - left) / (2 * (top - bottom)));
  if (width < 1 || height < 1 || width * height > 16_777_216 || width > 8192 || height > 8192) {
    throw Error('The layered canvas exceeds 16 megapixels or has invalid dimensions. Reduce its size before exporting.');
  }
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const copy = Object.assign(document.createElement('canvas'), { width, height });
  const g = copy.getContext('2d', { willReadFrequently: true })!;
  const player = await PuppetPlayer.open(canvas, puppet);
  try {
    player.physics = false;
    player.view = { x: (left + right) / 2, y: (bottom + top) / 2, height: top - bottom };
    const layers: PsdLayer[] = [], files: FileEntry[] = [];
    const draw = (parts: PuppetPart[] | null, pose?: Values) => {
      player.only(parts && new Set(parts.map((part) => part.id)));
      player.values = { ...options.pose, ...pose };
      player.draw(0);
    };
    const pixels = () => {
      g.clearRect(0, 0, width, height);
      g.drawImage(canvas, 0, 0);
      return g.getImageData(0, 0, width, height).data;
    };
    const parts = puppet.layers.map((l) => l.part);
    if (header.drawing !== 'painted') parts.sort((a, b) => depth(a) - depth(b));
    const mouth = parts.filter((part) => part.role === 'mouth' && part.visible);
    const closed = mouth.filter((part) => !part.fade || part.fade.reverse);
    const open = mouth.filter((part) => !part.fade || !part.fade.reverse);
    const face = parts.findIndex((p) => p.role === 'face' && !/brow/i.test(p.id));
    const mid = width * ((header.eyes[0][0] + header.eyes[1][0]) / 2 - left) / (right - left);
    const names = new Map<string, number>(), mapping: { name: string; sources: string[] }[] = [];
    let totalPixels = 0;
    for (const [i, part] of parts.entries()) {
      if (options.progress) {
        options.progress(0.78 * i / parts.length);
        if (i % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const visible = part.visible && (!part.fade || part.fade.reverse);
      const mergeMouth = options.loom && part.role === 'mouth';
      if (options.loom && (!visible || (mergeMouth && part !== closed[0]))) continue;
      const group = mergeMouth ? closed : [part];
      draw(group);
      let layer = cropLayer(pixels(), width, height, part.id, visible);
      // A native picture rig closes its mouth by collapsing the cavity to a line. Preserve its paint for retouching.
      if (!options.loom && !layer && part.role === 'mouth') {
        draw(group, { 'mouth.open': 1 });
        layer = cropLayer(pixels(), width, height, part.id, false);
      }
      if (!layer) continue;
      totalPixels += layer.width * layer.height;
      if (totalPixels > 64_000_000) throw Error('The layered art exceeds 64 megapixels. Reduce the artwork size for PSD export.');
      if (options.loom) {
        const label = loomLayerName(part, layer, mid, i < face), count = (names.get(label) ?? 0) + 1;
        names.set(label, count);
        layer.name = count === 1 ? label : label + ' ' + count;
        mapping.push({ name: layer.name, sources: group.map((p) => p.id) });
      }
      layers.push(layer);
    }
    if (!layers.length) throw Error('There is no visible artwork to export.');
    draw(null);
    const composite = pixels();
    const psd = writePsd(width, height, layers, composite);
    if (!options.loom) return psd;
    files.push({ name: 'source.psd', data: await bytes(psd) });
    // Side-hair switches depth discontinuously at a yaw threshold in PuppetLoom. Preserve the
    // original stack for the Cubism kit, whose keyforms require continuous interpolation.
    const faceIndex = layers.findIndex((l) => l.name === 'Face');
    if (layers.some((l) => l.name.includes('side hair'))) {
      const stacked = layers.map((layer, i) => ({ ...layer,
        name: layer.name.replace('side hair', i < faceIndex ? 'back hair lock' : 'front hair lock'),
      }));
      files.push({ name: 'cubism.psd', data: await bytes(writePsd(width, height, stacked, composite)) });
    }
    files.push({ name: 'neutral.png', data: await bytes(await png(canvas)) });
    const add = async (name: string, group: PuppetPart[], pose: Values) => {
      draw(group, pose);
      let surface = canvas;
      if (name.startsWith('closed-eye-')) {
        const ink = new ImageData(pixels(), width, height);
        if (separateLashes(ink.data)) {
          g.putImageData(ink, 0, 0);
          surface = copy;
        }
      }
      files.push({ name: 'expressions/' + name + '.png', data: await bytes(await png(surface)) });
    };
    for (const channel of ['eye.left', 'eye.right'] as const) {
      const lids = parts.filter((part) => part.visible && part.fade?.channel === channel && !part.fade.reverse);
      if (lids.length) await add(channel === 'eye.left' ? 'closed-eye-right' : 'closed-eye-left', lids, { [channel]: 1 });
    }
    const shapes = puppet.layers.filter((l) => mouth.includes(l.part)).flatMap((l) => l.shapes.map((s) => s.id));
    if (open.length && closed.length && (shapes.includes('mouth.open') || open.some((p) => p.fade))) {
      await add('mouth-open-small', open, { 'mouth.open': 0.68 });
      if (shapes.includes('mouth.o') && shapes.includes('mouth.smile')) {
        for (const [key, pose] of Object.entries(vowels)) await add('mouth-viseme-' + key, open, pose);
      }
    }
    if (options.take) files.push(jsonFile('take.input.json', writeLoomPerformance(options.take, header.name)));
    if (header.vrmCredit) files.push(jsonFile('avatar-terms.json', header.vrmCredit));
    files.push(jsonFile('artwork.json', { version: 1, name: header.name, width, height, mapping }));
    const help = [
      'Morphora / PuppetLoom', '',
      'Open source.psd in PuppetLoom or run the Morphora helper after extracting the ZIP.',
      'pnpm puppetloom:build --cli /path/to/PuppetLoom/apps/cli/dist/index.js --input /path/to/kit --output /path/to/new-folder',
      'Add --cubism if your PuppetLoom installation has a working native exporter.',
      'The separate Cubism source uses a closed/open mouth and the original hair order to avoid abrupt switches.',
      'The helper matches full-canvas drawings to the request crops and imports take.input.json if present.',
      'Inspect the generated rig and expressions. The PSD carries paint and layer order. Rigging is rebuilt by PuppetLoom.',
      'Keep the original puppet and any accompanying avatar terms.',
    ].join('\n');
    files.push({ name: 'README.txt', data: new TextEncoder().encode(help) });
    options.progress?.(1);
    return zip(files);
  } finally { player.dispose(); }
}

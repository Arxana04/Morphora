import { initializeCanvas, readPsd, type Layer, type LayerMaskData } from 'ag-psd';
import { readLayerProject, type ArtLayer } from '@character-studio/puppet';
import { grid } from './artGrid';
import type { Art } from './picture/pixels';

const classifiers: [RegExp, string][] = [
  [/hair.*back|back.*hair|後髪|後ろ髪|后发/, 'backHair'], [/hair|前髪|髪|头发|发丝/, 'frontHair'],
  [/brow|眉/, 'eyebrow'], [/closed.*(eye|lid)|(eye|lid).*closed|閉じ目|闭眼/, 'eyeClosed'],
  [/lash|eyeline|まつげ|睫/, 'eyelash'], [/iris|pupil|瞳|虹彩/, 'iris'], [/eye|sclera|白目|眼/, 'eyeWhite'],
  [/mouth|lip|口|嘴/, 'mouth'], [/nose|鼻/, 'nose'], [/face|head|顔|脸/, 'face'],
  [/ear|耳/, 'ear'], [/neck|首|脖/, 'neck'], [/body|torso|胴|身体/, 'body'],
  [/shirt|wear|cloth|jacket|dress|服|衣/, 'topWear'], [/arm|腕|臂/, 'arm'], [/hand|手/, 'hand'],
];
export function psdRole(name: string): string {
  return classifiers.find(([re]) => re.test(name.toLowerCase()))?.[1] ?? 'unknown';
}

function maskPixels(mask: LayerMaskData, art: Art, left: number, top: number) {
  if (mask.disabled) return;
  const m = mask.imageData;
  if (!m) throw Error('Rasterize vector masks before importing the PSD.');
  for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) {
    const mx = left + x - (mask.left ?? 0), my = top + y - (mask.top ?? 0);
    const value = mx >= 0 && my >= 0 && mx < m.width && my < m.height
      ? m.data[4 * (my * m.width + mx)]! : mask.defaultColor ?? 0;
    art.data[4 * (y * art.width + x) + 3]! *= value / 255;
  }
}

export function decodePsd(buffer: ArrayBuffer, name: string) {
  initializeCanvas((w, h) => new OffscreenCanvas(w, h) as unknown as HTMLCanvasElement, (w, h) => new ImageData(w, h));
  const psd = readPsd(buffer, { useImageData: true, skipCompositeImageData: true, skipThumbnail: true,
    imageResourcesWhitelist: [], skipLinkedFilesData: true, totalMemoryLimit: 160 * 1024 * 1024 });
  if (psd.bitsPerChannel !== 8 || psd.colorMode !== 3) throw Error('Save the artwork as an 8-bit RGB PSD first.');
  const layers: ArtLayer[] = [], pictures: Art[] = [], notes = new Set<string>();
  const visit = (children: Layer[], parents: Layer[]) => {
    if (parents.length > 32) throw Error('Too many nested PSD groups.');
    let holder: string | undefined;
    for (const l of children) {
      if (l.children) {
        visit(l.children, [...parents, l]); holder = undefined;
        continue;
      }
      const image = l.imageData;
      if (!image || !image.width || !image.height) continue;
      if (layers.length >= 300) throw Error('A puppet can have up to 300 layers.');
      const order = layers.length, id = String(order), sourceName = l.name?.trim() || 'Layer ' + (order + 1);
      const role = psdRole(sourceName);
      const { width, height } = image, left = l.left ?? 0, top = l.top ?? 0;
      const bounds = { x: left / psd.width, y: top / psd.height, width: width / psd.width, height: height / psd.height };
      const art = { width, height, data: new Uint8ClampedArray(image.data) };
      const chain = [...parents, l];
      let opacity = 1;
      for (const parent of chain) {
        if (parent.mask) maskPixels(parent.mask, art, left, top);
        if (parent.effects || parent.vectorMask || parent.adjustment) notes.add('Rasterize live effects, vector masks and adjustments for exact compositing.');
        opacity *= parent.opacity ?? 1;
      }
      pictures.push(art);
      const head = Number(['backHair', 'frontHair', 'face', 'ear', 'eyebrow', 'eyelash', 'eyeWhite', 'eyeClosed', 'iris', 'mouth', 'nose', 'neck'].includes(role));
      const mouthVariant = role !== 'mouth' ? undefined : /open|開|张/.test(sourceName.toLowerCase()) ? 'open' : 'closed';
      if (l.clipping && !holder) throw Error('Merge the clipping group below ' + sourceName + ' before import.');
      if (!l.clipping) holder = id;
      layers.push({
        id, order, sourceName, bounds, role, opacity, blendMode: l.blendMode ?? 'normal', mouthVariant,
        side: 'center', texture: id + '.png', visible: !chain.some((x) => x.hidden),
        clipLayerId: l.clipping ? holder : undefined, mesh: grid(bounds, width, height),
        weights: { head, body: role === 'unknown' ? 0 : 1 - head, gaze: Number(role === 'iris'), physics: /Hair$/.test(role) ? 0.75 : 0 },
      });
    }
  };
  visit(psd.children ?? [], []);
  // Named alternate cels are usually invisible in the PSD's neutral composite.
  for (const layer of layers) {
    if (layer.visible || layer.opacity === 0) continue;
    const side = (l: ArtLayer) => l.bounds.x + l.bounds.width / 2 < 0.5;
    const eye = layer.role === 'eyeClosed' && layers.some((l) => l.visible && l.role === 'eyeWhite' && side(l) === side(layer));
    const mouth = layer.mouthVariant === 'open' && layers.some((l) => l.visible && l.mouthVariant === 'closed');
    if (eye || mouth) {
      layer.visible = true;
      notes.add('Hidden closed-eye or open-mouth alternates are used during expression changes.');
    }
  }
  if (layers.length < 2) throw Error('Choose a layered PSD with at least two painted parts. For a flat drawing, use the picture tool.');
  const project = readLayerProject({ version: 4, name, canvas: { width: psd.width, height: psd.height }, anchors: {}, layers });
  notes.add('PSD motion is estimated from layer names and positions. Check the face, eyes and hair before saving.');
  return { project, pictures, notes: [...notes] };
}

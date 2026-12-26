// Puppet files. Every frame is worked out from its number, not from the clock, so an export never drops one.
import { expressions, Idle, PuppetPlayer, savePuppet, writePsd, zip, type PsdLayer, type Puppet, type Values } from '@character-studio/puppet';
import { download } from '../runtime/capture';
import { usePuppet, viewOf, type PuppetFrame } from './session';

const name = (puppet: Puppet, extension: string) => `${puppet.header.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'puppet'}.${extension}`;
function size(puppet: Puppet, frame: PuppetFrame, height: number) {
  const { left, right, bottom, top } = puppet.header.canvas, shape = frame === 'body' ? (right - left) / (top - bottom) : 1;
  return { width: 2 * Math.round((height * shape) / 2), height };
}
async function stage(puppet: Puppet, frame: PuppetFrame, height: number) {
  const canvas = Object.assign(document.createElement('canvas'), size(puppet, frame, height)), player = await PuppetPlayer.open(canvas, puppet);
  player.view = viewOf(puppet, frame);
  return { canvas, player };
}
const blob = (canvas: HTMLCanvasElement) => new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The picture could not be made.'))), 'image/png'));

/** One loop of quiet motion. The last moments glide back to the first frame, so it repeats without a jump. */
export function loopValues(seed: number, seconds: number, frames: number, base: Values): Values[] {
  const idle = new Idle(seed), at = (t: number) => { const v = idle.at(t); for (const [k, x] of Object.entries(base)) v[k as keyof Values] = k.startsWith('eye') ? Math.max(v[k as keyof Values] ?? 0, x) : (v[k as keyof Values] ?? 0) + x; return v; };
  return Array.from({ length: frames }, (_, i) => {
    const t = (i / frames) * seconds, now = at(t), mix = Math.max(0, (i / frames - 0.75) / 0.25), s = mix * mix * (3 - 2 * mix);
    if (!s) return now;
    const start = at(t - seconds);
    for (const k of Object.keys(now) as (keyof Values)[]) now[k] = now[k]! * (1 - s) + (start[k] ?? 0) * s;
    return now;
  });
}
const held = (): Values => { const { expression, values } = usePuppet.getState(); return { ...expressions[expression].values, ...values }; };

export async function drawLoop(puppet: Puppet, frame: PuppetFrame, height: number, { seconds = 4, fps = 30, seed = 1, base = {} as Values }, each: (canvas: HTMLCanvasElement, index: number, count: number) => unknown) {
  const { canvas, player } = await stage(puppet, frame, height), count = Math.round(seconds * fps), values = loopValues(seed, seconds, count, base);
  try {
    // One silent round first, so the hair is already swinging as it will at the end.
    for (const v of values) { player.values = v; player.draw(1 / fps); }
    for (const [i, v] of values.entries()) { player.values = v; player.draw(1 / fps); await each(canvas, i, count); }
  } finally { player.dispose(); }
  return { width: canvas.width, height: canvas.height, count };
}

export const savePuppetFile = (puppet: Puppet) => download(new Blob([savePuppet(puppet)]), name(puppet, 'mopuppet'));

export async function savePuppetPicture(puppet: Puppet, frame: PuppetFrame) {
  const { canvas, player } = await stage(puppet, frame, 2048);
  try { player.values = held(); player.draw(0); download(await blob(canvas), name(puppet, 'png')); } finally { player.dispose(); }
}

export async function savePuppetSequence(puppet: Puppet, frame: PuppetFrame, progress: (share: number) => void) {
  const files: { name: string; data: Uint8Array }[] = [];
  await drawLoop(puppet, frame, 1080, { seed: usePuppet.getState().seed, base: held() }, async (canvas, i, count) => {
    files.push({ name: `frame_${String(i + 1).padStart(4, '0')}.png`, data: new Uint8Array(await (await blob(canvas)).arrayBuffer()) }); progress((i + 1) / count);
  });
  download(zip(files), name(puppet, 'zip'));
}

/** Frames side by side on one transparent picture, with a small file that says where each one is. */
export async function savePuppetSprites(puppet: Puppet, frame: PuppetFrame, progress: (share: number) => void) {
  const fps = 12, seconds = 2, columns = 6, height = 384, cell = size(puppet, frame, height), count = fps * seconds;
  const sheet = Object.assign(document.createElement('canvas'), { width: cell.width * columns, height: height * Math.ceil(count / columns) }), g = sheet.getContext('2d')!;
  await drawLoop(puppet, frame, height, { seconds, fps, seed: usePuppet.getState().seed, base: held() }, (canvas, i) => { g.drawImage(canvas, (i % columns) * cell.width, Math.floor(i / columns) * height); progress((i + 1) / count); });
  const text = JSON.stringify({ image: 'sprites.png', width: cell.width, height, columns, count, fps, loop: true }, null, 2);
  download(zip([{ name: 'sprites.png', data: new Uint8Array(await (await blob(sheet)).arrayBuffer()) }, { name: 'sprites.json', data: new TextEncoder().encode(text) }]), name(puppet, 'sprites.zip'));
}

/** Records in real time: browsers have no other way to write video. WebM keeps the empty background. */
export async function savePuppetVideo(puppet: Puppet, frame: PuppetFrame, progress: (share: number) => void) {
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('This browser cannot record WebM video. Save a picture sequence instead.');
  const { canvas, player } = await stage(puppet, frame, 1080), seconds = 4, fps = 60, values = loopValues(usePuppet.getState().seed, seconds, seconds * fps, held()), chunks: Blob[] = [];
  for (const v of values) { player.values = v; player.draw(1 / fps); }
  const stream = canvas.captureStream(fps), recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 });
  recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
  const stopped = new Promise((done) => { recorder.onstop = done; });
  try {
    recorder.start();
    const start = performance.now();
    for (let i = -1; i < values.length - 1; ) {
      await new Promise(requestAnimationFrame);
      const next = Math.min(values.length - 1, Math.floor(((performance.now() - start) / 1000) * fps));
      while (i < next) { player.values = values[++i]!; player.draw(1 / fps); }
      progress((i + 1) / values.length);
    }
    recorder.stop(); await stopped;
  } finally { if (recorder.state !== 'inactive') recorder.stop(); for (const t of stream.getTracks()) t.stop(); player.dispose(); }
  download(new Blob(chunks, { type: 'video/webm' }), name(puppet, 'webm'));
}

const depth = (role: string, id: string) => (role === 'hair' ? (/ back/.test(id) ? 0 : 8) : ({ body: 1, clothing: 2, mouth: 4, eyes: 3, face: 5, lashes: 6, prop: 7 } as Record<string, number>)[role] ?? 7);
/** Every layer on its own, hidden areas included, for painting on in another program. */
export async function puppetPsd(puppet: Puppet, height = 3072): Promise<Blob> {
  const { canvas, player } = await stage(puppet, 'body', height), { width } = canvas, copy = Object.assign(document.createElement('canvas'), { width, height }), g = copy.getContext('2d', { willReadFrequently: true })!;
  const take = () => { player.draw(0); g.clearRect(0, 0, width, height); g.drawImage(canvas, 0, 0); return g.getImageData(0, 0, width, height).data; };
  try {
    player.physics = false;
    const layers: PsdLayer[] = [];
    for (const { part } of [...puppet.layers].sort((a, b) => depth(a.part.role, a.part.id) - depth(b.part.role, b.part.id))) {
      player.only(new Set([part.id]));
      const all = take();
      let left = width, right = -1, top = height, bottom = -1;
      for (let y = 0, i = 3; y < height; y++) for (let x = 0; x < width; x++, i += 4) if (all[i]) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; bottom = y; }
      if (right < 0) continue;
      const w = right - left + 1, h = bottom - top + 1, pixels = new Uint8ClampedArray(4 * w * h);
      for (let y = 0; y < h; y++) pixels.set(all.subarray(4 * ((top + y) * width + left), 4 * ((top + y) * width + left + w)), 4 * y * w);
      layers.push({ name: part.id, left, top, width: w, height: h, pixels, visible: part.visible });
    }
    player.only(null);
    return writePsd(width, height, layers, take());
  } finally { player.dispose(); }
}
export const savePuppetPsd = async (puppet: Puppet) => download(await puppetPsd(puppet), name(puppet, 'psd'));

// Puppet files. Every frame is worked out from its number, not from the clock, so an export never drops one.
import { safetyPoses, armPoses, durationOf, samplePerformance, type Performance2D, Idle, PuppetPlayer, savePuppet, zip, type Puppet, type Values } from '@character-studio/puppet';
import { download } from '../runtime/capture';
import { currentValues, usePuppet, viewOf, type PuppetFrame } from './session';

const name = (puppet: Puppet, extension: string) => `${puppet.header.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'puppet'}.${extension}`;
function size(puppet: Puppet, frame: PuppetFrame, height: number) {
  const { left, right, bottom, top } = puppet.header.canvas, shape = frame === 'body' ? (right - left) / (top - bottom) : 1;
  return { width: 2 * Math.round((height * shape) / 2), height };
}
async function stage(puppet: Puppet, frame: PuppetFrame, height: number, dimensions = size(puppet, frame, height)) {
  if (dimensions.width < 1 || dimensions.width > 8192 || dimensions.width * dimensions.height > 16_777_216) throw Error('Choose a smaller framing to export this canvas.');
  const canvas = Object.assign(document.createElement('canvas'), dimensions), player = await PuppetPlayer.open(canvas, puppet);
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
const held = () => currentValues();
function activeTake() {
  const { take } = usePuppet.getState();
  return take.keys.length > 1 && durationOf(take) > 0 ? take : undefined;
}
const takeValues = (take: Performance2D, fps: number) =>
  Array.from({ length: Math.max(1, Math.round(durationOf(take) * fps)) }, (_, i) => samplePerformance(take, i / fps));

export async function drawLoop(puppet: Puppet, frame: PuppetFrame, height: number, { seconds = 4, fps = 30, seed = 1, base = {} as Values, take = undefined as Performance2D | undefined }, each: (canvas: HTMLCanvasElement, index: number, count: number) => unknown) {
  const { canvas, player } = await stage(puppet, frame, height), values = take ? takeValues(take, fps) : loopValues(seed, seconds, Math.round(seconds * fps), base), count = values.length;
  try {
    // One silent round first, so the hair is already swinging as it will at the end.
    if (!take) for (const v of values) { player.values = v; player.draw(1 / fps); }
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
  let total = 0;
  await drawLoop(puppet, frame, 1080, { take: activeTake(), seed: usePuppet.getState().seed, base: held() }, async (canvas, i, count) => {
    const data = new Uint8Array(await (await blob(canvas)).arrayBuffer());
    total += data.byteLength;
    if (total > 256 * 1024 * 1024) throw Error('This sequence exceeds 256 MB. Shorten the take or export WebM.');
    files.push({ name: `frame_${String(i + 1).padStart(4, '0')}.png`, data }); progress((i + 1) / count);
  });
  download(zip(files), name(puppet, 'zip'));
}

/** Frames side by side on one transparent picture, with a small file that says where each one is. */
export async function savePuppetSprites(puppet: Puppet, frame: PuppetFrame, progress: (share: number) => void) {
  const take = activeTake(), fps = 12, seconds = take ? durationOf(take) : 2, height = 384;
  const cell = size(puppet, frame, height), count = Math.max(1, Math.round(fps * seconds));
  const columns = take ? Math.max(1, Math.ceil(Math.sqrt(count * height / cell.width))) : 6;
  if (cell.width * columns > 8192 || Math.ceil(count / columns) * height > 8192 || cell.width * columns * Math.ceil(count / columns) * height > 32_000_000) {
    throw Error('This take is too large for a sprite sheet. Shorten the take or use a PNG sequence.');
  }
  const sheet = Object.assign(document.createElement('canvas'), { width: cell.width * columns, height: height * Math.ceil(count / columns) }), g = sheet.getContext('2d')!;
  await drawLoop(puppet, frame, height, { seconds, fps, take, seed: usePuppet.getState().seed, base: held() }, (canvas, i) => { g.drawImage(canvas, (i % columns) * cell.width, Math.floor(i / columns) * height); progress((i + 1) / count); });
  const text = JSON.stringify({ image: 'sprites.png', width: cell.width, height, columns, count, fps, loop: !take }, null, 2);
  download(zip([{ name: 'sprites.png', data: new Uint8Array(await (await blob(sheet)).arrayBuffer()) }, { name: 'sprites.json', data: new TextEncoder().encode(text) }]), name(puppet, 'sprites.zip'));
}

/** Records in real time: browsers have no other way to write video. WebM keeps the empty background. */
export async function savePuppetVideo(puppet: Puppet, frame: PuppetFrame, progress: (share: number) => void) {
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('This browser cannot record WebM video. Save a picture sequence instead.');
  const { canvas, player } = await stage(puppet, frame, 1080), seconds = 4, fps = 60, take = activeTake(), values = take ? takeValues(take, fps) : loopValues(usePuppet.getState().seed, seconds, seconds * fps, held()), chunks: Blob[] = [];
  if (!take) for (const v of values) { player.values = v; player.draw(1 / fps); }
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

export const puppetPsd = async (puppet: Puppet, height?: number) =>
  (await import('./artwork')).renderArtwork(puppet, { height });

export async function saveLoomKit(puppet: Puppet, progress: (share: number) => void) {
  const { renderArtwork } = await import('./artwork');
  const kit = await renderArtwork(puppet, { loom: true, progress, take: activeTake() });
  download(kit, name(puppet, 'puppetloom.zip'));
}

export const savePuppetPsd = async (puppet: Puppet) => download(await puppetPsd(puppet), name(puppet, 'psd'));

/** One still per diagnostic pose, with idle and secondary motion stopped. */
export async function savePoseSheet(puppet: Puppet, frame: PuppetFrame) {
  const poses = Object.entries({ ...safetyPoses, ...(puppet.header.arms?.some(Boolean) && armPoses) });
  const width = 400, height = 448, columns = 4;
  const sheet = Object.assign(document.createElement('canvas'), { width: columns * width, height: height * Math.ceil(poses.length / columns) });
  const g = sheet.getContext('2d')!, { canvas, player } = await stage(puppet, frame, width);
  const problems = new Set(usePuppet.getState().findings.map((f) => f.pose));
  try {
    player.physics = false;
    g.fillStyle = '#14111f'; g.fillRect(0, 0, sheet.width, sheet.height);
    g.font = '500 19px system-ui';
    for (const [i, [label, values]] of poses.entries()) {
      const x = (i % columns) * width, y = Math.floor(i / columns) * height;
      const scale = (width - 16) / Math.max(canvas.width, canvas.height);
      player.values = values; player.draw(0);
      g.fillStyle = '#30293e'; g.fillRect(x + 4, y + 4, width - 8, width - 8);
      g.drawImage(canvas, x + (width - scale * canvas.width) / 2, y + (width - scale * canvas.height) / 2, scale * canvas.width, scale * canvas.height);
      g.fillStyle = problems.has(label) ? '#ffc882' : '#f3efff';
      g.fillText((problems.has(label) ? 'Check · ' : '') + label, x + 13, y + width + 27, width - 24);
    }
    download(await blob(sheet), name(puppet, 'poses.png'));
  } finally { player.dispose(); }
}

/** Embed only the current puppet, the chosen pose and its recorded motion. No device access in the exported file. */
export async function savePuppetViewer(puppet: Puppet) {
  const [{default: template}, {pageData, renderPage}] = await Promise.all([import('virtual:puppet-page'), import('./portable/page')]);
  const take = activeTake();
  const member = pageData(savePuppet(puppet), { take, pose: currentValues() });
  download(new Blob([renderPage(template, [member])], { type: 'text/html' }), name(puppet, 'html'));
}

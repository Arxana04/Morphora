import { readFront } from './readFront';
import { finishPuppet, rigPicture } from './rigPicture';
import { splitPicture } from './split';

/** One front picture to a puppet file. Everything runs in this browser. */
export async function puppetFromPicture(blob: Blob, name: string, progress: (step: string) => void = () => {}, /** How far the picture was enlarged. Its edges are as many pixels softer. */ enlarged = 1): Promise<{ file: Uint8Array<ArrayBuffer>; notes: string[] }> {
  const pause = () => new Promise((r) => setTimeout(r));
  progress('Finding the face and hair'); const front = await readFront(blob);
  progress('Cutting the picture into layers'); await pause(); const split = splitPicture({ ...front, soft: enlarged > 1 ? 1 + enlarged : front.soft });
  progress('Building the meshes'); await pause(); const { input, atlas } = rigPicture(split, name);
  const canvas = new OffscreenCanvas(atlas.size, atlas.size); canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(atlas.art.data), atlas.size, atlas.size), 0, 0);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  progress('Testing the poses'); await pause();
  return { file: finishPuppet(input, { type: 'image/png', bytes, size: atlas.size }), notes: split.notes };
}

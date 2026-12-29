import { importLayers } from './layered';

self.onmessage = async ({ data }: MessageEvent<{ files: File[]; cover: boolean }>) => {
  try {
    const result = await importLayers(data.files, (busy) => self.postMessage({ busy }), data.cover);
    self.postMessage(result, { transfer: [result.file.buffer] });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not import the artwork.' });
  }
};

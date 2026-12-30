import { importLayers } from './layered';

self.onmessage = async (event: MessageEvent<{ files: File[]; cover: boolean }>) => {
  // Dedicated workers receive an empty origin from their owning context.
  if (event.origin !== '' && event.origin !== self.location.origin) return;
  const { data } = event;
  try {
    const result = await importLayers(data.files, (busy) => self.postMessage({ busy }), data.cover);
    self.postMessage(result, { transfer: [result.file.buffer] });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not import the artwork.' });
  }
};

import { buildLive } from './rig';

self.onmessage = async ({ data }: MessageEvent<{ image: Blob; name: string }>) => {
  try {
    const result=await buildLive(data.image,data.name,(step)=>self.postMessage({step}));
    self.postMessage(result,{transfer:[result.file.buffer]});
  } catch (error) { self.postMessage({ error:error instanceof Error ? error.message : 'Could not rig this drawing.' }); }
};

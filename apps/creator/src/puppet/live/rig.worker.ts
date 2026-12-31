import { buildLive } from './rig';

self.onmessage = async (event: MessageEvent<{ image: Blob; name: string }>) => {
  // Dedicated workers receive an empty origin from their owning context.
  if (event.origin !== '' && event.origin !== self.location.origin) return;
  const { data } = event;
  try {
    const result=await buildLive(data.image,data.name,(step)=>self.postMessage({step}));
    self.postMessage(result,{transfer:[result.file.buffer]});
  } catch (error) { self.postMessage({ error:error instanceof Error ? error.message : 'Could not rig this drawing.' }); }
};

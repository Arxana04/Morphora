import { PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from 'pose-runtime/vision_wasm_internal.js?url';
import wasmBinaryPath from 'pose-runtime/vision_wasm_internal.wasm?url';
import { sha256 } from '@character-studio/shared-types';
import type { Frame } from './motion';

const MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export async function capture(file: File, signal: AbortSignal, report: (s: string) => void) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const type = ['video/mp4', 'video/webm', 'video/quicktime'].find((t) => t === file.type);
  if (!type || file.size === 0) throw Error('Choose a non-empty MP4, WebM or MOV video.');
  // Use a browser-created media blob with an allowlisted MIME type. No filename
  // or user-supplied URL is interpreted as a resource address.
  const url = URL.createObjectURL(file.slice(0, file.size, type));
  let tracker: PoseLandmarker | undefined;
  function wait(event: string) {
    return new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const timeout = setTimeout(fail, 15000);
      function clean() {
        clearTimeout(timeout);
        video.removeEventListener(event, done);
        video.removeEventListener('error', fail);
        signal.removeEventListener('abort', fail);
      }
      function done() {
        clean();
        resolve();
      }
      function fail() {
        clean();
        reject(Error('Cannot decode this video. Try an MP4 or WebM file.'));
      }
      video.addEventListener(event, done);
      video.addEventListener('error', fail);
      signal.addEventListener('abort', fail);
    });
  }
  try {
    const source = new URL(url);
    if (source.protocol !== 'blob:' || source.origin !== location.origin)
      throw Error('Invalid local media source.');
    const ready = wait('loadeddata');
    video.src = source.href;
    await ready;
    if (!(video.duration >= 0.5 && video.duration <= 10))
      throw Error('Choose a clip between 0.5 and 10 seconds.');
    report('Loading pose model…');
    const res = await fetch(MODEL, { signal });
    if (!res.ok) throw Error('Pose model download failed.');
    const data = await res.arrayBuffer();
    if ((await sha256(data)) !== '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a')
      throw Error('Unrecognized pose model revision.');
    tracker = await PoseLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        baseOptions: { modelAssetBuffer: new Uint8Array(data) },
        runningMode: 'VIDEO',
        numPoses: 1,
      },
    );
    const frames: Frame[] = [];
    const count = Math.ceil(video.duration * 24);
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const time = i / 24;
      if (i) {
        const seek = wait('seeked');
        video.currentTime = time;
        await seek;
      }
      const result = tracker.detectForVideo(video, Math.round(time * 1000));
      const points = result.worldLandmarks[0],
        image = result.landmarks[0];
      if (points && image)
        frames.push({
          time,
          points,
          screen: image.map(({ x, y }) => ({ x: (x * video.videoWidth) / video.videoHeight, y })),
          floorY: Math.max(image[27]!.y, image[28]!.y),
          hipY: (image[23]!.y + image[24]!.y) / 2,
        });
      report('Tracking motion · ' + Math.round((100 * (i + 1)) / count) + '%');
    }
    if (frames.length < count * 0.85)
      throw Error('Tracking lost. Use one person with feet and hands in view.');
    return frames;
  } finally {
    tracker?.close();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

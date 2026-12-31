// Google MediaPipe models that find a face, a person and hair. They run in the
// browser: the models are downloaded once, the photo never leaves the device.
import { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderPath from 'pose-runtime/vision_wasm_internal.js?url';
import wasmBinaryPath from 'pose-runtime/vision_wasm_internal.wasm?url';
import { sha256 } from '@character-studio/shared-types';

const HOST = 'https://storage.googleapis.com/mediapipe-models/';
/** Pinned revisions, all Apache-2.0. Together 4.8 MB. */
export const PHOTO_MODELS = {
  face: { url: HOST + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task', sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff' },
  person: { url: HOST + 'image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite', sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b' },
  hair: { url: HOST + 'image_segmenter/hair_segmenter/float32/1/hair_segmenter.tflite', sha256: '2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84' },
} as const;
const CACHE = 'morphora-photo-models-1';

async function load({ url, sha256: expected }: { url: string; sha256: string }): Promise<Uint8Array> {
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE).catch(() => null);
  const kept = await cache?.match(url);
  const get = () => fetch(url, { signal: AbortSignal.timeout(30_000) });
  // One more try: a single dropped connection should not cost the whole face.
  const response = kept ?? (await get().then((r) => (r.ok ? r : get()), get));
  if (!response.ok) throw new Error('A face model could not be downloaded.');
  const bytes = await response.arrayBuffer();
  if ((await sha256(bytes)) !== expected) {
    await cache?.delete(url);
    throw new Error('A face model did not match its pinned version.');
  }
  if (!kept) await cache?.put(url, new Response(bytes)).catch(() => undefined);
  return new Uint8Array(bytes);
}

export interface PhotoModels {
  face: FaceLandmarker;
  person: ImageSegmenter;
  hair: ImageSegmenter;
}
let ready: Promise<PhotoModels> | null = null;

export function photoModels(): Promise<PhotoModels> {
  ready ??= (async () => {
    const wasm = { wasmLoaderPath, wasmBinaryPath };
    const [face, person, hair] = await Promise.all([load(PHOTO_MODELS.face), load(PHOTO_MODELS.person), load(PHOTO_MODELS.hair)]);
    return {
      face: await FaceLandmarker.createFromOptions(wasm, { baseOptions: { modelAssetBuffer: face }, runningMode: 'IMAGE', numFaces: 1, minFaceDetectionConfidence: 0.3, minFacePresenceConfidence: 0.3 }),
      person: await ImageSegmenter.createFromOptions(wasm, { baseOptions: { modelAssetBuffer: person }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true }),
      hair: await ImageSegmenter.createFromOptions(wasm, { baseOptions: { modelAssetBuffer: hair }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false }),
    };
  })();
  // A failed download may succeed on the next try.
  ready.catch(() => (ready = null));
  return ready;
}

/** A separate VIDEO instance keeps the photo inspector's IMAGE detector and timestamps untouched. */
export async function performanceFaceModel() {
  const modelAssetBuffer = await load(PHOTO_MODELS.face);
  return FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetBuffer }, runningMode: 'VIDEO', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    minFaceDetectionConfidence: .5, minFacePresenceConfidence: .5, minTrackingConfidence: .5,
  });
}

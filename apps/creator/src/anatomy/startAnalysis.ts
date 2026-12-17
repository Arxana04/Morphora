import type { BodyState, BodyProfile } from '@character-studio/cloth-engine';
export function startAnalysis(
  snapshot: BodyState,
  full: boolean,
  before: BodyState | undefined,
  compare: (values: BodyProfile['measurements'] | null) => void,
) {
  const worker = new Worker(new URL('./cloth.worker.ts', import.meta.url), { type: 'module' });
  let cancel = () => worker.terminate();
  const result = new Promise<BodyProfile>((resolve, reject) => {
    cancel = () => {
      worker.terminate();
      reject(Error('Cancelled'));
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(Error(e.message || 'Analysis worker failed'));
    };
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) return reject(Error(data.error));
      compare(data.original);
      resolve(data.profile);
    };
    worker.postMessage({ state: snapshot, before, full });
  });
  return { result, cancel };
}

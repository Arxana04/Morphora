import { analyze, type BodyState } from '@character-studio/cloth-engine';

self.onmessage = ({ data, origin }: MessageEvent<{ state: BodyState; before?: BodyState; full: boolean }>) => {
  // Dedicated-worker messages carry an empty origin; refuse anything from another origin.
  if (origin && origin !== self.location.origin) return;
  try {
    const profile = analyze(data.state, data.full);
    const original = data.before ? analyze(data.before).measurements : null;
    self.postMessage({ profile, original });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};

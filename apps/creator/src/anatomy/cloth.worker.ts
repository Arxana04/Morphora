import { analyze, type BodyState } from '@character-studio/cloth-engine';

self.onmessage = ({ data }: { data: { state: BodyState; before?: BodyState; full: boolean } }) => {
  try {
    const profile = analyze(data.state, data.full);
    const original = data.before ? analyze(data.before).measurements : null;
    self.postMessage({ profile, original });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};

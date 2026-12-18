import { revision, type BodyState } from './state.js';
import type { BodyProfile } from './profile.js';

/** Instance-local scheduling. Discard pending work on switch, edit or disposal. */
export class AnalysisScheduler {
  private generation = 0;
  private cache = new Map<string, BodyProfile>();
  private abort?: () => void;
  cancel() {
    this.generation++;
    this.abort?.();
    this.abort = undefined;
  }
  clear() {
    this.cancel();
    this.cache.clear();
  }
  async request(
    state: BodyState,
    full: boolean,
    start: (state: BodyState, full: boolean) => { result: Promise<BodyProfile>; cancel: () => void },
  ) {
    this.cancel();
    const ticket = this.generation;
    const shape = revision(state).shape;
    const key = shape + ':' + full;
    const cached = this.cache.get(key);
    if (cached) {
      const copy = structuredClone(cached);
      copy.geometry.primitives = structuredClone(state.primitives);
      return copy;
    }
    const job = start(structuredClone(state), full);
    this.abort = () => job.cancel();
    try {
      const profile = await job.result;
      if (ticket !== this.generation || revision(state).shape !== shape) return null;
      if (profile.revision.shape !== shape || full !== (profile.geometry.contacts !== null))
        throw Error('Mismatched analysis result');
      if (this.cache.size >= 2) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, structuredClone(profile));
      return profile;
    } catch (error) {
      if (ticket === this.generation) throw error;
      return null;
    } finally {
      if (ticket === this.generation) this.abort = undefined;
    }
  }
}

import { afterEach, describe, expect, it } from 'vitest';
import { holdMotion } from '../../apps/creator/src/photo/holdMotion';
import { ATTACK } from '../../apps/creator/src/aniguard/attack';
import { tapAttack, useMotion } from '../../apps/creator/src/runtime/alexMotion';

const choose = (clip: string) => useMotion.setState({ clip, playing: !!clip, fraction: 0, seek: 0 });
const now = () => { const { clip, playing } = useMotion.getState(); return { clip, playing }; };
afterEach(() => useMotion.setState({ clip: '', playing: false, fraction: 0, seek: null, taps: 0 }));

describe('holding the motion while a character is measured', () => {
  it('continues the motion that was playing', () => {
    choose('Walk');
    const release = holdMotion();
    expect(now()).toEqual({ clip: '', playing: false });
    release();
    expect(now()).toEqual({ clip: 'Walk', playing: true });
  });
  it('lets a motion chosen meanwhile wait, and starts only the last one', () => {
    const release = holdMotion();
    for (const clip of ['Run', 'Jump']) {
      choose(clip);
      expect(now()).toEqual({ clip: '', playing: false });
    }
    release();
    expect(now()).toEqual({ clip: 'Jump', playing: true });
  });
  it('stays at rest when rest was chosen last', () => {
    choose('Walk');
    const release = holdMotion();
    choose('Run');
    choose('');
    release();
    expect(now()).toEqual({ clip: '', playing: false });
  });
  it('keeps the taps of an attack and stops listening afterwards', () => {
    const release = holdMotion();
    tapAttack();
    expect(useMotion.getState().clip).toBe('');
    release();
    expect(useMotion.getState()).toMatchObject({ clip: ATTACK, taps: 1 });
    choose('Run');
    expect(now()).toEqual({ clip: 'Run', playing: true });
  });
});

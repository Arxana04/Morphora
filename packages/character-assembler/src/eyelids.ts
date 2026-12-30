import type { FacePose } from '@character-studio/shared-types';

/** Resolve competing channels before sampling either portrait or morph targets. */
export function resolveEyelids(face: FacePose) {
  const corrections: string[] = [];
  function unit(key: keyof FacePose) {
    const raw = face[key] ?? 0;
    if (!Number.isFinite(raw)) throw new RangeError(`Invalid face weight ${key}`);
    const value = Math.min(1, Math.max(0, raw));
    if (value !== raw) corrections.push(key);
    return value;
  }
  const squint = unit('eyeSquint');
  const left = Math.max(unit('eyeCloseLeft'), squint * 0.36);
  const right = Math.max(unit('eyeCloseRight'), squint * 0.36);
  const relax = unit('eyeRelax');
  const wide = unit('eyeWide');
  const opening = wide * (1 - Math.max(relax, squint, Math.min(left, right)));
  if (opening !== wide) corrections.push('eyeWide');
  const look = face.lookX ?? 0;
  if (!Number.isFinite(look)) throw new RangeError('Invalid horizontal gaze');
  const gaze = -(face.lookY ?? 0);
  if (!Number.isFinite(gaze)) throw new RangeError('Invalid vertical gaze');
  return {
    left,
    right,
    relax,
    opening,
    corrections,
    look: Math.max(-1, Math.min(1, look)),
    contact: 0.15 * relax,
    gaze: Math.max(-1, Math.min(1, gaze)),
    cheek: unit('cheekLift'),
    tilt: unit('browFrown') - unit('browInnerUp'),
  };
}

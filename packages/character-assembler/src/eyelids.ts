import { resolveFacialActions, type FacePose } from '@character-studio/shared-types';

/** Resolve competing channels before sampling either portrait or morph targets. */
export function resolveEyelids(face: FacePose, actions = resolveFacialActions(face)) {
  const corrections: string[] = [];
  function unit(key: keyof FacePose) {
    const raw = face[key] ?? 0;
    if (!Number.isFinite(raw)) throw new RangeError(`Invalid face weight ${key}`);
    const value = Math.min(1, Math.max(0, raw));
    if (value !== raw) corrections.push(key);
    return value;
  }
  const squint = unit('eyeSquint');
  const left = actions.eyeCloseLeft ?? 0;
  const right = actions.eyeCloseRight ?? 0;
  const relax = unit('eyeRelax');
  const wide = unit('eyeWide');
  const opening = wide * (1 - Math.max(relax, squint, Math.min(left, right)));
  if (opening !== wide) corrections.push('eyeWide');
  const look = face.lookX ?? 0;
  if (!Number.isFinite(look)) throw new RangeError('Invalid horizontal gaze');
  const gaze = -(face.lookY ?? 0);
  if (!Number.isFinite(gaze)) throw new RangeError('Invalid vertical gaze');
  const side = (key: 'Left' | 'Right') => {
    const inner = actions[`browInner${key}`] ?? 0;
    const outer = actions[`browOuter${key}`] ?? 0;
    return {
      opening: (actions[`eyeWide${key}`] ?? 0) * (1 - relax),
      cheek: actions[`cheekLift${key}`] ?? 0,
      tilt: Math.max(-1, Math.min(1, (outer - inner) * .75)),
    };
  };
  return {
    Left: side('Left'), Right: side('Right'),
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

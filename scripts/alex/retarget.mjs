import { Quaternion } from 'three';
// The old thumb segments overlap in bind space. The continuous thumb web has
// less opposition travel. Keep the source timeline and spread flexion over all joints.
export function retargetAlexClip(clip, hipsY) {
  for (const track of clip.tracks) {
    if (track.name === 'Hips.position') {
      for (let i = 1; i < track.values.length; i += 3)
        track.values[i] += hipsY - 0.96;
    }
    track.name = track.name.replace(
      /^([LR])(UpperArm|LowerArm|Shoulder|Hand|UpperLeg|LowerLeg|Foot|Toes)\./,
      (_, s, b) => (s === 'L' ? 'Left' : 'Right') + b + '.',
    );
    // Leave room for the wider palm, heel and posterior calf in the older
    // directional clips. Preserve key times and use symmetric local offsets.
    const limb = track.name.match(
      /^(Left|Right)(UpperArm|UpperLeg|LowerLeg)\.quaternion$/,
    );
    if (limb) {
      const side = limb[1] === 'Left' ? 1 : -1;
      const lateral = /_Left$|_Right$/.test(clip.name);
      const outward = lateral
        ? limb[2] === 'UpperArm'
          ? 0.065
          : limb[2] === 'UpperLeg'
            ? 0.026
            : 0
        : 0;
      const offset = new Quaternion().setFromAxisAngle(
        { x: 0, y: 0, z: 1 },
        side * outward,
      );
      for (let i = 0; i < track.values.length; i += 4) {
        const q = new Quaternion().fromArray(track.values, i);
        if (limb[2] === 'LowerLeg') {
          const angle = q.angleTo(new Quaternion());
          if (angle > 1.92) q.slerp(new Quaternion(), 1 - 1.92 / angle);
        }
        q.premultiply(offset).normalize().toArray(track.values, i);
      }
    }
    const finger = track.name.match(
      /^[LR](Thumb|Index|Middle|Ring|Little)(\d)\.quaternion$/,
    );
    if (!finger) continue;
    const q = new Quaternion();
    for (let i = 0; i < track.values.length; i += 4) {
      const angle = new Quaternion()
        .fromArray(track.values, i)
        .angleTo(new Quaternion());
      const travel = Math.min(1, 0.65 / Math.max(angle, 0.001));
      q.identity().slerp(new Quaternion().fromArray(track.values, i), travel);
      if (finger[1] === 'Thumb') {
        q.x = 0;
        q.y = 0;
        q.normalize();
      }
      q.toArray(track.values, i);
    }
  }
  return clip;
}

import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const ATTACK = 'Basic_Ninja_Attack_1';
export type Phase = 'Ready' | 'Drawing' | 'Striking' | 'Guard' | 'Sheathing';
export const drawTime = 0.84;
const strikeTime = 0.62;

// Keep an input buffer so a tap during a draw or recovery is never lost.
export class AttackCycle {
  phase: Phase = 'Ready';
  time = 0;
  quiet = 0;
  queued = 0;
  hits = 0;
  tap() {
    this.queued++;
    this.quiet = 0;
    if (this.phase === 'Ready' || this.phase === 'Sheathing') {
      this.time = this.phase === 'Ready' ? 0 : drawTime - this.time;
      this.phase = 'Drawing';
    }
  }
  advance(dt: number) {
    while (dt > 0 && this.phase !== 'Ready') {
      if (this.phase === 'Guard' && this.queued) {
        this.queued--;
        this.phase = 'Striking';
        this.time = 0;
      }
      const limit =
        this.phase === 'Guard'
          ? this.time + Math.max(0, 10 - this.quiet)
          : this.phase === 'Striking'
            ? strikeTime
            : drawTime;
      const step = Math.min(dt, limit - this.time);
      if (
        this.phase === 'Striking' &&
        this.time < 0.28 &&
        this.time + step >= 0.28
      )
        this.hits++;
      this.time += step;
      this.quiet += step;
      dt -= step;
      if (this.time < limit) break;
      this.time = 0;
      if (this.phase === 'Sheathing') this.phase = 'Ready';
      else if (this.phase === 'Guard') this.phase = 'Sheathing';
      else this.phase = 'Guard';
    }
  }
}

const smooth = (t: number, a: number, b: number) =>
  T.MathUtils.smoothstep(t, a, b);
const rad = T.MathUtils.degToRad;

// Pitch and yaw, then left and right arm pitch, spread, flexion and swivel.
// Draw with the pouch-side hand, pass across the body and lead with the right.
const ready = [2, 0, 5, 6, 11, 5, 1, 11, 0, 0];
const reach = [4, 0, 3, 0, 6, 8, 4, 17, 0, 0];
const lift = [7, 0, 21, 16, 82, 0, 8, 70, -12, 24];
const transfer = [9, 0, -5, 5, 90, -5, 5, 90, -29, 29];
const guard = [18, 14, 6, 28, 89, -10, 27, 122, -12, 20];
const windup = [8, -21, -33, 10, 60, 11, 38, 106, 6, 4];
const contact = [17, 24, 16, 14, 65, -74, 8, 36, -17, -8];
const follow = [15, 32, 21, 12, 70, -48, -3, 47, -17, 11];
function blend(a: number[], b: number[], t: number) {
  return a.map((v, i) => T.MathUtils.lerp(v, b[i]!, t));
}

function equipment() {
  const group = new T.Group();
  const make = (
    parent: T.Object3D,
    geometry: T.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const obj = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, roughness: 0.7 }),
    );
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  };
  const box = (
    parent: T.Object3D,
    w: number,
    h: number,
    d: number,
    r: number,
    c: number,
    x: number,
    y: number,
    z: number,
  ) => make(parent, new RoundedBoxGeometry(w, h, d, 2, r), c, x, y, z);
  const pouch = new T.Group(),
    knife = new T.Group(),
    dummy = new T.Group();
  group.add(pouch, knife, dummy);
  pouch.name = 'Left thigh pouch';
  knife.name = 'Kunai';
  dummy.name = 'Sparring target';
  const ink = 0x191b2a,
    slate = 0x414860,
    band = 0xb2afaa,
    red = 0xb74339;
  for (const y of [-0.282, -0.383]) {
    const strap = make(
      pouch,
      new T.CylinderGeometry(0.096, 0.086, 0.041, 32),
      ink,
      0,
      y,
    );
    strap.scale.x = y < -0.32 ? 0.66 : 0.82;
    strap.scale.z = y < -0.32 ? 0.76 : 0.94;
    make(
      pouch,
      new T.CylinderGeometry(0.097, 0.087, 0.024, 32),
      band,
      0,
      y,
    ).scale.copy(strap.scale);
  }
  box(pouch, 0.072, 0.176, 0.128, 0.018, ink, 0.092, -0.333, 0);
  box(pouch, 0.045, 0.137, 0.118, 0.014, slate, 0.116, -0.341, 0);
  box(pouch, 0.025, 0.062, 0.126, 0.011, 0x292e44, 0.136, -0.284, 0);
  box(pouch, 0.012, 0.058, 0.027, 0.004, ink, 0.15, -0.301, 0);
  make(
    pouch,
    new T.CylinderGeometry(0.009, 0.009, 0.006, 12),
    0xc6b591,
    0.158,
    -0.315,
  ).rotation.z = Math.PI / 2;
  // Grip centre at the origin, blade along local -Y.
  make(knife, new T.CylinderGeometry(0.01, 0.01, 0.118, 12), ink);
  for (let i = -4; i <= 4; i++)
    make(
      knife,
      new T.CylinderGeometry(0.011, 0.011, 0.009, 12),
      0xe5ded1,
      0,
      i * 0.011,
    ).rotation.z = 0.16;
  make(
    knife,
    new T.TorusGeometry(0.022, 0.005, 8, 24),
    0x33394b,
    0,
    0.078,
  ).rotation.y = Math.PI / 2;
  make(knife, new T.CylinderGeometry(0.021, 0.021, 0.012, 12), ink, 0, -0.058);
  const blade = new T.OctahedronGeometry(1);
  const v = blade.attributes.position!;
  for (let i = 0; i < v.count; i++)
    v.setXYZ(
      i,
      v.getX(i) * 0.012,
      v.getY(i) > 0 ? -0.06 : v.getY(i) < 0 ? -0.235 : -0.104,
      v.getZ(i) * 0.039,
    );
  blade.computeVertexNormals();
  make(knife, blade, 0x8795af);
  // A masked, padded sparring dummy with a marked contact point.
  make(dummy, new T.CylinderGeometry(0.18, 0.21, 0.065, 32), ink, 0, 0.033);
  make(dummy, new T.CylinderGeometry(0.041, 0.052, 0.92, 16), slate, 0, 0.51);
  box(dummy, 0.32, 0.46, 0.22, 0.08, ink, 0, 1.04, 0);
  box(dummy, 0.39, 0.15, 0.2, 0.066, slate, 0, 1.19, 0);
  box(dummy, 0.19, 0.226, 0.194, 0.08, ink, 0, 1.378, 0);
  box(dummy, 0.168, 0.034, 0.017, 0.008, red, 0, 1.397, -0.092);
  for (const s of [-1, 1]) {
    box(
      dummy,
      0.052,
      0.009,
      0.008,
      0.003,
      0xffdaa1,
      s * 0.045,
      1.398,
      -0.102,
    ).rotation.z = s * 0.14;
    box(
      dummy,
      0.102,
      0.306,
      0.13,
      0.046,
      0x2b3045,
      s * 0.193,
      1.046,
      0,
    ).rotation.z = s * 0.18;
  }
  const mark = make(
    dummy,
    new T.CylinderGeometry(0.092, 0.092, 0.022, 32),
    red,
    0,
    1.094,
    -0.114,
  );
  mark.name = 'Strike pad';
  mark.rotation.x = Math.PI / 2;
  make(
    dummy,
    new T.TorusGeometry(0.059, 0.006, 6, 32),
    0xffd8b5,
    0,
    1.094,
    -0.127,
  );
  // Targets on the back and sides keep the hit reaction visible while orbiting.
  const rear = make(
    dummy,
    new T.CylinderGeometry(0.085, 0.085, 0.018, 32),
    red,
    0,
    1.094,
    0.114,
  );
  rear.material.dispose();
  rear.material = mark.material;
  rear.rotation.x = Math.PI / 2;
  make(
    dummy,
    new T.TorusGeometry(0.056, 0.006, 6, 32),
    0xffd8b5,
    0,
    1.094,
    0.126,
  );
  box(dummy, 0.196, 0.028, 0.198, 0.014, 0x8e302d, 0, 1.397, 0);
  return { group, pouch, knife, dummy, mark };
}

export function createAttack(root: T.Object3D) {
  const cycle = new AttackCycle();
  const get = (name: string) => root.getObjectByName(name)!;
  const hips = get('Hips'),
    base = hips.parent!,
    thigh = get('LeftUpperLeg'),
    hand = get('LeftHand');
  const rest = hips.position.clone();
  const { group, pouch, knife, dummy, mark } = equipment();
  // Keep preview equipment out of the character hierarchy and saved wardrobe.
  root.parent!.add(group);
  const saved = new Map<T.Object3D, T.Quaternion>();
  function rotate(name: string, x: number, y = 0, z = 0) {
    const bone = get(name);
    if (!bone) return;
    if (!saved.has(bone)) saved.set(bone, bone.quaternion.clone());
    bone.quaternion
      .setFromEuler(new T.Euler(rad(x), rad(y), rad(z), 'YXZ'))
      .premultiply(saved.get(bone)!);
  }
  const upper = get('LeftLowerLeg').position.length(),
    lower = get('LeftFoot').position.length();
  const inverse = new T.Matrix4(),
    local = new T.Matrix4(),
    scale = new T.Vector3();
  function followBone(obj: T.Object3D, bone: T.Object3D) {
    bone.updateWorldMatrix(true, false);
    local
      .multiplyMatrices(inverse, bone.matrixWorld)
      .decompose(obj.position, obj.quaternion, scale);
  }
  const right = get('RightHand');
  const gripPoint = new T.Vector3(),
    gripRotation = new T.Quaternion();
  function apply(
    p: number[],
    grip: number,
    draw: number,
    impact: number,
    pass: number,
  ) {
    const [pitch, yaw, arm, out, flex, off, wide, bend, swivelL, swivelR] =
      p as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
    const leg = upper + lower;
    const drop = leg * (0.993 - 0.127 * draw - 0.035 * impact);
    hips.position.copy(rest);
    hips.position.y -= leg - drop;
    hips.position.z += leg * (0.025 * draw + 0.055 * impact);
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const lateral = sign * leg * (0.087 + 0.186 * draw);
      const forward = -sign * leg * 0.206 * draw - (hips.position.z - rest.z);
      const vertical = Math.hypot(drop, lateral);
      const knee = Math.acos(
        T.MathUtils.clamp(
          (vertical ** 2 + forward ** 2 - upper ** 2 - lower ** 2) /
            (2 * upper * lower),
          -1,
          1,
        ),
      );
      const angle =
        -Math.atan2(forward, vertical) -
        Math.atan2(lower * Math.sin(knee), upper + lower * Math.cos(knee));
      const spread = Math.atan2(lateral, drop);
      // Inverse ankle rotation holds the soles flat throughout the lunge.
      const toe = rad(sign * draw * (sign > 0 ? 31 : 17));
      // Swivel the bend plane around the hip-to-ankle line so each
      // kneecap follows its toes without sliding the planted ankle.
      const pole = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(-lateral, drop, -forward).normalize(),
        toe,
      );
      rotate(side + 'UpperLeg', 0, 0, spread / rad(1));
      const legBone = get(side + 'UpperLeg');
      legBone.rotateX(angle);
      legBone.quaternion.premultiply(pole);
      rotate(side + 'LowerLeg', knee / rad(1));
      rotate(side + 'Foot', 0);
      get(side + 'Foot')
        .quaternion.copy(legBone.quaternion)
        .multiply(get(side + 'LowerLeg').quaternion)
        .invert()
        .multiply(
          new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), toe),
        );
    }
    rotate('Spine', pitch * 0.47, yaw * 0.48);
    rotate('Chest', pitch * 0.53, yaw * 0.52);
    rotate('Neck', -pitch * 0.52, -yaw * 0.6);
    rotate('Head', -pitch * 0.12, -yaw * 0.36);
    rotate('LeftUpperArm', arm - pitch * 0.65, swivelL, out);
    rotate('LeftLowerArm', -flex, -draw * 9);
    rotate('LeftHand', 4 - draw * 7, 7 * pass, -3);
    rotate('RightUpperArm', off - pitch * 0.55, swivelR, -wide);
    rotate('RightLowerArm', -bend, draw * 9);
    rotate('RightHand', 4 - 24 * impact, -5 * pass, 3);
    // Flex the MCP, PIP and DIP separately. The little finger closes
    // farther than the index. The free hand stays open with a natural fan.
    for (const side of ['L', 'R']) {
      const sign = side === 'R' ? 1 : -1;
      const curl = side === 'R' ? pass : grip * (1 - pass);
      const open = side === 'R' ? draw * (1 - pass) : pass;
      for (const [index, digit] of [
        'Index',
        'Middle',
        'Ring',
        'Little',
      ].entries()) {
        const flexion = [64 + index * 2, 61 + index * 2, 64 - index * 3];
        const relaxed = [8 + index * 4, 11 + index * 5, 5 + index * 2];
        for (let i = 0; i < 3; i++) {
          const fan = i === 0 ? (index - 1.4) * 5 * open : 0;
          rotate(
            side + digit + i,
            fan,
            0,
            sign * (curl * flexion[i]! + open * relaxed[i]!),
          );
        }
      }
      rotate(
        side + 'Thumb0',
        35 * curl - 22 * open,
        0,
        sign * (64 * curl + 25 * open),
      );
      rotate(side + 'Thumb1', 14 * curl, 0, sign * (14 * open - 23 * curl));
      rotate(side + 'Thumb2', 14 * curl, 0, -sign * (55 * curl + 19 * open));
    }
    base.updateWorldMatrix(true, false);
    inverse.copy(base.matrixWorld).invert();
    group.parent!.updateWorldMatrix(true, false);
    local
      .copy(group.parent!.matrixWorld)
      .invert()
      .multiply(base.matrixWorld)
      .decompose(group.position, group.quaternion, group.scale);
    followBone(pouch, thigh);
    followBone(knife, hand);
    knife.position.add(
      new T.Vector3(-0.032, -0.07, 0).multiply(scale).applyQuaternion(knife.quaternion),
    );
    const socket = new T.Vector3(0.116, -0.199, 0)
      .applyQuaternion(pouch.quaternion)
      .add(pouch.position);
    knife.position.lerp(socket, 1 - grip);
    right.updateWorldMatrix(true, false);
    local
      .multiplyMatrices(inverse, right.matrixWorld)
      .decompose(gripPoint, gripRotation, scale);
    gripPoint.add(new T.Vector3(0.032, -0.07, 0).multiply(scale).applyQuaternion(gripRotation));
    knife.position.lerp(gripPoint, pass);
    // In reverse grip, the handle runs along the row of knuckles.
    // Hand-local +Z points from the little finger to the index finger.
    // Only interpolate between sockets while drawing or handing over.
    knife.quaternion.slerp(gripRotation, pass);
    knife.rotateX(Math.PI / 2);
    knife.quaternion.slerp(pouch.quaternion, 1 - smooth(draw, 0.12, 0.55));
  }
  // Locate the pad from this rig's actual reach at contact.
  apply(contact, 1, 1, 1, 1);
  const tip = new T.Vector3(0, -0.235, 0)
    .applyQuaternion(knife.quaternion)
    .add(knife.position);
  dummy.position.set(tip.x, rest.y - upper - lower - 0.09, tip.z + 0.125);
  const padOffset = tip.y - dummy.position.y - 1.094;
  for (const part of dummy.children)
    if (part.position.y > 0.6) part.position.y += padOffset;
  apply(ready, 0, 0, 0, 0);
  return {
    cycle,
    update(dt: number) {
      cycle.advance(dt);
      const { phase, time } = cycle;
      const t =
        phase === 'Ready'
          ? 0
          : phase === 'Drawing'
            ? time
            : phase === 'Sheathing'
              ? drawTime - time
              : drawTime;
      const grip = smooth(t, 0.17, 0.26),
        draw = smooth(t, 0.26, 0.71);
      let p = blend(ready, reach, smooth(t, 0, 0.18));
      p = blend(p, lift, smooth(t, 0.26, 0.49));
      p = blend(p, transfer, smooth(t, 0.44, 0.57));
      p = blend(p, guard, smooth(t, 0.61, drawTime));
      let impact = 0,
        recoil = 0;
      if (phase === 'Striking') {
        p = blend(guard, windup, smooth(time, 0, 0.15));
        p = blend(p, contact, smooth(time, 0.15, 0.28));
        p = blend(p, follow, smooth(time, 0.28, 0.39));
        p = blend(p, guard, smooth(time, 0.39, strikeTime));
        impact = smooth(time, 0.15, 0.28) * (1 - smooth(time, 0.28, 0.49));
        recoil =
          smooth(time, 0.28, 0.34) * (1 - smooth(time, 0.34, strikeTime));
      }
      dummy.rotation.x = recoil * 0.09;
      mark.material.emissive.setRGB(recoil, 0.35 * recoil, 0.05 * recoil);
      apply(p, grip, draw, impact, smooth(t, 0.56, 0.62));
    },
    dispose() {
      hips.position.copy(rest);
      saved.forEach((q, b) => b.quaternion.copy(q));
      group.removeFromParent();
      group.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    },
  };
}

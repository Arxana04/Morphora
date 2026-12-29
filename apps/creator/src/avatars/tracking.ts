import { clampValues, parameterIds, type Values } from '@character-studio/puppet';

interface Category { categoryName: string; score: number }
type Angles = [number,number,number];
const deg = 180 / Math.PI;
const clamp = (v: number) => Math.min(1,Math.max(0,v));
const angle = (a: number, b: number) => ((a-b+540) % 360) - 180;
const gain = (v: number, low: number, high: number) => clamp((v - low) / (high - low));

/** MediaPipe supplies a column-major transform with front along +Z. Remove uniform scale before extracting YXZ. */
function angles(m: ArrayLike<number>): Angles {
  const nz = Math.hypot(m[8]!,m[9]!,m[10]!) || 1;
  return [Math.atan2(m[8]!,m[10]!) * deg, Math.asin(Math.max(-1,Math.min(1,m[9]! / nz))) * deg, -Math.atan2(m[1]!,m[5]!) * deg];
}

/** Keeps normalized controls only. No frame data, landmark arrays or face identity. */
export class FaceMapper {
  private baseline: Angles | null = null;
  private values: Values = {};
  private time = 0;
  private seen = -Infinity;

  reset() { this.baseline = null; this.values = {}; this.time = 0; this.seen = -Infinity; }

  update(now: number, matrix: ArrayLike<number> | undefined, coefficients: Category[] | undefined, mirror: boolean): Values {
    const dt = this.time ? Math.min(.25, Math.max(0, (now-this.time)/1000)) : .25;
    this.time = now;
    let target: Values = {};
    if (matrix?.length === 16 && coefficients?.length) {
      const orientation = angles(matrix);
      this.baseline ??= orientation;
      this.seen = now;
      const map = new Map(coefficients.map((c) => [c.categoryName,clamp(c.score)]));
      const score = (key: string) => map.get(key) ?? 0;
      const both = (key: string) => (score(key+'Left') + score(key+'Right')) / 2;
      const side = mirror ? -1 : 1;
      target = {
        'head.yaw': side * angle(orientation[0],this.baseline[0]),
        'head.pitch': angle(orientation[1],this.baseline[1]),
        'head.roll': side * angle(orientation[2],this.baseline[2]),
        'eye.left': gain(score(mirror ? 'eyeBlinkLeft' : 'eyeBlinkRight'),.12,.68),
        'eye.right': gain(score(mirror ? 'eyeBlinkRight' : 'eyeBlinkLeft'),.12,.68),
        'brow.up': gain(score('browInnerUp')*.6+both('browOuterUp')*.4,.1,.75),
        'brow.down': gain(both('browDown'),.12,.65),
        'gaze.x': side * (score('eyeLookOutLeft') + score('eyeLookInRight') - score('eyeLookOutRight') - score('eyeLookInLeft')),
        'gaze.y': 1.8 * (both('eyeLookUp') - both('eyeLookDown')),
        'mouth.open': gain(score('jawOpen'),.04,.62),
        'mouth.smile': gain(both('mouthSmile'),.1,.76),
        'mouth.frown': gain(both('mouthFrown'),.1,.65),
        'mouth.o': gain(Math.max(score('mouthFunnel'),score('mouthPucker')),.18,.76),
        'mouth.press': gain(both('mouthPress'),.1,.75),
      };
    } else if (now - this.seen < 180) return this.values;
    const next = clampValues(target);
    for (const id of parameterIds) {
      const smoothing = id.startsWith('eye.') ? .023 : id.startsWith('mouth.') ? .045 : .077;
      next[id] = next[id] + ((this.values[id] ?? 0) - next[id]) * Math.exp(-dt/smoothing);
    }
    return this.values = next;
  }
}

export interface LiveValues { current: Values | null }

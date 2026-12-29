import type { MotionKey } from '@character-studio/character-exporter';
import { clampValues, durationOf, samplePerformance, type Performance2D, type Values } from '@character-studio/puppet';

/** Convert only common channels. VRM uses anatomical sides, the puppet faces the viewer. */
export function puppetPerformance(keys: MotionKey[]): Performance2D {
  return { mode: 'linear', keys: keys.map(({ time, rotation: r, expression: e, gaze }) => {
    const head = (axis: number) => (r.head?.[axis] ?? 0) + (r.neck?.[axis] ?? 0);
    const body = (axis: number) => (r.spine?.[axis] ?? 0) + (r.chest?.[axis] ?? 0) + (r.upperChest?.[axis] ?? 0);
    const values = clampValues({
      'head.yaw': head(1), 'head.pitch': -head(0), 'head.roll': -head(2),
      'body.yaw': body(1), 'body.lean': -body(2),
      'eye.left': Math.max(e.blinkRight ?? 0, e.blink ?? 0), 'eye.right': Math.max(e.blinkLeft ?? 0, e.blink ?? 0),
      'gaze.x': gaze ? gaze[0] / 45 : (e.lookRight ?? 0) - (e.lookLeft ?? 0),
      'gaze.y': gaze ? -gaze[1] / 35 : (e.lookUp ?? 0) - (e.lookDown ?? 0),
      'mouth.smile': e.happy, 'mouth.frown': e.sad, 'mouth.open': e.aa, 'mouth.o': Math.max(e.oh ?? 0, e.ou ?? 0),
      'brow.up': e.surprised, 'brow.down': e.angry,
      'arm.left': r.rightUpperArm ? 65 - r.rightUpperArm[2] : 0, 'arm.right': r.leftUpperArm ? 65 + r.leftUpperArm[2] : 0,
      'elbow.left': r.rightLowerArm?.[1], 'elbow.right': -(r.leftLowerArm?.[1] ?? 0),
    });
    return { time, values };
  }) };
}

export function poseAt(time: number, values: Values, channels: Set<string>, gaze: boolean): MotionKey {
  const v = clampValues(values), expression: Record<string, number> = {};
  const set = (id: string, n: number) => { if (channels.has(id) && n) expression[id] = n; };
  if (channels.has('blinkRight') && channels.has('blinkLeft')) {
    set('blinkLeft', v['eye.right']); set('blinkRight', v['eye.left']);
  } else set('blink', Math.max(v['eye.right'], v['eye.left']));
  set('happy', v['mouth.smile']); set('sad', v['mouth.frown']); set('aa', v['mouth.open']);
  set(channels.has('oh') ? 'oh' : 'ou', v['mouth.o']); set('angry', v['brow.down']); set('surprised', v['brow.up']);
  return { time, expression, rotation: {
    head: [-v['head.pitch'], v['head.yaw'], -v['head.roll']], spine: [0, v['body.yaw'], -v['body.lean']],
    leftUpperArm: [0,0,v['arm.right'] - 65], rightUpperArm: [0,0,65 - v['arm.left']],
    leftLowerArm: [0,-v['elbow.right'],0], rightLowerArm: [0,v['elbow.left'],0],
  }, ...(gaze && { gaze: [v['gaze.x'] * 45, -v['gaze.y'] * 35] as [number, number] }) };
}

/** Dense performances are uniformly sampled within the VRMA editor's 512-key limit. */
export function avatarPerformance(take: Performance2D, expressions: string[], gaze: boolean) {
  const seconds = durationOf(take), channels = new Set(expressions);
  if (!seconds || take.keys.length < 2) throw Error('Choose a performance with at least two timed poses.');
  const compact = take.keys.length > 512 || take.keys[0]!.time !== 0 ||
    take.keys.some((key,i) => i && key.time - take.keys[i - 1]!.time < 0.001);
  const count = Math.min(512, Math.ceil(seconds * 30) + 1);
  const keys = compact ? Array.from({ length: count }, (_, i) => {
    const time = seconds * i / (count - 1);
    return poseAt(time, samplePerformance(take,time),channels,gaze);
  }) : take.keys.map(({time,values}) => poseAt(time,values,channels,gaze));
  return { keys, compact };
}

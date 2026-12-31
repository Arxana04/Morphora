import type { MotionKey } from '@character-studio/character-exporter';
import { Euler, MathUtils } from 'three';
import { clampValues, durationOf, samplePerformance, type Performance2D, type Values } from '@character-studio/puppet';

const sides = [['left','right',1],['right','left',-1]] as const;
const fingers = [['index','Index',-12],['middle','Middle',-2],['ring','Ring',8.4],['little','Little',20.2]] as const;
type Angles = [number,number,number];
const angles = (rotation:Angles, from:'YXZ'|'ZYX') => {
  const [x,y,z]=rotation.map(MathUtils.degToRad);
  const e = new Euler(x,y,z,from).reorder(from==='YXZ'?'ZYX':'YXZ');
  return [e.x,e.y,e.z].map(MathUtils.radToDeg) as Angles;
};

// Compose elbow flexion around the drawing normal with reach in depth,
// then convert to the normalized VRM editor's YXZ orientation.
function hands(v: Required<Values>) {
  const r:MotionKey['rotation'] = {};
  for (const [bone,side,dir] of sides) {
    r[bone+'LowerArm']=angles([0,-dir*v[`reach.${side}`],dir*v[`elbow.${side}`]],'ZYX');
    r[bone+'Hand']=angles([-90*v[`palm.${side}`],0,dir*v[`wrist.${side}`]],'ZYX');
    const curl=v[`curl.${side}`];
    for (const [id,name,fan] of fingers) {
      const amount=Math.min(1,curl+v[`${id}.${side}`]);
      r[bone+name+'Proximal']=[0,dir*fan*v[`spread.${side}`],-dir*64*amount];
      r[bone+name+'Intermediate']=[0,0,-dir*86*amount];
      r[bone+name+'Distal']=[0,0,-dir*52*amount];
    }
    const thumb=Math.min(1,curl+v[`thumb.${side}`]);
    r[bone+'ThumbMetacarpal']=[-22*thumb,-dir*19*thumb,-dir*19*thumb];
    r[bone+'ThumbProximal']=r[bone+'ThumbDistal']=[0,-dir*31*thumb,-dir*19*thumb];
  }
  return r;
}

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
    for (const [bone,side,dir] of sides) {
      const elbow=r[bone+'LowerArm'], wrist=r[bone+'Hand'];
      if (elbow && (Math.abs(elbow[2])>.001 || wrist)) {
        const [,depth,bend]=angles(elbow,'YXZ');
        values[`elbow.${side}`]=dir*bend;
        values[`reach.${side}`]=-dir*depth;
      }
      if (wrist) {
        const [roll,,tilt]=angles(wrist,'YXZ');
        values[`palm.${side}`]=-roll/90;
        values[`wrist.${side}`]=dir*tilt;
      }
      for (const [id,name] of fingers)
        values[`${id}.${side}`]=-dir*(r[bone+name+'Intermediate']?.[2]??0)/86;
      values[`thumb.${side}`]=-dir*(r[bone+'ThumbProximal']?.[1]??0)/31;
      values[`spread.${side}`]=dir*(r[bone+'LittleProximal']?.[1]??0)/20.2;
    }
    return { time, values: clampValues(values) };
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
    ...hands(v),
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

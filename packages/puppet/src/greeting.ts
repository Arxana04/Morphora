import { parameterIds, type Puppet, type Values } from './format.js';

export const greetingSeconds = 3.46;

/** Minimum-jerk reach with zero velocity and acceleration at either end. */
export function ease(t: number) {
  const x = Math.max(0, Math.min(1,t));
  return x*x*x*(10+x*(6*x-15));
}

/** A short greeting. The upper arm starts the lift, the elbow folds, then
 * the wrist catches up. The last excursion is slower and smaller. */
export function greeting(time: number): Values {
  const s = (a: number, b: number) => ease((time-a)/(b-a));
  const arc = (a: number, b: number, c: number, d: number) => s(a,b)*(1-s(c,d));
  const raise = arc(0.05,0.8,2.42,3.32), fold = arc(0.12,0.93,2.55,3.36);
  const turn = arc(0.24,0.9,2.42,3.29);
  const beat = (delay: number) => {
    const t = time-delay;
    const start = ease((t-0.66)/0.4), finish = 1-ease((t-2.12)/0.5);
    const p = t-0.95;
    return Math.sin(2*Math.PI*(1.37*p-0.103*p*p)+0.34)*start*finish*(1-0.35*ease((t-1.16)/1.21));
  };
  return {
    'body.lean': -1.9*arc(0.01,0.87,2.51,3.41) + 0.22*beat(-0.14),
    'body.yaw': 4.8*arc(0,0.86,2.53,3.4),
    'arm.left': -4*raise, 'elbow.left': 6*fold,
    'arm.right': 29*raise + 3.7*arc(0.32,0.72,0.72,1.36) - 0.83*beat(-0.11),
    'elbow.right': 124*fold + 8.6*beat(-0.056) + 3.4*arc(0.68,1.23,1.45,2.26),
    'reach.right': 14*raise + 12*arc(0.18,0.49,0.54,1.02) + 11*arc(2.38,2.75,2.83,3.29) - 3.1*beat(-0.08),
    'wrist.right': 1.6*turn + 18.9*beat(0.025) - 10*arc(0.08,0.57,0.57,0.96) + 10.5*arc(2.26,2.7,2.74,3.45),
    'palm.right': turn*(0.94+0.052*beat(0.066)),
    'spread.right': arc(0.3,1.02,2.33,3.12)*(0.73+0.11*beat(0.115)),
    'curl.right': arc(0.08,0.39,0.44,0.96)*0.19 + 0.044*(1-beat(0.14))*fold + 0.18*arc(2.33,2.76,2.83,3.39),
    'thumb.right': 0.10*arc(0.16,0.53,0.53,1.02) + 0.045*(1+beat(0.04))*fold,
    'index.right': 0.026*(1-beat(0.07))*fold,
    'middle.right': 0.017*(1-beat(0.11))*fold,
    'ring.right': 0.063*(1-beat(0.16))*fold + 0.065*arc(0.08,0.41,0.54,0.93),
    'little.right': 0.082*(1-beat(0.205))*fold + 0.13*arc(0.08,0.41,0.61,1.06) + 0.075*arc(2.39,2.76,2.8,3.33),
    'head.roll': 5.1*arc(0.18,1.08,2.29,3.29) + 0.62*beat(0.15),
    'head.pitch': -3.4*arc(0.14,0.53,0.58,1.34) - 4.6*arc(2.29,2.8,2.83,3.45),
    'head.yaw': -4.8*arc(0.08,0.88,2.28,3.34),
    'mouth.smile': 0.8*arc(0,0.6,2.69,3.46), 'brow.up': 0.35*arc(0,0.61,1.14,2.73),
    'mouth.open': 0.38*arc(0.48,0.77,0.84,1.18) + 0.13*arc(0.94,1.29,1.41,1.72),
  };
}

/** Align horizontally authored arms with the relaxed (-65 degree) rig.
 * A zero signal at either end always returns to the original drawing. */
export function waveFor(puppet: Puppet, time: number): Values {
  const values = greeting(time);
  const amount = ease((time-.05)/.75)*(1-ease((time-2.42)/.9));
  puppet.header.arms?.forEach((arm,i) => {
    if (!arm) return;
    const [[sx,sy],[ex,ey]] = arm;
    const angle = Math.atan2(ey-sy, Math.abs(ex-sx))*180/Math.PI;
    const key = i ? 'arm.right' : 'arm.left';
    const adjustment = Math.abs(angle+65)<1 ? 0 : Math.max(-20, Math.min(70,angle+65));
    values[key] = (values[key] ?? 0) - amount*adjustment;
  });
  return values;
}

/** Crossfade from the frame actually on screen, including interrupted waves.
 * Release to the current live input. The breath track continues uninterrupted. */
export function blendWave(base: Values, before: Values, wave: Values, time: number): Values {
  const enter = ease(time/.66), exit = ease((greetingSeconds-time)/.7);
  const out: Values = {};
  for (const id of parameterIds) {
    const rest = base[id] ?? 0;
    const target = wave[id] ?? (id === 'body.breath' ? rest : 0);
    const value = (before[id] ?? 0)*(1-enter) + target*enter;
    out[id] = rest*(1-exit) + value*exit;
  }
  return out;
}

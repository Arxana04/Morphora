// Six paces from a stroll to a sprint, computed from a short table of numbers instead of recorded. They fit legs of any length.
//
// The table and the walking model come from Anime Pilot (https://github.com/andrewtdiz/anime-pilot, models/gait.ts, gaits.ts and
// poser.ts). Copyright (c) 2026 Andrew DiZenzo, MIT licence, see apps/creator/THIRD_PARTY_NOTICES.md.
// Changed here: no fingers and no bending toes, arms are given as directions, and the steps are fitted to the character's own legs.
import * as T from 'three';
import { JOINTS, type Joint } from './build';
import { PARENT, REST, type Rig } from './toGlb';

/** The proportions the table was written for, in metres. */
const HIP = 0.905, HIP_AHEAD = 0.024, HIP_SIDE = 0.085, ANKLE = 0.122, BALL = 0.028, TO_ANKLE = 0.110, TO_HEEL = 0.150, THIGH = 0.393, SHIN = 0.392;
const TREAD: [number, number][] = [[0, 0], [0.024, 0.0006], [0.042, 0.0042], [0.0655, 0.0130]];
const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t, ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const turned = (a: number[]) => new T.Quaternion().setFromEuler(new T.Euler(a[0]! * DEG, a[1]! * DEG, a[2]! * DEG, 'YXZ'));

type Three = [number, number, number];
type Hand = { upper: T.Vector3; lower: T.Vector3; fingers: T.Vector3; palm: T.Vector3; lift: number };
type Foot = { p: number[]; heel: number; out: number; toes: number };
type Body = { hips: number[]; pelvis: number[]; chest: number[]; head: number[]; waist: number[][]; left: Hand; right: Hand; feet: [Foot, Foot] };

type Gait = {
    name: string;
    /** Metres a second, and seconds for two steps. */
    speed: number; cycle: number;
    /** The share of the cycle that one foot stands, and how far ahead of her middle its ball comes down, in metres. */
    stay: number; ahead: number;
    /** How far the hips sink below standing height on the whole, how far they go up and down about that, in metres, and when after a footfall they are lowest, in cycles. */
    sit: number; bounce: number; low: number;
    /** Heel up from the ground in degrees through the time the foot stands: pairs of time (0 to 1) and angle. Below zero she lands on her heel. After the last pair she pushes off. */
    roll: number[][];
    /** The push: how far the foot points away from the shin when it leaves the ground, and how far the boot bends at the toes at most. Degrees. */
    push: number; crease: number;
    /** In the air: when (0 to 1) the thigh is highest and how high, when the knee is bent most and how much. */
    thigh: number[]; knee: number[];
    /** When and how far the foot points away from the shin: it hangs until the knee is bent most, and then the toes are drawn up, below zero, to land. */
    hang: number[][];
    /** How long before it lands a foot takes up the speed of the ground, in cycles. The flatter it comes down, the longer, or it slides over the last of the way. */
    meet: number;
    /** How long before and after the end of its stand a foot glides off the ground, and how long before it lands it begins to glide down, in cycles. How fast it still sinks when it meets the ground, in m/s. */
    leave: number[]; land: number; fall: number;
    /** Ankles from the middle line in metres. */
    wide: number;
    /** Lean of hips, chest and head, and how much the chest nods with each step. Degrees, as all below. */
    lean: number[]; nod: number;
    /** Turn of the hips and, against it, of the chest. Sway of the hips over the standing foot in metres, and how far they drop on the free side. */
    twist: number[]; sway: number; tilt: number;
    /** How far the shoulders slope the other way than the hips. */
    slope: number;
    /** Upper arms back and forward; elbows bent behind and in front; how far the upper arm, and the forearm behind, beside and in front of her, are off her side. */
    swing: number[]; bend: number[]; off: number[];
    /** How far the hands drag behind, how far they hang from the wrist, and how curled the fingers are. */
    drag: number; droop: number; curl: number;
};

const GAITS: Gait[] = [
    {
        name: 'Stroll',
        speed: 0.75, cycle: 1.24, stay: 0.57, ahead: 0.310, sit: 0.016, bounce: 0.011, low: 0.035, roll: [[0, -11], [0.12, -3.5], [0.23, 0], [0.38, 1.2], [0.50, 4], [0.6, 8]], push: 18, crease: 30,
        thigh: [0.70, 24], knee: [0.38, 63], hang: [[0.15, 12], [0.32, 11], [0.60, -5]], meet: 0.06, leave: [0.04, 0.12], land: 0.16, fall: 0.2, wide: 0.060, lean: [1, 0, 1], nod: 0.6, twist: [3.5, 5], sway: 0.022, tilt: 2.4, slope: 1.2,
        swing: [-13, 8], bend: [10, 20], off: [18, 18, 14, 2], drag: 7, droop: -4, curl: 0.24,
    },
    {
        name: 'Walk',
        speed: 1.45, cycle: 0.93, stay: 0.55, ahead: 0.395, sit: 0.022, bounce: 0.016, low: 0.025, roll: [[0, -16], [0.11, -5.5], [0.22, 0], [0.36, 1.2], [0.49, 4.5], [0.6, 10]], push: 22, crease: 32,
        thigh: [0.70, 28], knee: [0.34, 62], hang: [[0.15, 16], [0.34, 16], [0.68, -5]], meet: 0.034, leave: [0.04, 0.12], land: 0.16, fall: 0.2, wide: 0.060, lean: [2, 1.5, 1], nod: 1.2, twist: [6, 8.5], sway: 0.021, tilt: 3.0, slope: 1.8,
        swing: [-25, 17], bend: [11, 34], off: [18, 19, 14, -9], drag: 13, droop: -4, curl: 0.25,
    },
    {
        name: 'Trot',
        speed: 3.0, cycle: 0.74, stay: 0.29, ahead: 0.335, sit: 0.046, bounce: 0.031, low: 0.15, roll: [[0, -7], [0.14, 0], [0.4, 2], [0.56, 10]], push: 25, crease: 30,
        thigh: [0.74, 34], knee: [0.45, 86], hang: [[0.2, 22], [0.4, 22], [0.7, -5]], meet: 0.034, leave: [0.03, 0.06], land: 0.12, fall: 0.5, wide: 0.056, lean: [5, 7, 2], nod: 1.8, twist: [6, 9], sway: 0.016, tilt: 4.0, slope: 4.0,
        swing: [-38, 16], bend: [46, 84], off: [21, 20, 9, -2], drag: 12, droop: 8, curl: 0.38,
    },
    {
        name: 'Jog',
        speed: 4.4, cycle: 0.68, stay: 0.23, ahead: 0.350, sit: 0.054, bounce: 0.036, low: 0.12, roll: [[0, -7], [0.15, 0], [0.36, 3], [0.52, 11]], push: 26, crease: 30,
        thigh: [0.72, 42], knee: [0.46, 90], hang: [[0.2, 24], [0.46, 24], [0.8, -5]], meet: 0.034, leave: [0.03, 0.06], land: 0.12, fall: 0.5, wide: 0.055, lean: [7, 11, 2], nod: 2.2, twist: [7, 11], sway: 0.013, tilt: 4.0, slope: 4.0,
        swing: [-52, 22], bend: [50, 106], off: [21, 20, 6, -8], drag: 13, droop: 15, curl: 0.42,
    },
    {
        name: 'Run',
        speed: 5.7, cycle: 0.63, stay: 0.19, ahead: 0.350, sit: 0.060, bounce: 0.034, low: 0.10, roll: [[0, -3], [0.15, 0], [0.35, 4], [0.52, 13]], push: 27, crease: 28,
        thigh: [0.72, 54], knee: [0.45, 102], hang: [[0.2, 24], [0.46, 24], [0.8, -5]], meet: 0.034, leave: [0.03, 0.06], land: 0.12, fall: 0.5, wide: 0.052, lean: [9, 15, 3], nod: 2.2, twist: [7.5, 12], sway: 0.011, tilt: 3.8, slope: 3.6,
        swing: [-56, 27], bend: [56, 108], off: [20, 18, 4, -10], drag: 12, droop: 15, curl: 0.44,
    },
    {
        name: 'Sprint',
        speed: 7.0, cycle: 0.585, stay: 0.165, ahead: 0.360, sit: 0.066, bounce: 0.031, low: 0.09, roll: [[0, -2], [0.18, 1], [0.36, 6], [0.52, 16]], push: 28, crease: 25,
        thigh: [0.72, 64], knee: [0.44, 104], hang: [[0.2, 24], [0.46, 24], [0.8, -5]], meet: 0.034, leave: [0.03, 0.06], land: 0.12, fall: 0.5, wide: 0.050, lean: [12, 20, 4], nod: 2.0, twist: [8, 13], sway: 0.009, tilt: 3.6, slope: 3.2,
        swing: [-60, 36], bend: [62, 110], off: [19, 17, 3, -11], drag: 10, droop: 12, curl: 0.46,
    },
];

/** Where in the cycle a clip begins. Her left foot comes down at 0 and the right one half a cycle later: here she stands on the right and the left one swings through, which is how she sets off. */
const START = 0.66;
/** The right side is a little calmer and later than the left, or she would tick like a clock. */
const LATE = 0.010, CALM = 0.93;
const LEG = THIGH + SHIN, LONGEST = LEG * 0.995;
/** How long the speed of a standing leg goes on after it leaves the ground, in cycles. */
const PUSH = 0.028;
/** The push is worked out in so many parts, and at its end the foot still opens by so many degrees a cycle. */
const PARTS = 8, LAST = 40;
/** Metres a free foot is lifted beyond what the bend of the leg gives. */
const CLEAR = 0.014;

function begins(side: number): number { return side > 0 ? 0 : 0.5 + LATE * 0.5; }
/** 1 at `at` in the cycle, -1 half a cycle later. */
function once(p: number, at: number): number { return Math.cos((p - at) * Math.PI * 2); }
/** The same for what happens with every step. */
function twice(p: number, at: number): number { return Math.cos((p - at) * Math.PI * 4); }

/** A curve from one number to another over a time of `h` that starts and ends at these speeds. */
function bow(a: number, va: number, b: number, vb: number, h: number, t: number): number {
    const u = clamp(t / h, 0, 1), u2 = u * u, u3 = u2 * u;
    return a * (2 * u3 - 3 * u2 + 1) + va * h * (u3 - 2 * u2 + u) + b * (3 * u2 - 2 * u3) + vb * h * (u3 - u2);
}
/** A way from one place to another in a time of `h`. It takes over the speed and the change of speed at both ends, given as [place, speed, change of speed], so that nothing jolts where it begins or ends. */
function glide(a: number[], b: number[], h: number, t: number): number {
    const u = clamp(t / h, 0, 1), u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u;
    return a[0]! * (1 - 10 * u3 + 15 * u4 - 6 * u5) + a[1]! * h * (u - 6 * u3 + 8 * u4 - 3 * u5) + a[2]! * h * h * (u2 - 3 * u3 + 3 * u4 - u5) / 2
        + b[0]! * (10 * u3 - 15 * u4 + 6 * u5) + b[1]! * h * (7 * u4 - 4 * u3 - 3 * u5) + b[2]! * h * h * (u3 - 2 * u4 + u5) / 2;
}
/** The change of speed at the end of such a way if it slows down as evenly as it can. */
function evenly(a: number[], b: number[], h: number): number {
    const rest = b[0]! - a[0]! - a[1]! * h - a[2]! * h * h / 2, slows = b[1]! * h - a[1]! * h - a[2]! * h * h;
    return a[2]! + (6 * (4 * rest - slows) + 12 * (slows - 3 * rest)) / (h * h);
}
/** How much of that a landing foot does in height, ahead and with its tilt; the rest is as gentle as the ground allows. */
const EVEN = [0.4, 0.3, 0.7];
/** Place, speed and change of speed of everything `f` tells, at `q`; with `after` it looks only at what follows. */
function motion(f: (q: number) => number[], q: number, after = false): number[][] {
    const E = 0.006, a = f(after ? q : q - E), b = f(after ? q + E : q), c = f(after ? q + 2 * E : q + E);
    return a.map((v: number, i: number): number[] => [after ? v : b[i]!, after ? (4 * b[i]! - 3 * v - c[i]!) / (2 * E) : (c[i]! - v) / (2 * E), (v - 2 * b[i]! + c[i]!) / (E * E)]);
}
/** A smooth curve through pairs of time and value that never swings past them. With `rests` it starts and ends level. */
function curve(keys: number[][], t: number, rests = false): number {
    const n = keys.length;
    let i = 0;
    while (i < n - 2 && t > keys[i + 1]![0]!) { i += 1; }
    const rise = (k: number): number => (keys[k + 1]![1]! - keys[k]![1]!) / (keys[k + 1]![0]! - keys[k]![0]!);
    const slope = (k: number): number => { if (k === 0) { return rests ? 0 : rise(0); } if (k === n - 1) { return rests ? 0 : rise(n - 2); } const a = rise(k - 1), b = rise(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
    return bow(keys[i]![1]!, slope(i), keys[i + 1]![1]!, slope(i + 1), keys[i + 1]![0]! - keys[i]![0]!, t - keys[i]![0]!);
}

/** A leg from the side: the thigh ahead of straight down and the bend of the knee, in degrees, for an ankle this far below and ahead of the hip. */
function fold(down: number, ahead: number): number[] {
    const far = Math.min(LONGEST, Math.hypot(down, ahead)), c = (a: number, b: number, o: number): number => Math.acos(clamp((a * a + b * b - o * o) / (2 * a * b), -1, 1)) / DEG;
    return [Math.atan2(ahead, down) / DEG + c(THIGH, far, SHIN), 180 - c(THIGH, SHIN, far)];
}

type Step = { ankle: number[]; heel: number; toes: number };

/** How far the toes tilt when the heel is up by `heel`: they lie on the ground until the boot will not bend any further, and from then on lift with the foot. */
const SOFT = 8;
function tilted(heel: number, crease: number): number {
    const over = heel - crease;
    return heel < 0 ? heel : over < -SOFT ? 0 : over > SOFT ? over : (over + SOFT) * (over + SOFT) / (4 * SOFT);
}

/** The body at time `t` of the clip. */
function poses(g: Gait): { at: (t: number) => Body } {
    const ride = (p: number): number => -g.sit - g.bounce * twice(p, g.low);
    const hips = (p: number): number[] => [g.sway * once(p, 0.26), ride(p), 0.35 * g.bounce * twice(p, g.low + 0.16)];
    const pelvis = (p: number): number[] => [g.lean[0]! + 0.45 * g.nod * twice(p, g.low + 0.02), -g.twist[0]! * once(p, 0.01), g.tilt * (once(p, 0.15) + 0.16 * Math.cos((p - 0.12) * Math.PI * 6)) + 0.12 * g.tilt];
    /** Her hip joint: the right one lives half a cycle later than the left. */
    const joint = (p: number, s: number): T.Vector3 => { const h = hips(p); return new T.Vector3(s * HIP_SIDE, HIP - 0.900, HIP_AHEAD - 0.014).applyQuaternion(turned(pelvis(p))).add(new T.Vector3(h[0]!, h[1]! + 0.900, h[2]! + 0.014)); };

    /** A foot that came down `q` cycles ago and has its heel up by so many degrees: ankle height, ankle ahead, heel, toes. */
    const plant = (q: number, heel: number): number[] => {
        const toes = tilted(heel, g.crease), h = Math.min(0, heel) * DEG;
        // With the toes up she turns on the end of the heel, later on the ball, and last she rolls over the tip of the boot.
        const z = g.ahead - g.speed * g.cycle * q - 0.150 + BALL * Math.sin(h) + 0.150 * Math.cos(h) + (toes > 0 ? tread(toes)[1]! : 0), a = ankleOf(-sole(heel, toes), z, heel);
        return [a[0]!, a[1]!, heel, toes];
    };
    /** Thigh, knee and how far the foot points away from the shin, of a standing leg. */
    const leg = (q: number, s: number, f: number[]): number[] => { const j = joint(q + begins(s), s), a = fold(j.y - f[0]!, f[1]! - j.z); return [a[0]!, a[1]!, f[2]! - a[1]! + a[0]!]; };

    const roll = [...g.roll], from = roll[roll.length - 1]![0]!, still = (u: number): number => leg(u * g.stay, 1, plant(u * g.stay, curve(g.roll, u)))[2]!, first = still(from), gains = (first - still(from - 0.01)) / 0.01;
    // From there on the foot opens against the shin, ever more slowly, until it has its push. How high the heel is then depends on the shin, and the shin on the heel: a few rounds settle it.
    for (let i = 1; i <= PARTS; i++) {
        const u = from + (1 - from) * i / PARTS, point = bow(first, gains, g.push, LAST * g.stay, 1 - from, u - from);
        let heel = roll[roll.length - 1]![1]!;
        for (let k = 0; k < 16; k++) { const [thigh, knee] = leg(u * g.stay, 1, plant(u * g.stay, heel)) as Three; heel = mix(heel, knee - thigh + point, 0.8); }
        roll.push([u, heel]);
    }
    const stand = (q: number): number[] => plant(q, curve(roll, q / g.stay)), bent = (q: number, s: number): number[] => leg(q, s, stand(q));

    /** The angles and speeds the free leg takes over from the standing one and gives back to it. */
    const E = 0.004, ends = [1, -1].map((s: number): number[][] => {
        const off = bent(g.stay, s), before = bent(g.stay - E, s), on = bent(0, s), after = bent(E, s);
        return [off, off.map((v: number, i: number): number => (v - before[i]!) / E), on, on.map((v: number, i: number): number => (after[i]! - v) / E)];
    });
    const free = (q: number, s: number): number[] => {
        const [off, leave, on, land] = ends[s > 0 ? 0 : 1] as [number[], number[], number[], number[]], all = 1 - g.stay, t = q - g.stay, calm = s > 0 ? 1 : 0.97;
        // The speed of the standing leg dies away soon after the push, and comes back just before the foot meets the ground.
        const by = (i: number, peaks: number[][], share: number): number => {
            const on1 = land[i]! * g.meet, off1 = leave[i]! * PUSH, keys = [[0, off[i]! + off1], ...peaks.map((k: number[]): number[] => [k[0]! * all, k[1]! * share]), [all, on[i]! - on1]];
            return curve(keys, t, true) - off1 * Math.exp(-t / PUSH) + on1 * Math.exp((t - all) / g.meet);
        };
        return [by(0, [g.thigh], calm), by(1, [g.knee], calm), by(2, g.hang, 1)];
    };
    /** A foot in the air: ankle height, ankle ahead, heel. A little higher than the legs alone would have it, so that the toes never brush the floor. */
    const swung = (q: number, s: number): number[] => {
        const j = joint(q + begins(s), s), [thigh, knee, hang] = free(q, s) as Three, a = thigh * DEG, b = (thigh - knee) * DEG;
        return [j.y - Math.cos(a) * THIGH - Math.cos(b) * SHIN + CLEAR * ease((q - g.stay) / 0.030), j.z + Math.sin(a) * THIGH + Math.sin(b) * SHIN, knee - thigh + hang];
    };
    // The leg does not swing right down to the ground and stop there, nor is it torn off it. The foot leaves its swing early and glides to its place, taking up the
    // speed of the ground on the way, and the knee follows; and it glides off the ground into the next swing in the same manner.
    const lifts = g.stay - g.leave[0]!, swings = g.stay + g.leave[1]!, falls = 1 - g.land;
    const up = [1, -1].map((s: number): number[][][] => [motion(stand, lifts), motion((q: number): number[] => swung(q, s), swings)]);
    const down = [1, -1].map((s: number): number[][][] => [motion((q: number): number[] => swung(q, s), falls), motion(stand, 0, true)]);
    // It meets the ground while it still slows down and still sinks a little: a foot that crept over the last of the way would skim the floor.
    for (const [from, to] of down as [number[][], number[][]][]) { to[0]![1]! -= g.fall * g.cycle; for (const [i, a] of from.entries()) { to[i]![2] = mix(to[i]![2]!, evenly(a, to[i]!, g.land), EVEN[i]!); } }
    const step = (p: number, s: number): Step => {
        const q = (((p - begins(s)) % 1) + 1) % 1, k = s > 0 ? 0 : 1;
        if (q <= lifts) { const f = stand(q); return { ankle: [f[0]!, f[1]!], heel: f[2]!, toes: f[3]! }; }
        const way = q < swings ? up[k]! : down[k]!, from = q < swings ? lifts : falls, long = q < swings ? swings - lifts : g.land;
        const [y, z, heel] = (q >= swings && q <= falls ? swung(q, s) : [0, 1, 2].map((i: number): number => glide(way[0]![i]!, way[1]![i]!, long, q - from))) as Three;
        // Off the ground the boot is soon straight again.
        const bend = up[k]![0]![2]![0]! - up[k]![0]![3]![0]!, toes = heel - bend * (1 - ease((q - lifts) / (g.leave[0]! + g.leave[1]! + 0.05)));
        return { ankle: [y, z], heel, toes };
    };

    const chest = (p: number): number[] => [g.lean[1]! + g.nod * twice(p, g.low + 0.07), g.twist[1]! * once(p, 0.045), -g.slope * once(p, 0.20) - 0.3];
    const head = (p: number): number[] => [g.lean[2]! - 0.55 * g.nod * twice(p, g.low + 0.03), 0.16 * g.twist[1]! * once(p, 0.10), 0.30 * g.tilt * once(p, 0.27)];
    const blend = (a: number[], b: number[], k: number): number[] => a.map((v: number, i: number): number => mix(v, b[i]!, k));

    /** Each arm swings against the leg on its side: shoulder first, then the elbow, the wrist and the fingers. */
    const arm = (p: number, s: number): Hand => {
        const late = s > 0 ? 0 : LATE, calm = s > 0 ? 1 : CALM, fore = (lag: number): number => 0.5 - 0.5 * s * once(p, lag + late);
        const middle = (g.swing[0]! + g.swing[1]!) / 2, a = (middle + (g.swing[1]! - g.swing[0]!) * calm * (fore(0.015) - 0.5)) * DEG, k = fore(0.075), b = a + mix(g.bend[0]!, g.bend[1]!, ease(k)) * DEG;
        const o = (g.off[0]! + 2 - 5 * fore(0.02)) * DEG, c = fore(0.05), w = (g.off[1]! * (1 - c) * (1 - 2 * c) + g.off[2]! * 4 * c * (1 - c) + g.off[3]! * c * (2 * c - 1)) * DEG, facing = turned(blend([g.lean[1]! * 0.4, 0, 0], chest(p), 0.55));
        const upper = new T.Vector3(s * Math.sin(o), -Math.cos(o) * Math.cos(a), Math.cos(o) * Math.sin(a)).applyQuaternion(facing), lower = new T.Vector3(s * Math.sin(w), -Math.cos(w) * Math.cos(b), Math.cos(w) * Math.sin(b)).applyQuaternion(facing);
        // The faster the forearm goes, the further the hand trails behind it.
        const trail = g.drag * s * Math.sin((p - 0.095 - late) * Math.PI * 2), side = new T.Vector3(1, 0, 0).applyQuaternion(facing);
        const fingers = lower.clone().applyAxisAngle(side, (trail + g.droop) * DEG).add(new T.Vector3(s * 0.05, -0.05, 0));
        const palm = new T.Vector3(-s, -0.28, -0.12 - 0.22 * fore(0.11)).applyAxisAngle(side, 0.5 * trail * DEG);
        return { upper, lower, fingers: fingers.normalize(), palm: palm.normalize(), lift: 2.4 * twice(p, g.low + 0.20) * Math.min(1, g.bounce / 0.03) - 0.35 * g.slope * s * once(p, 0.23) };
    };

    const foot = (p: number, s: number): Foot => {
        const f = step(p, s), q = (((p - begins(s)) % 1) + 1) % 1, up = q <= g.stay ? 0 : Math.pow(Math.sin((q - g.stay) / (1 - g.stay) * Math.PI), 2), out = (s > 0 ? 5 : 6.5) - 2 * up;
        // The ball stays on its line while the heel turns up over it.
        return { p: [s * (g.wide + 0.012 * up + Math.tan(out * DEG) * (ankleOf(0, 0, f.heel)[1]! + 0.055)), f.ankle[0]!, f.ankle[1]!], heel: f.heel, out, toes: f.toes };
    };
    return {
        at: (t: number): Body => {
            const p = t / g.cycle + START, low = pelvis(p), high = chest(p);
            return {
                hips: hips(p), pelvis: low, chest: high, head: head(p),
                // The waist passes the turn of the hips on to the chest a little at a time.
                waist: [blend(pelvis(p - 0.012), chest(p + 0.030), 0.33), blend(pelvis(p - 0.025), chest(p + 0.014), 0.68)],
                left: arm(p, 1), right: arm(p, -1), feet: [foot(p, 1), foot(p, -1)],
            };
        },
    };
}

/** Height of a foot's lowest point above its ball joint, for a foot and toes at these angles. It is below, so the number is negative. */
function sole(heel: number, toes: number): number {
    return Math.min(-BALL * Math.cos(heel * DEG) + TO_HEEL * Math.sin(heel * DEG), tread(toes)[0]!);
}

/** The lowest point under toes tilted by `toes` degrees: its height above the ball joint, how far that joint has come forward since they lay flat if she rolled over them without sliding. */
function tread(toes: number): number[] {
    const c = Math.cos(toes * DEG), s = Math.sin(toes * DEG);
    let low = 9, ahead = 0, way = 0;
    for (const [i, [z, y]] of TREAD.entries()) {
        if (i > 0) { way += Math.hypot(z - TREAD[i - 1]![0]!, y - TREAD[i - 1]![1]!); }
        const under = (y - BALL) * c - z * s;
        if (under < low) { low = under; ahead = way - (y - BALL) * s - z * c; }
    }
    return [low, ahead];
}

/** The ankle behind a ball joint, for a foot pitched by `heel` degrees: height, then distance ahead. */
function ankleOf(y: number, z: number, heel: number): number[] {
    const h = heel * DEG;
    return [y + (ANKLE - BALL) * Math.cos(h) + TO_ANKLE * Math.sin(h), z + (ANKLE - BALL) * Math.sin(h) - TO_ANKLE * Math.cos(h)];
}

/** Axes along `a`, with `b` as near as it can be to square with it. */
function frame(a: T.Vector3, b: T.Vector3): T.Quaternion {
  const y = a.clone().normalize(), x = b.clone().addScaledVector(y, -b.dot(y)).normalize(); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, new T.Vector3().crossVectors(x, y)));
}
const carry = (a: T.Vector3, b: T.Vector3, toA: T.Vector3, toB: T.Vector3) => frame(toA, toB).multiply(frame(a, b).invert());

export interface Pace { name: string; /** Metres a second for these legs. */ speed: number; clip: T.AnimationClip }
/** The paces for one character. A foot that stands goes back at the speed of the ground, so it does not slide. */
export function paceClips(rig: Rig, fps = 30): Pace[] {
  const { bones, rest } = rig; bones.Hips.updateWorldMatrix(true, true);
  const at = Object.fromEntries(JOINTS.map((n) => [n, bones[n].getWorldPosition(new T.Vector3())])) as Record<Joint, T.Vector3>, level = {} as Record<Joint, T.Quaternion>;
  for (const n of JOINTS) level[n] = PARENT[n] ? level[PARENT[n]!].clone().multiply(rest[n]) : rest[n].clone();
  const span = (a: Joint, b: Joint) => at[a].distanceTo(at[b]), long = (['Left', 'Right'] as const).map((s) => ({ thigh: span(`${s}UpperLeg`, `${s}LowerLeg`), shin: span(`${s}LowerLeg`, `${s}Foot`) }));
  const leg = Math.min(...long.map((l) => l.thigh + l.shin)), k = leg / (THIGH + SHIN), ankle = (at.LeftFoot.y + at.RightFoot.y) / 2, hipUp = (at.LeftUpperLeg.y + at.RightUpperLeg.y) / 2 - at.Hips.y;
  // Standing height of the hips, with legs as straight as in the table.
  const stand = ankle + (HIP - ANKLE) * k - hipUp, wide = Math.abs(at.LeftUpperLeg.x - at.RightUpperLeg.x) / 2, down = new T.Vector3(0, -1, 0), X = new T.Vector3(1, 0, 0), Z = new T.Vector3(0, 0, 1);
  return GAITS.map((g) => {
    const { at: bodyAt } = poses(g), frames = Math.round(g.cycle * fps), times: number[] = [], hips: number[] = [], turns = new Map<Joint, number[]>(JOINTS.map((n) => [n, []]));
    for (let f = 0; f <= frames; f++) {
      const b = bodyAt((f === frames ? 0 : f / frames) * g.cycle), turn = {} as Record<Joint, T.Quaternion>; times.push((f / frames) * g.cycle);
      const chest = turned(b.chest), head = turned(b.head), place = new T.Vector3(at.Hips.x + b.hips[0]! * k, stand + b.hips[1]! * k, at.Hips.z + b.hips[2]! * k);
      turn.Hips = turned(b.pelvis); turn.Spine = turned(b.waist[0]!); turn.Chest = turned(b.waist[1]!); turn.UpperChest = chest; turn.Neck = chest.clone().slerp(head, 0.5); turn.Head = head;
      for (const [i, S] of (['Left', 'Right'] as const).entries()) {
        const s = i ? -1 : 1, foot = b.feet[i]!, { thigh, shin } = long[i]!, hip = bones[`${S}UpperLeg`].position.clone().applyQuaternion(level.Hips).applyQuaternion(turn.Hips).add(place);
        const goal = new T.Vector3(at.Hips.x + foot.p[0]! * k + s * (wide - HIP_SIDE * k), ankle + (foot.p[1]! - ANKLE) * k,
          // The hip joint sways forward and back with the hips. The foot must not.
          at.Hips.z + bones[`${S}UpperLeg`].position.clone().applyQuaternion(level.Hips).z + (foot.p[2]! - HIP_AHEAD) * k);
        const to = goal.sub(hip), far = clamp(to.length(), 0.06 * leg, (thigh + shin) * 0.9985), along = to.normalize(), pole = Z.clone().applyAxisAngle(new T.Vector3(0, 1, 0), foot.out * 0.7 * s * DEG), out = pole.addScaledVector(along, -pole.dot(along)).normalize();
        const cos = clamp((thigh * thigh + far * far - shin * shin) / (2 * thigh * far), -1, 1), knee = along.clone().multiplyScalar(cos * thigh).addScaledVector(out, Math.sqrt(1 - cos * cos) * thigh), low = along.clone().multiplyScalar(far).sub(knee), axis = new T.Vector3().crossVectors(out, along);
        turn[`${S}UpperLeg`] = carry(down, X, knee, axis); turn[`${S}LowerLeg`] = carry(down, X, low, axis);
        turn[`${S}Foot`] = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), foot.out * s * DEG).multiply(new T.Quaternion().setFromAxisAngle(X, foot.heel * DEG));
        turn[`${S}Toes`] = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), foot.out * s * DEG).multiply(new T.Quaternion().setFromAxisAngle(X, foot.toes * DEG));
        const hand = i ? b.right : b.left, dir = (n: 'UpperArm' | 'LowerArm' | 'Hand') => { const d = REST[`Left${n}`]!.to; return new T.Vector3(s * d[0], d[1], d[2]).normalize(); };
        turn[`${S}Shoulder`] = chest.clone().multiply(new T.Quaternion().setFromAxisAngle(Z, hand.lift * DEG * s));
        // From the resting pose each arm bone takes the shortest way to its direction, which keeps sleeves from winding up.
        const aim = (n: 'UpperArm' | 'LowerArm' | 'Hand', from: T.Quaternion, want: T.Vector3) => { const now = dir(n).applyQuaternion(from); return new T.Quaternion().setFromUnitVectors(now, want.clone().normalize()).multiply(from); };
        turn[`${S}UpperArm`] = aim('UpperArm', chest, hand.upper); turn[`${S}LowerArm`] = aim('LowerArm', turn[`${S}UpperArm`], hand.lower); turn[`${S}Hand`] = aim('Hand', turn[`${S}LowerArm`], hand.lower.clone().lerp(hand.fingers, 0.7));
      }
      hips.push(place.x, place.y, place.z);
      for (const n of JOINTS) {
        const above = PARENT[n], q = (above ? turn[above].clone().multiply(level[above]).invert() : new T.Quaternion()).multiply(turn[n]).multiply(level[n]).normalize(), list = turns.get(n)!, last = list.length - 4;
        const flip = last >= 0 && list[last]! * q.x + list[last + 1]! * q.y + list[last + 2]! * q.z + list[last + 3]! * q.w < 0 ? -1 : 1; list.push(q.x * flip, q.y * flip, q.z * flip, q.w * flip);
      }
    }
    const tracks: T.KeyframeTrack[] = JOINTS.map((n) => new T.QuaternionKeyframeTrack(`${n}.quaternion`, times, turns.get(n)!)); tracks.push(new T.VectorKeyframeTrack('Hips.position', times, hips));
    return { name: g.name, speed: g.speed * k, clip: new T.AnimationClip(g.name, g.cycle, tracks) };
  });
}

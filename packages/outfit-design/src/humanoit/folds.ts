// Adapted from Humanoit (sand-finish.js, motoJacket.js, cargo-waist.js, hoodie.js).
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors. MIT license, see THIRD_PARTY_NOTICES.md.
// Changes: TypeScript, fields sampled on Morphora's garment charts, amplitudes scaled by fit.

const { PI, sin, cos, max, exp } = Math;

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const bell = (t: number) => exp(-t * t);
/** A tension crease rolls up on one side of the pull and hollows on the other. */
export const crease = (t: number) => bell(t) - 0.44 * bell((t - 1.31) / 0.72);

/** Compression folds around a sleeve in millimetres. `a` is the angle from the underside, `v` runs from shoulder to cuff. */
export function sleeveFolds(a: number, v: number, sign: number): number {
  const c = cos(a), s = sin(a), x = v * 410;
  const cap = x + 40 * c + 13 * s + 8 * sin(2 * a + 0.7) + sign * 4;
  const elbow = x + 15 * s - 21 * c + 11 * sin(3 * a + v * 6 + sign * 0.5);
  const wrist = x + 9 * c + 5 * sin(2 * a + v * 19) + sign * 9 * s;
  const crown = 0.25 + 0.75 * smooth(0.56 - 0.68 * c);
  const front = 0.5 + 0.5 * s;
  return smooth(v * 28) * smooth((1 - v) * 12) * (
    crown * (9 * crease((cap - 12) / 13) + 7 * crease((cap - 40) / 9) + 5 * crease((cap - 65) / 16))
    + (7.9 * crease((x - 102 + 27 * c - 9 * s + sign * 6) / 16) + 3.8 * crease((x - 121 + 19 * c - 14 * s) / 8)) * front
    + (4.4 * crease((elbow - 148) / 17) + 7 * crease((elbow - 177) / 12) + 6 * crease((elbow - 201) / 16)
      + 4.3 * crease((elbow - 221) / 11) + 3.3 * crease((elbow - 247) / 17)) * (0.36 + 0.64 * crown)
    + (3.7 * crease((wrist - 283) / 15) + 5 * crease((wrist - 305) / 10) + 3.8 * crease((wrist - 332) / 18)
      + 3 * crease((wrist - 359) / 10)) * (0.3 + 0.7 * crown));
}

/**
 * Knee and hem folds of a trouser leg in millimetres. `t` is the angle from the inner seam across the front.
 * `h` is the pattern height: 332 at the fork, 620 at the knee, 1020 at the ankle.
 */
export function trouserFolds(t: number, h: number, sign: number, breaks: boolean): number {
  const u = t / PI, side = sin(t), out = -cos(t);
  const bend = h + out * (139 - 39 * sign) - side * (32 + 14 * sign);
  const bend2 = h - out * (102 - 15 * sign) + 12 * side;
  const creaseKnee = side * side * ((10 - sign) * bell((bend - 628) / 26) - 6 * bell((bend - 665) / 19)
    + 4 * bell((bend2 - 763) / 29) - 3 * bell((bend2 - 799) / 28));
  const dart = 0.58 + sign * 0.04 + 0.097 * sin(h * 0.009 + sign);
  const tuck = bell((h - 623) / 205) * (7 * bell((u - dart) / 0.081) - 5 * bell((u - dart - 0.095) / 0.043));
  const line = h + sign * 46 * side + 52 * out;
  const kneeFold = 4 * bell((line - 810) / 27) - 5 * bell((line - 837) / 27);
  let relief = tuck + (creaseKnee + kneeFold) * (0.54 + 0.46 * smooth(side / 0.66));
  if (breaks) {
    // Denim breaks unevenly across the shins, then once more over the instep.
    const fold = h + sign * 8 + out * (47 - 9 * side - 9 * sign) + 7 * side + 7 * sin(t * 3 + sign);
    const notch = h + out * (22 + sign * 5) + 13 * side + 4 * sin(3 * t + sign);
    relief += 9 * bell((fold - 871) / 53) - 9 * bell((fold - 912) / 23) - 4 * bell((notch - 949) / 26) + 7 * bell((notch - 977) / 43);
    const face = smooth((side + 0.13) / 0.95);
    const over = h - 1014 + face * (21 + 4 * sign * out + 19 * side) + 1.48 * sin(3 * t + sign);
    relief += (9 * bell((over + 23) / 25) - 14 * bell(over / 8.5) + 9 * bell((over - 19) / 17)) * (0.23 + 0.77 * face) * 0.5;
  }
  return relief * smooth((h - 361) / 90);
}

/** Rolls of a lowered hood in millimetres. `u` runs from center front to center back, `v` from the neckline to the rim. */
export function hoodRolls(u: number, v: number, sign: number): number {
  const tilt = sin(PI * u) * sign;
  const ridge = crease((v - 0.65 + 0.095 * sin(7 * u) + 0.023 * tilt) / 0.079);
  const back = crease((v - 0.83 + 0.038 * cos(11 * u)) / 0.067);
  const cheek = sin(PI * u) * bell((u - 0.62) / 0.23), rear = smooth((u - 0.38) / 0.41);
  return (7.4 * ridge + 4.7 * back) * max(cheek, rear) + cheek * 5 * sin(14 * v + tilt) * sin(PI * v) + rear * 6 * bell((v - 0.97) / 0.05);
}

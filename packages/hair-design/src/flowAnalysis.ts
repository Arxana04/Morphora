/**
 * Local multiscale structure-tensor hair flow analysis (zero external APIs, zero cloud calls).
 * Extracts dominant strand orientation, coherence, crown lift, side sweep, parting width/offset,
 * nape tip peaks, and highlight ridge orientation directly from RGBA panel pixels + hair mask.
 */

export interface FlowVectorSample {
  /** Normalized panel X [0..1] */
  x: number;
  /** Normalized panel Y [0..1] */
  y: number;
  /** Unit tangent X (direction of strand flow, perpendicular to edge gradient) */
  tx: number;
  /** Unit tangent Y */
  ty: number;
  /** Structure tensor anisotropy / coherence [0..1] */
  coherence: number;
  /** True when the pixel sits on a strong strand boundary rather than a painted highlight ridge */
  isBoundary: boolean;
}

export interface RegionalFlowSummary {
  angleDeg: number;
  coherence: number;
  sampleCount: number;
}

export interface HairFlowAnalysis {
  /** Dominant hair strand orientation in degrees [-90..90] (0 = horizontal, ±90 = vertical). */
  dominantFlowDeg: number;
  /** Mean tensor anisotropy / coherence [0..1]. */
  flowCoherence: number;
  /** Dominant painted highlight band orientation in degrees [-90..90]. */
  highlightOrientationDeg: number;
  /** Crown peak elevation above the widest lateral midline normalized to hair height [0..1]. */
  crownLiftRatio: number;
  /** Outward side flare ratio (lower-mid width vs upper crown width). */
  sideSweepRatio: number;
  /** Estimated parting horizontal offset [-1..1] (-1 = viewer left, +1 = viewer right). */
  partingOffset: number;
  /** Estimated parting gap width relative to hair width [0..0.4]. */
  partingWidth: number;
  /** Number of distinct lower silhouette nape peaks detected [0..8]. */
  napeTipCount: number;
  /** Regional dominant orientations computed from multiscale structure tensor. */
  regions: {
    crown: RegionalFlowSummary;
    front: RegionalFlowSummary;
    leftSide: RegionalFlowSummary;
    rightSide: RegionalFlowSummary;
    nape: RegionalFlowSummary;
  };
  /** Estimated off-center crown convergence location in head-relative coordinates. */
  estimatedCrownOrigin: { azDeg: number; elDeg: number };
  /** Sparse flow vector field suitable for diagnostic overlay rendering. */
  vectors: FlowVectorSample[];
}

function boxBlur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const r = Math.max(1, Math.min(8, radius));
  for (let y = 0; y < h; y++) {
    let sum = 0;
    let cnt = 0;
    const row = y * w;
    for (let x = 0; x < Math.min(w, r); x++) {
      sum += src[row + x]!;
      cnt++;
    }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { sum += src[row + x + r]!; cnt++; }
      if (x - r - 1 >= 0) { sum -= src[row + x - r - 1]!; cnt--; }
      tmp[row + x] = sum / Math.max(1, cnt);
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let cnt = 0;
    for (let y = 0; y < Math.min(h, r); y++) {
      sum += tmp[y * w + x]!;
      cnt++;
    }
    for (let y = 0; y < h; y++) {
      if (y + r < h) { sum += tmp[(y + r) * w + x]!; cnt++; }
      if (y - r - 1 >= 0) { sum -= tmp[(y - r - 1) * w + x]!; cnt--; }
      dst[y * w + x] = sum / Math.max(1, cnt);
    }
  }
  return dst;
}

function dominantFromAccum(cos2: number, sin2: number, cohSum: number, count: number): RegionalFlowSummary {
  if (count === 0) return { angleDeg: 90, coherence: 0, sampleCount: 0 };
  const angleRad = 0.5 * Math.atan2(sin2, cos2);
  let deg = (angleRad * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  if (deg < -90) deg += 180;
  return {
    angleDeg: +deg.toFixed(1),
    coherence: +Math.max(0, Math.min(1, cohSum / count)).toFixed(3),
    sampleCount: count,
  };
}

/**
 * Runs multiscale structure-tensor analysis over an RGBA buffer and binary hair mask.
 * Separates strand boundaries from bright highlight bands using luminance quantiles.
 */
export function analyzeHairFlow(
  rgba: Uint8ClampedArray,
  mask: Uint8Array,
  width: number,
  height: number,
  options: { maxVectors?: number } = {},
): HairFlowAnalysis {
  const n = width * height;
  const luma = new Float32Array(n);
  const hairLumas: number[] = [];
  let minX = width, maxX = 0, minY = height, maxY = 0, hairCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const L = 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
      luma[p] = L;
      if (mask[p]) {
        hairCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if ((p & 3) === 0) hairLumas.push(L);
      }
    }
  }

  const empty: RegionalFlowSummary = { angleDeg: 90, coherence: 0, sampleCount: 0 };
  if (hairCount < 40 || maxX <= minX || maxY <= minY) {
    return {
      dominantFlowDeg: 90,
      flowCoherence: 0,
      highlightOrientationDeg: 0,
      crownLiftRatio: 0.2,
      sideSweepRatio: 1.0,
      partingOffset: 0,
      partingWidth: 0.08,
      napeTipCount: 3,
      regions: { crown: empty, front: empty, leftSide: empty, rightSide: empty, nape: empty },
      estimatedCrownOrigin: { azDeg: 0, elDeg: 80 },
      vectors: [],
    };
  }

  hairLumas.sort((a, b) => a - b);
  const hiThresh = hairLumas[Math.min(hairLumas.length - 1, Math.floor(hairLumas.length * 0.84))] ?? 140;

  // Compute Sobel gradients
  const gx = new Float32Array(n);
  const gy = new Float32Array(n);
  const rawJxx = new Float32Array(n);
  const rawJxy = new Float32Array(n);
  const rawJyy = new Float32Array(n);
  const gradMag = new Float32Array(n);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!mask[p]) continue;
      const sx =
        -luma[p - width - 1]! + luma[p - width + 1]! +
        -2 * luma[p - 1]! + 2 * luma[p + 1]! +
        -luma[p + width - 1]! + luma[p + width + 1]!;
      const sy =
        -luma[p - width - 1]! - 2 * luma[p - width]! - luma[p - width + 1]! +
        luma[p + width - 1]! + 2 * luma[p + width]! + luma[p + width + 1]!;
      gx[p] = sx;
      gy[p] = sy;
      gradMag[p] = Math.hypot(sx, sy);
      rawJxx[p] = sx * sx;
      rawJxy[p] = sx * sy;
      rawJyy[p] = sy * sy;
    }
  }

  // Multiscale integration across radii 1, 2, 4 (weights favor crisp strand-scale structure)
  const scales: [number, number][] = [[1, 0.45], [2, 0.35], [4, 0.20]];
  const Jxx = new Float32Array(n);
  const Jxy = new Float32Array(n);
  const Jyy = new Float32Array(n);
  for (const [r, w] of scales) {
    const bxx = boxBlur(rawJxx, width, height, r);
    const bxy = boxBlur(rawJxy, width, height, r);
    const byy = boxBlur(rawJyy, width, height, r);
    for (let p = 0; p < n; p++) {
      Jxx[p] = Jxx[p]! + bxx[p]! * w;
      Jxy[p] = Jxy[p]! + bxy[p]! * w;
      Jyy[p] = Jyy[p]! + byy[p]! * w;
    }
  }

  const hairW = maxX - minX;
  const hairH = maxY - minY;
  const midX = minX + hairW * 0.5;

  let allC = 0, allS = 0, allCoh = 0, allCnt = 0;
  let hiC = 0, hiS = 0, hiCnt = 0;
  const regAcc = {
    crown: { c: 0, s: 0, coh: 0, cnt: 0 },
    front: { c: 0, s: 0, coh: 0, cnt: 0 },
    leftSide: { c: 0, s: 0, coh: 0, cnt: 0 },
    rightSide: { c: 0, s: 0, coh: 0, cnt: 0 },
    nape: { c: 0, s: 0, coh: 0, cnt: 0 },
  };

  const stride = Math.max(2, Math.floor(Math.sqrt(hairCount / Math.max(60, options.maxVectors ?? 220))));
  const vectors: FlowVectorSample[] = [];
  let crownPeakXSum = 0, crownPeakW = 0;

  for (let y = minY + 1; y < maxY - 1; y++) {
    const relY = (y - minY) / Math.max(1, hairH);
    for (let x = minX + 1; x < maxX - 1; x++) {
      const p = y * width + x;
      if (!mask[p]) continue;
      const xx = Jxx[p]!, xy = Jxy[p]!, yy = Jyy[p]!;
      const trace = xx + yy;
      if (trace < 12) continue;
      const diff = xx - yy;
      const disc = Math.sqrt(diff * diff + 4 * xy * xy);
      const l1 = 0.5 * (trace + disc);
      const l2 = 0.5 * (trace - disc);
      const coherence = (l1 - l2) / Math.max(1e-5, l1 + l2);
      if (coherence < 0.14) continue;

      // Tangent direction is perpendicular to dominant gradient eigenvector
      const gradAngle = 0.5 * Math.atan2(2 * xy, diff);
      const tanAngle = gradAngle + Math.PI * 0.5;
      const tx = Math.cos(tanAngle);
      const ty = Math.sin(tanAngle);
      const isHighlight = luma[p]! >= hiThresh;
      const isBoundary = !isHighlight && gradMag[p]! > 36;
      const weight = coherence * (isBoundary ? 1.4 : isHighlight ? 0.45 : 0.9);
      const c2 = Math.cos(2 * tanAngle) * weight;
      const s2 = Math.sin(2 * tanAngle) * weight;

      if (isHighlight) {
        hiC += c2; hiS += s2; hiCnt++;
      } else {
        allC += c2; allS += s2; allCoh += coherence; allCnt++;
      }

      const relX = (x - minX) / Math.max(1, hairW);
      if (relY < 0.28) {
        regAcc.crown.c += c2; regAcc.crown.s += s2; regAcc.crown.coh += coherence; regAcc.crown.cnt++;
        if (coherence > 0.35) {
          crownPeakXSum += relX * coherence;
          crownPeakW += coherence;
        }
      } else if (relY > 0.72) {
        regAcc.nape.c += c2; regAcc.nape.s += s2; regAcc.nape.coh += coherence; regAcc.nape.cnt++;
      } else if (relX < 0.28) {
        regAcc.leftSide.c += c2; regAcc.leftSide.s += s2; regAcc.leftSide.coh += coherence; regAcc.leftSide.cnt++;
      } else if (relX > 0.72) {
        regAcc.rightSide.c += c2; regAcc.rightSide.s += s2; regAcc.rightSide.coh += coherence; regAcc.rightSide.cnt++;
      } else {
        regAcc.front.c += c2; regAcc.front.s += s2; regAcc.front.coh += coherence; regAcc.front.cnt++;
      }

      if ((x - minX) % stride === 0 && (y - minY) % stride === 0 && vectors.length < (options.maxVectors ?? 220)) {
        vectors.push({
          x: +(x / width).toFixed(4),
          y: +(y / height).toFixed(4),
          tx: +tx.toFixed(3),
          ty: +ty.toFixed(3),
          coherence: +coherence.toFixed(3),
          isBoundary,
        });
      }
    }
  }

  // Crown lift & side sweep ratio from horizontal silhouette spans
  const spanAt = (relY: number) => {
    const y = Math.min(height - 1, Math.max(0, Math.round(minY + hairH * relY)));
    let lx = width, rx = 0;
    for (let x = minX; x <= maxX; x++) {
      if (mask[y * width + x]) {
        if (x < lx) lx = x;
        if (x > rx) rx = x;
      }
    }
    return rx > lx ? rx - lx : 0;
  };
  const upperW = Math.max(1, (spanAt(0.18) + spanAt(0.26)) * 0.5);
  const midLowW = Math.max(1, (spanAt(0.52) + spanAt(0.64)) * 0.5);
  const sideSweepRatio = +Math.max(0.5, Math.min(2.0, midLowW / upperW)).toFixed(3);
  const crownLiftRatio = +Math.max(0.05, Math.min(0.6, 1 - upperW / Math.max(1, hairW))).toFixed(3);

  // Estimate parting offset and width from the narrowest non-hair gap in the upper-front band
  let gapStart = -1, bestGapStart = -1, bestGapLen = 0;
  const partY0 = Math.floor(minY + hairH * 0.28);
  const partY1 = Math.floor(minY + hairH * 0.44);
  for (let x = Math.floor(minX + hairW * 0.25); x <= Math.floor(minX + hairW * 0.75); x++) {
    let emptyCol = 0;
    for (let y = partY0; y <= partY1; y++) if (!mask[y * width + x]) emptyCol++;
    const isGap = emptyCol > (partY1 - partY0 + 1) * 0.55;
    if (isGap && gapStart < 0) gapStart = x;
    if (!isGap && gapStart >= 0) {
      const len = x - gapStart;
      if (len > bestGapLen) { bestGapLen = len; bestGapStart = gapStart; }
      gapStart = -1;
    }
  }
  const partingWidth = +Math.max(0.02, Math.min(0.4, bestGapLen / Math.max(1, hairW))).toFixed(3);
  const partingOffset = bestGapLen > 1
    ? +Math.max(-1, Math.min(1, ((bestGapStart + bestGapLen * 0.5) - midX) / Math.max(1, hairW * 0.5))).toFixed(3)
    : 0;

  // Count distinct lower-silhouette nape peaks (local maxima in y_bottom(x))
  const bottomProfile = new Float32Array(Math.max(1, hairW + 1));
  for (let dx = 0; dx <= hairW; dx++) {
    const x = minX + dx;
    let by = minY;
    for (let y = maxY; y >= minY; y--) {
      if (mask[y * width + x]) { by = y; break; }
    }
    bottomProfile[dx] = by;
  }
  const win = Math.max(2, Math.floor(hairW * 0.06));
  let napeTipCount = 0;
  let lastPeakX = -win * 2;
  for (let dx = win; dx < hairW - win; dx++) {
    const cur = bottomProfile[dx]!;
    if (cur < minY + hairH * 0.58) continue;
    let isPeak = true;
    for (let k = -win; k <= win; k++) {
      if (bottomProfile[dx + k]! > cur + 0.5) { isPeak = false; break; }
    }
    if (isPeak && dx - lastPeakX >= win * 1.4) {
      napeTipCount++;
      lastPeakX = dx;
    }
  }
  napeTipCount = Math.max(1, Math.min(8, napeTipCount));

  const dom = dominantFromAccum(allC, allS, allCoh, allCnt);
  const hi = dominantFromAccum(hiC, hiS, 1, hiCnt);
  const crownX = crownPeakW > 0 ? crownPeakXSum / crownPeakW : 0.5;
  const azDeg = Math.round(Math.max(-32, Math.min(32, (crownX - 0.5) * -58)));
  const elDeg = Math.round(Math.max(66, Math.min(86, 76 + crownLiftRatio * 20)));

  return {
    dominantFlowDeg: dom.angleDeg,
    flowCoherence: dom.coherence,
    highlightOrientationDeg: hi.angleDeg,
    crownLiftRatio,
    sideSweepRatio,
    partingOffset,
    partingWidth,
    napeTipCount,
    regions: {
      crown: dominantFromAccum(regAcc.crown.c, regAcc.crown.s, regAcc.crown.coh, regAcc.crown.cnt),
      front: dominantFromAccum(regAcc.front.c, regAcc.front.s, regAcc.front.coh, regAcc.front.cnt),
      leftSide: dominantFromAccum(regAcc.leftSide.c, regAcc.leftSide.s, regAcc.leftSide.coh, regAcc.leftSide.cnt),
      rightSide: dominantFromAccum(regAcc.rightSide.c, regAcc.rightSide.s, regAcc.rightSide.coh, regAcc.rightSide.cnt),
      nape: dominantFromAccum(regAcc.nape.c, regAcc.nape.s, regAcc.nape.coh, regAcc.nape.cnt),
    },
    estimatedCrownOrigin: { azDeg, elDeg },
    vectors,
  };
}

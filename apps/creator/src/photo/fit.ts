// Refines the first guess by looking: render the character, measure it like the
// picture, change a setting and keep it only if the difference got smaller.
import {hairlineDistances,projectHair,silhouetteOverlap,improvesHair} from '@character-studio/character-assembler';
import type { UniversalHairDesign } from '@character-studio/shared-types';
import * as THREE from 'three';
import { hairControls, hairPreset, isAdultTemplate, type CharacterConfig, type HairControl, type HairDesign } from '@character-studio/shared-types';
import type { CharacterAssembler, CharacterInstance } from '@character-studio/character-assembler';
import { getCreatorAssembler } from '../runtime/runtimeBridge';
import { holdMotion } from './holdMotion';
import { useCreatorStore, type BodyShape } from '../store/useCreatorStore';
import { searchCut, type Cut } from './align/cut';
import { fitBody, TRUSTED, type BodyFit, type BodyView, type View } from './align/body';
import { bodyKnobs } from './align/knobs';
import { PosedFigure, type SideStance, type Stance } from './align/figure';
import { project, type Lens } from './align/lens';
import { drawnDifference, drawnFrame, mouthLine, readDrawn, type DrawnFace } from './align/drawn';
import { chinHints, depthEdge, inkEdge, jawDifference, readJaw, type JawProfile } from './align/jaw';
import { estimateView, fitFace, landmarkFrame, readPortrait, type Portrait } from './align/portrait';
import { readDrawing, silhouette, type Drawing } from './align/outline';
import type { PhotoAnalysis, PhotoRegions } from './analyze';
import { hemStep, legStep, type OutfitDesign } from './outfit';
import { HAIR, UNDERCUT, type BackReading, type Labels } from './back';
import { distance, hexToLab, labAt, labToHex, toLab, type Lab, type Pixels } from './color';
import { canApply, type FaceDesign, type PhotoPatch } from './character';
import { goOn, hairError, hairGrid, lowestHair, overlap, type HairGrid, endHair, looseTop, thinHair } from './compare';
import { measureHair, measureHairColors, type HairShape } from './measure';
import type { PhotoModels } from './models';
import { frameFromLandmarks, fromHead, skinColor, toHead, type FaceFrame, type Point } from './regions';
import type { ProfileReading } from './profile';
import { board, colorScores, hemHeight, partCells, type Board, scoreView, type PartColors, type Sample, type Scorecard, type ScoreGoal, type ViewName, type ViewScore } from './score';
import { readDrawnLandmarks } from './drawnFace';
import { sternness } from './faceMarks';
import { descend } from './search';
import { CharacterStage, isHair, type Shooting, type Shot, type Window } from './stage';

export interface FitGoal {
  frontal: boolean;
  /** The hair outline again after moving and scaling the head frame. Needed when the head is turned. */
  moved: (u: number, v: number, scale: number) => HairGrid;
  grid: HairGrid;
  shape: HairShape;
  hasHair: boolean;
  hair: Lab;
  skin: Lab;
  /** The face as landmarks, jaw line and brows. */
  portrait: Portrait | null;
  /** Realistic proportions. They only fit a body whose face is modeled, see fitsFace. */
  photo?: boolean;
  /** Eyes, brows and mouth as drawn, without what hair covers. */
  drawn: DrawnFace | null;
  iris: Lab | null;
  /** Cheeks, jaw and chin. Also says how large the head is. */
  jaw: JawProfile | null;
  /** The whole figure as an outline, from the front and from behind. */
  drawings: BodyView[];
  /** The head in them was read wrong and corrected, which leaves it a few percent unsure. */
  rescaled: boolean;
  /** The whole figure from its side, facing to the right. */
  side: Drawing | null;
  /** The hair outline from behind. */
  back: { grid: HairGrid; moved: FitGoal['moved']; hairline: number | null } | null;
  undercut: Lab | null;
  /** Face landmarks of the picture, for its viewing angle. */
  landmarks: Point[];
  /** They were measured on the drawing, so the render has to be read the same way. */
  measuredFace: boolean;
  scores: ScoreGoal[];
  /** Settings read directly from the picture, and how far fitting may move them. */
  held: Record<string, number>;
  /** The face as first read. Later rounds stay near this, not near the round before. */
  measured?: Record<string, unknown>;
  /** A robe hides waist and hips, so its outline says nothing about them. */
  robed: boolean;
  /** Why some parts are left at the first guess. */
  skipped: string[];
}

export interface GoalSources { head: PhotoRegions; body: PhotoRegions | null; near: { pixels: Pixels; face: Point[]; drawn?: boolean }; /** The face has its own picture. */ faceView: boolean; back: { head?: BackReading; body?: BackReading }; side?: ProfileReading | null }
export function fitGoal(analysis: PhotoAnalysis, { head, body: figure, near, faceView, back, side = null }: GoalSources): FitGoal {
  const skipped: string[] = [];
  const frontal = analysis.face.turned <= 0.3;
  const drawn = analysis.look.value === 'anime', visible = analysis.face.turned <= 0.75;
  if (!visible) skipped.push('The face is turned too far, so its shape was not fitted. Use a front view for that.');
  const portrait = visible && near.face.length > 400 ? readPortrait(near.pixels, near.face) : null;
  const iris = analysis.iris.value ? hexToLab(analysis.iris.value) : null, own = near.face.length > 400 ? frameFromLandmarks(near.face) : null;
  const covered = (x: number, y: number) => {
    const p = fromHead(head.face, ...toHead(own!, x, y)), px = Math.round(p.x), py = Math.round(p.y);
    return px >= 0 && py >= 0 && px < head.width && py < head.height && !!head.hair.mask[py * head.width + px];
  };
  const jaw = drawn && portrait ? readJaw(near.pixels, near.face, inkEdge(near.pixels, hexToLab(analysis.skin.value)), chinHints(near.pixels, hexToLab(analysis.skin.value))) : null;
  const drawing = drawn && portrait && own ? readDrawn(near.pixels, drawnFrame(near.face, frontal ? jaw : null), { skin: hexToLab(analysis.skin.value), iris }, covered) : null;
  const hairOf = (labels: Labels) => Uint8Array.from(labels, (v) => +(v === HAIR || v === UNDERCUT));
  // In a picture of the whole figure the chin is a few pixels off. The larger picture knows how long the face is for its eyes.
  const seen = faceView && own && figure?.face.eyes.length === 2 ? closeUpScale(faceLength(own) / faceLength(figure.face), hairScale(head, figure), near.drawn) : 1;
  const sized = (f: FaceFrame): FaceFrame => ({ ...f, unit: f.unit * seen });
  const drawings: BodyView[] = [];
  const front = figure && readDrawing(figure.foreground.mask, figure.hair.mask, figure.width, figure.height, sized(figure.face));
  if (front) drawings.push({ drawing: front, back: false });
  const rear = back.body && readDrawing(back.body.mask, hairOf(back.body.labels), back.body.width, back.body.height, sized(back.body.face));
  if (rear) drawings.push({ drawing: rear, back: true });
  const behind = back.head ?? back.body;
  const { mask } = head.hair, f = head.face, portraitHair = movedBy(mask, head.width, head.height, f);
  const whole = faceView && figure && figure !== head ? movedBy(figure.hair.mask, figure.width, figure.height, sized(figure.face)) : null;
  return {
    frontal: frontal && Math.abs(f.roll) < 0.25,
    moved: whole ? (u, v, scale) => goOn(portraitHair(u, v, scale), whole(u, v, scale)) : portraitHair,
    grid: hairGrid(head.hair.mask, head.width, head.height, head.face), shape: analysis.hair.shape.value,
    hasHair: analysis.hair.found, hair: hexToLab(analysis.hair.base.value), skin: hexToLab(analysis.skin.value), portrait, drawn: drawing, iris, jaw: frontal ? jaw : null, photo: !drawn, landmarks: near.face, measuredFace: !!near.drawn, drawings, rescaled: seen !== 1 && !near.drawn, side: side?.drawing ?? null, skipped, robed: !!analysis.outfit.design.top?.sashColor, held: { ...(sternness(analysis.marks?.frown) > 0.25 ? { browAngle: 0.15 } : {}), ...(analysis.marks?.pupil != null ? { irisSize: 0.1, eyeSize: 0.35 } : {}) }, undercut: analysis.hair.undercut.value ? hexToLab(analysis.hair.undercut.value) : null,
    back: behind ? { grid: hairGrid(hairOf(behind.labels), behind.width, behind.height, behind.face), moved: movedBy(hairOf(behind.labels), behind.width, behind.height, behind.face), hairline: behind.hairline } : null,
    scores: scoreGoals(analysis, { head, body: figure, near, faceView, back, side }, front, rear ?? null),
  };
}

/**
 * How much longer the face really is than it was read in the small picture of the whole figure, where the chin is often
 * taken for a point on the neck. The eyes and the width of the hair tell it too. Each can be off alone, so the middle counts.
 */
export function closeUpScale(eyes: number, hair: number | null, drawn = false): number {
  // Our own reading of a drawn face is finer than the detector's.
  if (drawn) return Math.abs(eyes - 1) < 0.25 ? eyes : 1;
  const ratio = hair ? [1, eyes, hair].sort((a, b) => a - b)[1]! : Math.abs(eyes - 1) < 0.35 ? eyes : 1;
  // A few percent are noise.
  return Math.abs(Math.log(ratio)) > 0.09 ? ratio : 1;
}
/** The same from the hair above the eyes, which is equally wide in both pictures. Null when one of them cuts it off. */
function hairScale(near: PhotoRegions, far: PhotoRegions): number | null {
  const wide = ({ hair: { mask }, width: w, face }: PhotoRegions) => {
    let left = w, right = -1;
    for (let i = 0; i < Math.round(face.y) * w; i++) if (mask[i]) { left = Math.min(left, i % w); right = Math.max(right, i % w); }
    return left > 1 && right < w - 2 && right - left > 0.8 * face.unit ? (right - left + 1) / face.unit : null;
  };
  const a = wide(near), b = wide(far);
  return a && b ? b / a : null;
}

/** Real proportions on a drawn head would turn into a caricature. There the first guess compares with typical faces instead. */
export const fitsFace = (goal: FitGoal, bodyId: string) => !!goal.portrait && canApply('faceDesign') && (!goal.photo || isAdultTemplate(bodyId));

const movedBy = (mask: Uint8Array, w: number, h: number, f: FaceFrame) => (u: number, v: number, scale: number) => endHair(hairGrid(mask, w, h, { ...f, ...fromHead(f, u, v), unit: f.unit * scale }));

const faceLength = ({ unit, eyes: [a, b] }: FaceFrame) => unit / Math.hypot(a!.x - b!.x, a!.y - b!.y);

/** One cloth from the shoulders to the hem with tights below, so the color of the legs is that of the tights. */
const isDress = ({ top, bottom }: OutfitDesign) => !!top && bottom?.kind === 'skirt' && bottom.color === top.color && !!bottom.sockColor && bottom.sockHeight === 1;

/** Every picture on its scoring grid. */
function scoreGoals(analysis: PhotoAnalysis, { head, body, near, faceView, back, side }: GoalSources, front: Drawing | null, rear: Drawing | null): ScoreGoal[] {
  const { design } = analysis.outfit, lab = (hex?: string | null) => (hex ? hexToLab(hex) : undefined);
  const all: PartColors = { skin: lab(analysis.skin.value), hair: analysis.hair.found ? lab(analysis.hair.base.value) : undefined, undercut: lab(analysis.hair.undercut.value), jacket: lab(design.top?.color), collar: lab(design.top?.collarColor), trousers: lab(isDress(design) ? design.bottom!.sockColor : design.bottom?.color), boots: lab(design.shoes?.color) };
  const colors = Object.fromEntries(Object.entries(all).filter(([, v]) => v)) as PartColors;
  const rubber = lab(design.shoes?.soleColor), sole = rubber && all.boots && distance(rubber, all.boots, 0.5) > 25 ? rubber : undefined;
  const undercut = all.undercut, out: ScoreGoal[] = [];
  /** Shaved sides are part of the hair mask in front views. */
  const labelled = ({ lab: pixels, hair, width, height, foreground }: PhotoRegions): Sample => ({
    width, height, lab: pixels, mask: foreground.mask,
    labels: Uint8Array.from(hair.mask, (v, i) => (undercut && foreground.mask[i] && distance(labAt(pixels, i), undercut) < 9 && (v || nearHair(hair.mask, i, width)) ? UNDERCUT : v ? HAIR : 0)),
  });
  const bodyMap = ({ pixels: { x: center, y: soles, unit } }: Drawing) => (x: number, y: number): [number, number] => [center + x * unit, soles - y * unit];
  const headMap = (f: FaceFrame) => (u: number, v: number): [number, number] => {
    const p = fromHead(f, u, v);
    return [p.x, p.y];
  };
  const add = (view: ViewName, layout: 'body' | 'head', sample: Sample, map: ReturnType<typeof bodyMap>, unit: number, face?: Point[]) => {
    const grid = board(layout, sample, map);
    out.push({ view, board: grid, cells: partCells(grid, colors, 1 - unit), head: unit, face, sole });
  };
  if (body && front) add('body', 'body', labelled(body), bodyMap(front), front.head);
  if (faceView || !front) add('face', 'head', labelled(head), headMap(head.face), 1, near.face);
  if (back.head) add('headBack', 'head', back.head, headMap(back.head.face), 1);
  if (back.body && rear) add('bodyBack', 'body', back.body, bodyMap(rear), rear.head);
  // Without a front view there is no shape to add depth to.
  if (side && (front || rear)) add('bodySide', 'body', side, bodyMap(side.drawing), side.drawing.head);
  return out;
}
const nearHair = (hair: Uint8Array, i: number, w: number) => [6, -6, 6 * w, -6 * w].some((d) => hair[i + d]);

export interface FitReport {
  /** Each pair is before and after. Null where nothing could be compared. */
  hairOverlap: [number, number] | null;
  hairColor: [number, number] | null;
  skinColor: [number, number] | null;
  /** Average distance of landmarks, jaw line and brows from the picture, in millimetres on the character. */
  face: [number, number] | null;
  /** Mean distance of the cheek, jaw and chin outline, in face widths. */
  jaw: [number, number] | null;
  /** How far the drawn eyes, brows and mouth are from the picture. 0 is the same drawing, about 1 shares nothing. */
  drawnFace: [number, number] | null;
  /** Width of the mouth line in face widths: in the picture, and before and after. */
  mouth: { wanted: number; width: [number, number] } | null;
  /** Viewing angle of the head in the picture, in degrees. */
  view: { yaw: number; pitch: number };
  /** Hair outline overlap from behind. */
  backHair: [number, number] | null;
  /** One entry per picture of the whole figure. */
  body: {
    back: boolean;
    /** Outline overlap below the chin: as the character stands, posed like the picture, after fitting. */
    overlap: [number, number, number];
    /** Distance between the outlines in thousandths of the eye height, posed and after fitting. */
    gap: [number, number];
    stance: Stance;
    lens: Lens;
    used: boolean;
  }[];
  bodyChanged: boolean;
  /** Outline overlap from the side: posed like the picture, and after fitting depth. */
  side: { overlap: [number, number]; used: boolean } | null;
  /** Every picture against the first guess and against the result, read with the same code. */
  scores: Scorecard | null;
  seconds: number;
  renders: number;
  notes: string[];
}

const pause = () => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, 60);
  requestAnimationFrame(() => { clearTimeout(timer); resolve(); });
});
/** Lets the page draw, but not after every measurement. */
const breathe = () => {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < 120) return;
    await pause();
    last = performance.now();
  };
};
const two = (v: number) => Math.round(v * 1000) / 1000;

type Tailor = CharacterAssembler & { setFaceDesign?: (design?: FaceDesign, options?: { refit?: boolean }) => void; setOutfitDesign?: (design: OutfitDesign) => void };
const SIZE = 384;

/** Reads the live character with the code that read the pictures. */
class Mirror {
  stage: CharacterStage;
  renders = 0;
  near = null as unknown as Shot;
  /** Eyes and chin in the head's own space, so they stay valid when proportions change. */
  readonly eyes = new THREE.Vector3();
  readonly chin = new THREE.Vector3();

  constructor(private readonly instance: CharacterInstance, private readonly models: PhotoModels, private readonly goal: FitGoal) {
    this.stage = this.renew();
  }
  /** The stage stands where the head is, so it moves when proportions change. */
  renew(): CharacterStage {
    this.face = null;
    return (this.stage = new CharacterStage(this.instance, Math.max(...this.goal.shape.drop, this.goal.back ? lowestHair(this.goal.back.grid) : 0)));
  }
  hairMask(behind = false): Uint8Array {
    this.instance.hair.reset();
    this.renders++;
    return this.stage.mask(this.stage.head, 'hair', { behind });
  }
  findFace(): Point[] | null {
    this.instance.hair.reset();
    this.renders++;
    this.near = this.stage.look(this.stage.face);
    const detector = () => this.models.face.detect(this.near.canvas).faceLandmarks[0]?.map((p) => ({ x: p.x * SIZE, y: p.y * SIZE, z: p.z * SIZE }));
    const drawing = () => readDrawnLandmarks(this.near.pixels, toLab(this.near.pixels));
    // The same reader on both sides. Its habits then cancel out, and the other one helps where it finds nothing.
    const seen = (this.goal.measuredFace ? drawing() ?? detector() : detector() ?? drawing()) ?? null, { yaw, pitch } = this.stage.turn;
    if (seen) this.face = { points: seen, yaw, pitch };
    return seen;
  }
  /** Where the face was last seen from here. Trying haircuts can cover it, but does not move it. */
  private face: { points: Point[]; yaw: number; pitch: number } | null = null;
  private lastFace(): Point[] | null {
    const { yaw, pitch } = this.stage.turn;
    return this.face && this.face.yaw === yaw && this.face.pitch === pitch ? this.face.points : null;
  }
  look() {
    const points = this.findFace() ?? this.lastFace();
    if (!points) return null;
    this.renders += 2;
    const { stage, near } = this, close = frameFromLandmarks(points), nearLab = toLab(near.pixels);
    const skin = skinColor(nearLab, SIZE, SIZE, close, points).color;
    // The same face in the window that shows all the hair.
    const zoom = stage.face.half / stage.head.half;
    const wide = (f: FaceFrame): FaceFrame => ({ ...f, unit: f.unit * zoom, x: SIZE / 2 + (f.x - SIZE / 2) * zoom, y: SIZE / 2 + (f.y - SIZE / 2) * zoom + ((stage.head.y - stage.face.y) * Math.cos(THREE.MathUtils.degToRad(stage.turn.pitch)) * SIZE) / (2 * stage.head.half) });
    // Drawn faces are often longer or narrower. Hair is compared with the heads laid over each other,
    // not by the chin alone, or a longer chin would shrink all the hair.
    const jaw = this.jaw(points), same = this.goal.jaw;
    if (jaw && same) {
      const goal = frameFromLandmarks(this.goal.landmarks), scale = jaw.frame.unit / same.frame.unit;
      const frame = wide({ ...close, x: jaw.frame.x + (goal.x - same.frame.x) * scale, unit: goal.unit * scale });
      return { lab: toLab(stage.look(stage.head).pixels), frame, own: wide(close), mask: this.hairMask(), skin, points, near: near.pixels };
    }
    const frame = wide(this.goal.landmarks.length > 400 ? { ...close, ...landmarkFrame(this.goal.landmarks, points) } : close), own = wide(close);
    return { lab: toLab(stage.look(stage.head).pixels), frame, own, mask: this.hairMask(), skin, points, near: near.pixels };
  }
  jaw(points: Point[]): JawProfile | null {
    this.renders++;
    return readJaw({ width: SIZE, height: SIZE }, points, depthEdge(this.stage.depth(this.stage.face)));
  }
  /** Remembers where the eyes and the chin are. Null when no face is found. */
  start() {
    const seen = this.look();
    if (!seen) return null;
    const { stage } = this, at = (v: number) => stage.head.y + stage.head.half * (1 - (2 * v) / SIZE);
    this.eyes.set(stage.head.x, at(seen.own.y), stage.head.z + 0.08);
    this.chin.copy(this.eyes).setY(at(seen.own.y + seen.own.unit));
    for (const p of [this.eyes, this.chin]) this.instance.boneMap.Head!.worldToLocal(p);
    return seen;
  }

  private sample(window: Window, options: Shooting): Sample {
    const { stage, goal } = this;
    this.renders += 3;
    const { pixels } = stage.look(window, options), lab = toLab(pixels), hair = stage.mask(window, 'hair', options);
    const dark = goal.undercut && (goal.undercut[0] + goal.hair[0]) / 2;
    return {
      width: pixels.width, height: pixels.height, lab, mask: stage.mask(window, 'figure', options),
      labels: Uint8Array.from(hair, (v, i) => (v ? (dark && lab[3 * i]! < dark ? UNDERCUT : HAIR) : 0)),
    };
  }
  /** One view of the character on the grid of its picture. */
  board({ view }: ScoreGoal, turn: { yaw: number; pitch: number }, poses: Pose[], profile: SidePose | null): { board: Board; points: Point[] | null } | null {
    const { stage, instance } = this, behind = view === 'headBack' || view === 'bodyBack', kept = stage.turn;
    const size = 768;
    instance.hair.reset();
    try {
      if (view === 'face' || view === 'headBack') {
        stage.turn = view === 'face' ? turn : { yaw: 0, pitch: 0 };
        const seen = this.look();
        if (!seen) return null;
        stage.turn = view === 'face' ? turn : { yaw: 0, pitch: 0 };
        const k = size / SIZE, f = { ...seen.frame, x: seen.frame.x * k, y: seen.frame.y * k, unit: seen.frame.unit * k };
        return { points: seen.points, board: board('head', this.sample(stage.head, { behind, size }), (u, v) => { const p = fromHead(f, u, v); return [p.x, p.y]; }) };
      }
      const sideways = view === 'bodySide' ? profile : null, front = sideways ? null : poses.find((p) => p.back === behind);
      if (!sideways && (view === 'bodySide' || !front)) return null;
      const lens = front?.lens ?? sideLens, offset = (front ?? sideways)!.offset;
      const posed = new PosedFigure(instance, isHair, this.eyes, this.chin);
      try {
        if (sideways) posed.poseSide(sideways.stance);
        else posed.pose(front!.stance);
        instance.hair.reset();
        const pivot = pivotOf(), { unit, ground, floor, x, z } = posed.view(project(lens, pivot, behind)).frame;
        const half = Math.max(0.64 * unit, 1.3 * unit + ground - pivot, pivot - ground + 0.03 * unit), scale = size / 2 / half;
        stage.turn = { yaw: lens.yaw, pitch: lens.pitch };
        const sample = this.sample({ x, y: pivot + floor, z, half }, { behind, size, inverse: lens.inverse });
        return { points: null, board: board('body', sample, (X, Y) => [size / 2 + (X - offset) * unit * scale, size / 2 - (Y * unit + ground - pivot) * scale]) };
      } finally {
        posed.dispose();
      }
    } finally {
      stage.turn = kept;
    }
  }
  score(turn: { yaw: number; pitch: number }, poses: Pose[], profile: SidePose | null): ViewScore[] {
    return this.goal.scores.flatMap((view) => {
      const got = this.board(view, turn, poses, profile);
      return got ? [scoreView(view, got.board, got.points)] : [];
    });
  }
}
/** Stance, lens and sideways shift that lay the character over a picture. */
interface Pose { back: boolean; stance: Stance; lens: Lens; offset: number }
interface SidePose { stance: SideStance; offset: number }
/** From the character's right, so that it faces to the right in the picture. */
const sideLens: Lens = { inverse: 0, pitch: 0, yaw: 90 };
const pivotOf = () => useCreatorStore.getState().config.body.height / 2;

/** Holds the character still while it is measured. */
async function still<T>(instance: CharacterInstance, work: () => Promise<T>): Promise<T> {
  const release = holdMotion();
  await pause();
  await pause();
  const calm = instance.face.suppressed;
  instance.face.suppressed = true;
  instance.face.update(Math.max(0.02, instance.face.duration));
  try {
    return await work();
  } finally {
    instance.face.suppressed = calm;
    release();
  }
}

/** Lays the character over the figures without changing it. */
async function matchPoses(mirror: Mirror, instance: CharacterInstance, goal: FitGoal): Promise<Pick<BodyFit, 'views' | 'side'>> {
  if (!goal.drawings.length) return { views: [], side: null };
  const posed = new PosedFigure(instance, isHair, mirror.eyes, mirror.chin), pivot = pivotOf();
  try {
    return await fitBody(goal.drawings, {
      knobs: [], rest: posed.stance(),
      build(_, stance, lens, back) {
        posed.pose(stance);
        return posed.view(project(lens, pivot, back));
      },
      buildSide(_, stance, yaw) {
        posed.poseSide(stance);
        return posed.view(project({ ...sideLens, yaw }, pivot));
      },
    }, { pause: breathe(), side: goal.side });
  } finally {
    posed.dispose();
  }
}
async function findTurn(mirror: Mirror, goal: FitGoal) {
  const none = { yaw: 0, pitch: 0 }, wait = breathe();
  if (goal.landmarks.length <= 400) return none;
  // The face is held fixed, only the camera moves.
  const view = await estimateView(goal.landmarks, async (yaw, pitch) => {
    await wait();
    mirror.stage.turn = { yaw, pitch };
    return mirror.findFace();
  });
  mirror.stage.turn = none;
  return isTurned(view, !!goal.photo) ? { yaw: view.yaw, pitch: view.pitch } : none;
}
/**
 * A few degrees are drawing style. On drawn faces the detector tells a turn to the side well, but reads up to 14 degrees of
 * tilt from a face that looks straight ahead, so a tilt alone has to be larger.
 */
export function isTurned({ yaw, pitch, before, after }: { yaw: number; pitch: number; before: number; after: number }, photo: boolean): boolean {
  return Math.hypot(yaw, pitch) > 6 && after < 0.9 * before && (photo || Math.abs(yaw) > 6 || Math.abs(pitch) > 16);
}

/** Scores the character as it is now. Changes nothing. */
export async function scoreCharacter(goal: FitGoal, models: PhotoModels): Promise<ViewScore[]> {
  const instance = (await getCreatorAssembler()).getInstance();
  if (!instance) throw new Error('Load a character first.');
  return still(instance, async () => {
    const mirror = new Mirror(instance, models, goal);
    if (!mirror.start()) throw new Error('The face of the character could not be measured.');
    const turn = await findTurn(mirror, goal);
    const { views, side } = await matchPoses(mirror, instance, goal);
    return mirror.score(turn, views, side);
  });
}

export async function fitCharacter(goal: FitGoal, first: PhotoPatch, models: PhotoModels, { seconds = 20, progress, preserveHair = false }: { seconds?: number; preserveHair?: boolean; progress?: (text: string) => void } = {}): Promise<{ patch: PhotoPatch; shape: BodyShape | null; report: FitReport; fittedHair?: UniversalHairDesign }> {
  const assembler = await getCreatorAssembler() as Tailor;
  const instance = assembler.getInstance();
  if (!instance) throw new Error('Load a character first.');
  const started = performance.now();
  const report: FitReport = { hairOverlap: null, backHair: null, hairColor: null, skinColor: null, face: null, jaw: null, drawnFace: null, mouth: null, view: { yaw: 0, pitch: 0 }, body: [], side: null, bodyChanged: false, scores: null, seconds: 0, renders: 0, notes: [...goal.skipped] };
  const config = useCreatorStore.getState().config;
  const changed = () => useCreatorStore.getState().config !== config;
  const mirror = new Mirror(instance, models, goal);
  const session: Session = {
    goal, assembler, instance, mirror, report, patch: structuredClone(first), config, shape: null, progress,
    until: (share) => {
      const from = performance.now();
      return () => performance.now() - from > seconds * 1000 * share || changed();
    },
    check: () => { if (changed()) throw new Changed(); },
  };
  try {
    return await still(instance, async () => {
      // A long fringe would hide the very face that places everything else.
      if (!preserveHair) showFace(session, true);
      let seen = mirror.start();
      if (!seen && goal.measured && canApply('faceDesign') && assembler.setFaceDesign) {
        // After a round of fitting the face can look like nothing the readers know. The one first read did not.
        assembler.setFaceDesign(goal.measured as unknown as FaceDesign);
        seen = mirror.start();
      }
      if (!seen) {
        assembler.setFaceDesign?.(session.patch.faceDesign as FaceDesign);
        if (!preserveHair) showFace(session, false);
        report.notes.push('The face of the character could not be measured, so the first guess was kept.');
        return { patch: first, shape: null, report };
      }
      report.view = await findTurn(mirror, goal);
      if (canApply('faceDesign')) assembler.setFaceDesign?.(session.patch.faceDesign as FaceDesign);
      if (!preserveHair) showFace(session, false);
      await cutClothes(session);
      const { before, after, side } = await shapeBody(session);
      mirror.renew();
      mirror.stage.turn = report.view;
      if (!preserveHair) showFace(session, true);
      await shapeFace(session);
      mirror.findFace();
      if (!preserveHair) showFace(session, false);
      if (!preserveHair) await shapeHair(session);
      const original=config.appearance.universalHairDesign;
      let fittedHair:UniversalHairDesign|undefined;
      if(preserveHair && original?.construction){
        if(!original.cropFit && !original.reconstruction && !original.bundles.length && goal.hasHair){
          await shapeHair(session,true);
          const converted=assembler.transferPhotoCut(session.patch.hairDesign,original);
          assembler.setUniversalHairDesign(converted);
          fittedHair=await fitPlannedHair(session,converted,original);
        }else fittedHair=original;
      }
      await matchColors(preserveHair ? {...session, goal:{...goal, hasHair:false}} : session);
      await matchClothes(session, after);
      mirror.renew();
      await pause();
      report.scores = { before, after: mirror.score(report.view, after, side) };
      return { patch: session.patch, shape: session.shape, report, fittedHair };
    });
  } catch (error) {
    // Trials live only in the viewport. Put back what the character really is.
    const now = useCreatorStore.getState().config;
    if (assembler.getInstance() === instance) {
      if (now.appearance.universalHairDesign && !changed()) assembler.setUniversalHairDesign(now.appearance.universalHairDesign);
      if (now.appearance.hairDesign) assembler.setHairDesign(now.appearance.hairDesign);
      if (canApply('faceDesign')) assembler.setFaceDesign?.((now.appearance as { faceDesign?: FaceDesign }).faceDesign);
      assembler.setSkinTone(now.appearance.skinTone);
      for (const [name, value] of Object.entries(now.body.morphs)) assembler.setMorph(name, value);
      assembler.setProportions(now.body.proportions);
      assembler.setHeight(now.body.height);
      const { outfitDesign } = now.appearance as { outfitDesign?: OutfitDesign };
      if (outfitDesign) assembler.setOutfitDesign?.(outfitDesign);
    }
    if (!(error instanceof Changed)) throw error;
    report.notes.push('Fitting stopped because the character was changed.');
    return { patch: first, shape: null, report };
  } finally {
    report.renders += mirror.renders;
    report.seconds = Math.round((performance.now() - started) / 100) / 10;
  }
}
class Changed extends Error {}

interface Session {
  goal: FitGoal;
  assembler: Tailor;
  instance: CharacterInstance;
  mirror: Mirror;
  report: FitReport;
  patch: PhotoPatch;
  config: CharacterConfig;
  shape: BodyShape | null;
  progress?: (text: string) => void;
  /** Starts the clock of one stage: true once this share of the budget is used up. */
  until: (share: number) => () => boolean;
  check: () => void;
}

/** How loose the clothes are, before the body is shaped underneath them. A robe is read as one piece and keeps its cut. */
async function cutClothes({ goal, assembler, instance, mirror, patch, config, until, check, progress }: Session): Promise<void> {
  const worn = (config.appearance as { outfitDesign?: OutfitDesign }).outfitDesign, design = patch.outfitDesign;
  if (!worn || !assembler.setOutfitDesign || !goal.drawings.length || goal.robed || !(design.top || design.bottom)) return;
  progress?.('Measuring how loose the clothes are');
  const { views, side } = await matchPoses(mirror, instance, goal), pivot = pivotOf(), stop = until(0.15);
  const fair = goal.drawings.flatMap(({ drawing }, k) => {
    const v = views[k]!;
    return v.used && v.outline.registered.full > TRUSTED ? [{ v, overlap: silhouette(drawing, { top: Math.max(0.8, 1 - 1.15 * drawing.head) }) }] : [];
  });
  if (!fair.length) return;
  const beside = goal.side && side?.used ? silhouette(goal.side, { top: Math.max(0.8, 1 - 1.15 * goal.side.head) }) : null;
  const dressed = (cut: Cut): OutfitDesign => ({ ...design, ...(design.top && { top: { ...design.top, fit: cut.top } }), ...(design.bottom && { bottom: { ...design.bottom, fit: cut.bottom } }) });
  const cut = await searchCut({ top: design.top?.fit ?? 0.5, bottom: design.bottom?.fit ?? 0.5 }, async (next) => {
    assembler.setOutfitDesign!(dressed(next));
    await pause();
    check();
    const posed = new PosedFigure(instance, isHair, mirror.eyes, mirror.chin);
    try {
      const scores = fair.map(({ v, overlap }) => {
        posed.pose(v.stance);
        const figure = posed.view(project(v.lens, pivot, v.back));
        for (let i = 0; i < figure.points.length; i += 2) figure.points[i]! += v.offset;
        return overlap(figure);
      });
      if (beside) {
        posed.poseSide(side!.stance);
        const figure = posed.view(project(sideLens, pivot));
        for (let i = 0; i < figure.points.length; i += 2) figure.points[i]! += side!.offset;
        scores.push(beside(figure));
      }
      return scores;
    } finally {
      posed.dispose();
    }
  }, stop);
  patch.outfitDesign = dressed(cut);
  assembler.setOutfitDesign(patch.outfitDesign);
  await pause();
}

/** How much larger the head has to be so that eyes to chin takes the wanted part of the eye height. The neck stays where it is. */
export function headSizeFor(share: number, head: THREE.Object3D, eyes: THREE.Vector3, chin: THREE.Vector3): number {
  const base = head.getWorldPosition(new THREE.Vector3()).y, eye = head.localToWorld(eyes.clone()).y, face = eye - head.localToWorld(chin.clone()).y;
  const room = face - share * (eye - base);
  return room > 0.1 * face ? (share * base) / room : 1;
}

/** Childlike drawings put the eyes low on a large head. The eyes of the model cannot move, so its head meets them halfway. */
export function withCrown(size: number, crown: number): number {
  return size > 1.25 ? size * Math.sqrt(Math.min(1.5, Math.max(1, crown / 1.5))) : size;
}

/** Proportions and body shape from every picture of the whole figure. Also scores the first guess, in the matched poses. */
async function shapeBody(session: Session): Promise<{ before: ViewScore[]; after: Pose[]; side: SidePose | null }> {
  const { goal, assembler, instance, mirror, report, until } = session;
  let { config } = session;
  if (!goal.drawings.length) return { before: mirror.score(report.view, [], null), after: [], side: null };
  session.progress?.('Fitting body proportions');
  const front = goal.drawings.find((d) => !d.back), size = config.body.proportions.headSize ?? 1, wanted = front && instance.boneMap.Head ? withCrown(headSizeFor(front.drawing.head, instance.boneMap.Head, mirror.eyes, mirror.chin) * size, goal.shape.crown) : size;
  // Ordinary heads differ by a few percent, which the other proportions settle. Drawn ones can be twice as large.
  const resized = Math.abs(wanted / size - 1) > 0.12;
  if (resized) {
    config = { ...config, body: { ...config.body, proportions: { ...config.body.proportions, headSize: Math.round(100 * Math.min(2, Math.max(0.85, wanted))) / 100 } } };
    assembler.setProportions(config.body.proportions);
    mirror.renew();
  }
  const posed = new PosedFigure(instance, isHair, mirror.eyes, mirror.chin);
  try {
    const { knobs, depth, apply, shapeOf } = bodyKnobs(assembler, config, instance.capabilities.supportedMorphs.filter((key) => !goal.robed || !['waistWidth', 'hipWidth', 'bodyMass', 'torsoDepth'].includes(key)));
    const pivot = pivotOf(), put = (values: Record<string, number>) => {
      posed.pose(null);
      apply(values);
    };
    let sideTime: (() => boolean) | null = null;
    // A corrected head tells an ordinary one from a large one, but no tall body from a short one. Then the head stays as it is.
    const head = goal.rescaled && !resized ? posed.view(project(sideLens, pivot)).head : null;
    const fit = await fitBody(head ? goal.drawings.map((d) => ({ ...d, drawing: { ...d.drawing, head } })) : goal.drawings, {
      knobs, depth, rest: posed.stance(),
      buildSide(values, stance, yaw): View {
        report.renders++;
        put(values);
        posed.poseSide(stance);
        return posed.view(project({ ...sideLens, yaw }, pivot));
      },
      build(values, stance, lens, back): View {
        report.renders++;
        put(values);
        posed.pose(stance);
        return posed.view(project(lens, pivot, back));
      },
    }, { stop: until(0.2), stopSide: () => (sideTime ??= until(0.2))(), pause: breathe(), side: goal.side });
    session.check();
    put({});
    const before = mirror.score(report.view, fit.views.map((v) => ({ back: v.back, ...v.before })), fit.side?.before ?? null);
    put(fit.values);
    report.body = fit.views.map((v) => ({
      back: v.back, overlap: [two(v.outline.start.full), two(v.outline.registered.full), two(v.outline.after.full)], gap: [two(v.gap.registered), two(v.gap.after)],
      stance: v.stance, lens: v.lens, used: v.used,
    }));
    if (fit.side) report.side = { overlap: [two(fit.side.outline.registered.full), two(fit.side.outline.after.full)], used: fit.side.used };
    if (fit.side?.slanted) report.notes.push('The side picture shows the figure at an angle, so depth was not measured. A straight view from the side works best.');
    else if (fit.side && !fit.side.used) report.notes.push('The side picture of the figure did not line up, so depth was not measured.');
    report.bodyChanged = fit.accepted;
    if (fit.accepted || resized) session.shape = shapeOf(fit.accepted ? fit.values : {});
    if (!fit.accepted && fit.views.every((v) => v.outline.registered.full < TRUSTED)) report.notes.push('The pose of the figure could not be matched closely enough, so body proportions were left alone.');
    const lost = fit.views.find((v) => !v.used);
    if (lost) report.notes.push(`The ${lost.back ? 'back' : 'front'} picture of the figure did not line up, so only the other one shaped the body.`);
    return { before, after: fit.views.map(({ back, stance, lens, offset }) => ({ back, stance, lens, offset })), side: fit.side };
  } finally {
    posed.dispose();
  }
}

/**
 * Lays the hair of the picture over a render, moved and scaled a little where that agrees better. Moving has a price,
 * so the picture stays put without a reason. `loose` is for heads from behind, whose size no face confirms.
 */
export function placements(move: FitGoal['moved'], loose = false): (got: HairGrid) => { overlap: number; price: number } {
  const list: { grid: HairGrid; price: number }[] = [], price = loose ? 0.4 : 1;
  for (const scale of loose ? [0.88, 0.91, 0.94, 0.97, 1, 1.03, 1.06, 1.09, 1.12] : [0.94, 0.97, 1, 1.03, 1.06]) for (const v of [-0.1, -0.05, 0, 0.05, 0.1]) for (const u of [-0.04, 0, 0.04]) {
    const still = scale === 1 && !u && !v;
    list.push({ grid: move(u, v, scale), price: still ? 0 : price * (5 * (scale - 1) ** 2 + 2 * (u * u + v * v)) + 0.002 });
  }
  return (got) => list.map(({ grid, price }) => ({ overlap: overlap(grid, got), price })).reduce((a, b) => (b.overlap - b.price > a.overlap - a.price ? b : a));
}
/** Usual lengths in centimetres. A parted fringe has to be longer to reach as low. */
const FRINGE = { spikes: 7.5, swept: 8.5, curtain: 10, blunt: 7, parted: 8 } as const;
/** Cuts that a reader easily takes for each other. Tied hair is only considered where tails were seen. */
function likeStyles({ style, sideLength, backLength }: HairDesign): HairDesign['style'][] {
  const long = Math.max(sideLength, backLength) > 24;
  return ((long ? ['long', 'hime', 'wolf'] : ['layered', 'tousled', 'wolf', 'bob']) as HairDesign['style'][]).filter((s) => s !== style);
}
/** Score the mounted hair on the same fixed head frame for every trial.
 * Change one region at a time and keep the original if either view regresses. */
async function fitPlannedHair({goal,assembler,mirror,report,until,check,progress}:Session,original:UniversalHairDesign,alternative?:UniversalHairDesign){
  const start=goal.hasHair?mirror.look():null;
  if(!start) return original;
  progress?.('Comparing reconstructed locks on your character');
  const stop=until(0.35),turn=mirror.stage.turn;
  let rear:FaceFrame|null=null;
  if(goal.back){
    mirror.stage.turn={yaw:0,pitch:0};
    rear=mirror.look()?.frame??null;
    mirror.stage.turn=turn;
  }
  const evaluate=()=>{
    const mask=mirror.hairMask();
    const grid=hairGrid(mask,SIZE,SIZE,start.frame);
    const shape=measureHair(mask,SIZE,SIZE,start.frame,start.lab);
    let back=1;
    if(rear&&goal.back){
      mirror.stage.turn={yaw:0,pitch:0};
      try {back=overlap(goal.back.grid,hairGrid(mirror.hairMask(true),SIZE,SIZE,rear));}
      finally {mirror.stage.turn=turn;}
    }
    return {front:overlap(goal.grid,grid),back,shape,error:hairError(goal,{grid,shape})+0.7*(1-back)};
  };
  const first=evaluate();
  const row=(name:string,s:typeof first)=>({name,error:s.error,views:rear?{front:s.front,back:s.back}:{front:s.front} as Record<string,number>});
  const candidates=[row('Fitted original transfer',first)];
  if(original.transfer){
    assembler.previewPhotoCut(original.transfer.source);
    const baseline=evaluate();
    assembler.setUniversalHairDesign(original);
    candidates.push(row('Fitted original',baseline));
    if(first.front+0.005<baseline.front || first.back+0.005<baseline.back || first.error>baseline.error+0.005)
      throw new Error('Geometry transfer failed the rendered comparison');
  }
  let best=first,design=original,selected=candidates[0]!.name;
  const trial=(candidate:UniversalHairDesign,name='Refinement '+candidates.length)=>{
    check();
    assembler.setUniversalHairDesign(candidate);
    const score=evaluate();
    const measured=row(name,score);
    candidates.push(measured);
    if(improvesHair(measured,row(selected,best))){
      selected=name;
      best=score;
      design=candidate;
    } else assembler.setUniversalHairDesign(design);
  };
  if(alternative)trial(alternative,'Reference draft');
  const proposal=assembler.refinePlannedHair(design);
  if(proposal!==design) trial(proposal);
  for(let pass=0;pass<2;pass++){
    const previous=best;
    const fringe=goal.shape.fringe.flatMap((v,i)=>{
      const seen=best.shape.fringe[i];
      return v!=null&&seen!=null?[seen-v]:[];
    });
    const regions:[string,number][]=[
      ['frontFringe',goal.frontal&&fringe.length?fringe.reduce((s,v)=>s+v,0)/fringe.length:0],
      ['rightSide',goal.shape.drop[0]-best.shape.drop[0]],
      ['leftSide',goal.shape.drop[1]-best.shape.drop[1]],
      ['upperRear',rear?1-best.back:0],
    ];
    for(const [region,error] of regions.sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))){
      if(stop()||Math.abs(error)<0.025) break;
      if(!design.locks.some(l=>l.regionId===region)) continue;
      for(const direction of [1,-1]){
        const candidate=structuredClone(design);
        const delta=Math.sign(error)*direction*Math.min(0.014,Math.abs(error)*0.055)/(pass+1);
        for(const l of candidate.locks) if(l.regionId===region) l.controlPoints.forEach((p,i,path)=>{
          p[1]-=delta*(i/(path.length-1))**2;
        });
        trial(candidate);
        if(design===candidate||stop()) break;
      }
      await pause();
      check();
    }
    if(previous===best) break;
  }
  report.hairOverlap=[two(first.front),two(best.front)];
  if(rear) report.backHair=[two(first.back),two(best.back)];
  report.notes.push('Compared editable hair on the mounted head. Hidden layers and attachment still need review.');
  return {...design,comparison:{space:'studio' as const,selected,candidates}};
}

async function shapeHair({ goal, assembler, mirror, patch, report, until, check, progress }: Session,preview=false): Promise<void> {
  const put=(d:HairDesign)=>preview?assembler.previewPhotoCut(d):assembler.setHairDesign(d);
  const start = goal.hasHair ? mirror.look() : null;
  if (!start) return;
  progress?.('Fitting the hair');
  const front = mirror.stage.turn, own = start.frame;
  // From behind the head is level, whatever the turn of the face in the front picture.
  let rear: FaceFrame | null = null;
  if (goal.back) {
    mirror.stage.turn = { yaw: 0, pitch: 0 };
    rear = mirror.look()?.frame ?? null;
    mirror.stage.turn = front;
  }
  const see = () => {
    const mask = mirror.hairMask();
    return { grid: hairGrid(mask, SIZE, SIZE, own), shape: measureHair(mask, SIZE, SIZE, own, start.lab) };
  };
  const seeBack = () => {
    mirror.stage.turn = { yaw: 0, pitch: 0 };
    const grid = hairGrid(mirror.hairMask(true), SIZE, SIZE, rear!);
    mirror.stage.turn = front;
    return grid;
  };
  // Any tousled cut can be thick. Cropped ones carry sideburns and keep short, stiff tufts.
  const cropped = patch.hairDesign.sideburns !== undefined;
  const cut = (base: HairDesign) => {
  const thick = base.style === 'tousled';
  const design = thick ? { ...base, bulk: base.bulk ?? 0 } : base;
  const same = !rear && design.sideLength === design.backLength && design.style !== 'twinTails' && design.style !== 'ponytail';
  // Few wide strands with straight ends leave gaps between them.
  const straight = design.fringe === 'blunt';
  const keys: HairControl[] = ['frontLength', 'sideLength', 'volume', 'spike', ...(thick ? ['bulk' as const] : []), ...(same ? [] : ['backLength' as const]), 'density', 'lockWidth', ...(design.style === 'ponytail' ? ['tieHeight' as const] : []), ...(design.fringe === 'swept' || design.fringe === 'curtain' || design.fringe === 'parted' ? ['part' as const] : [])];
  const steps: Partial<Record<HairControl, [number, number]>> = { frontLength: [2, 0.5], sideLength: [3, 0.5], backLength: [design.backLength > 20 ? 6 : 2, design.backLength > 20 ? 2 : 0.5], volume: [0.2, 0.05], spike: [0.2, 0.05], bulk: [0.3, 0.05], density: [0.2, 0.1], lockWidth: [0.25, 0.1], part: [0.2, 0.1], tieHeight: [0.12, 0.04] };
  // Stay on the slider positions the user can set.
  const shaped = (v: Record<string, number>) => {
    const snapped = Object.fromEntries(Object.entries(v).map(([k, x]) => {
      const { min, max, step } = hairControls[k as HairControl];
      return [k, two(Math.min(max, min + Math.round((x - min) / step) * step))];
    }));
    return { ...design, ...snapped, ...(same ? { backLength: snapped.sideLength! } : {}) };
  };
  const initial = Object.fromEntries(keys.map((k) => [k, design[k] as number]));
  const free = goal.frontal ? keys : keys.filter((k) => k !== 'frontLength' && k !== 'part');
  const knobs = free.map((key) => ({ // Hair lying flat or as fine needles can measure well and still look wrong.
    key, min: cropped && (key === 'sideLength' || key === 'backLength') ? 2.5 : cropped && key === 'frontLength' ? 1.5 : cropped && key === 'spike' ? 0.7 : key === 'density' && straight ? 1.1 : key === 'density' && design.fringe === 'parted' ? 1 : key === 'lockWidth' ? (design.fringe === 'parted' ? 1 : 0.8) : key === 'volume' ? (design.style === 'tousled' ? 0.45 : design.fringe === 'parted' ? 0 : 0.2) : hairControls[key].min, max: key === 'lockWidth' ? (straight ? 1 : Math.max(1.3, design.lockWidth)) : hairControls[key].max, step: steps[key]![0], finest: steps[key]![1] }));
  // Fine, dense locks and full, broad ones are different valleys that single steps do not connect.
  const starts = [initial, ...(thick ? [{ ...initial, bulk: 0.8 }, { ...initial, bulk: 0.7, sideLength: 4, lockWidth: 1.2 }, { ...initial, bulk: 0.4 }] : []), ...(goal.shape.jagged > 0.02 ? [{ density: 1, lockWidth: 1.25, spike: 0.9, volume: 0.7 }, { density: 1.2, lockWidth: 0.9, spike: 1, volume: 0.5 }].map((other) => ({ ...initial, ...other })) : [])];
  return { shaped, initial, keys, knobs, starts };
  };
  type Cut = ReturnType<typeof cut>;
  let count = 0;
  const target = { ...goal };
  let spot: (u: number, v: number, scale: number) => HairGrid;
  if (!goal.frontal) {
    // Register the outlines first. Otherwise the turn itself would count as a difference in the haircut.
    const base = see().grid;
    const found = await descend({ u: 0, v: 0, scale: 1 }, [{ key: 'u', min: -0.5, max: 0.5, step: 0.16, finest: 0.02 }, { key: 'v', min: -0.4, max: 0.4, step: 0.16, finest: 0.02 }, { key: 'scale', min: 0.75, max: 1.3, step: 0.1, finest: 0.02 }], ({ u, v, scale }) => 1 - overlap(goal.moved(u, v, scale), base), { stop: until(0.04) });
    spot = (u, v, scale) => goal.moved(found.values.u + u, found.values.v + v, found.values.scale * scale);
  } else {
    // A shut eye or a strand over the face moves the detected middle a little. That is no property of the haircut.
    const base = see().grid;
    const found = await descend({ u: 0 }, [{ key: 'u', min: -0.2, max: 0.2, step: 0.08, finest: 0.01 }], ({ u }) => 1 - overlap(goal.moved(u!, 0, 1), base) + 0.05 * Math.abs(u!), { stop: until(0.03) }, 1e-4);
    spot = (u, v, scale) => goal.moved(found.values.u! + u, v, scale);
  }
  target.grid = spot(0, 0, 1);
  // The face finder puts eyes and chin a few percent apart on two drawings of the same head. Taken as exact, that
  // error would turn into volume, so the picture may shift and scale a little, at a price.
  const laid = placements(spot), laidBehind = goal.back && placements(goal.back.moved, true);
  const overlapBefore = laid(see().grid).overlap, backBefore = rear && laidBehind!(seeBack()).overlap;
  const less = ({ overlap, price }: { overlap: number; price: number }) => 1 - overlap + price;
  const error = ({ shaped, initial, keys }: Cut) => async (v: Record<string, number>) => {
    put(shaped(v));
    if (++count % 3 === 0) await pause();
    // Far from the first guess needs a clear gain.
    const drift = keys.reduce((s, k) => s + Math.abs(v[k]! - initial[k]!) / (hairControls[k].max - hairControls[k].min), 0);
    const now = see(), behind = rear && seeBack();
    return hairError(target, now) - (1 - overlap(target.grid, now.grid)) + less(laid(now.grid)) + (behind ? 0.7 * less(laidBehind!(behind)) : 0) + 0.03 * drift;
  };
  // The reader names one cut and one fringe. Sliders cannot turn a bob into a wolf cut, so its neighbors get a try.
  const stop = until(0.6);
  type Found = { cut: Cut; values: Record<string, number>; low: number };
  const attempt = async (design: HairDesign, all: boolean): Promise<Found> => {
    const own = cut(design), measure = error(own);
    let found: Found = { cut: own, values: own.initial, low: Infinity };
    for (const values of all ? own.starts : own.starts.slice(0, 1)) {
      const low = await measure(values);
      if (low < found.low) found = { cut: own, values, low };
    }
    return found;
  };
  const read = patch.hairDesign, tried = [await attempt(read, true)], ranked = () => tried.sort((a, b) => a.low - b.low);
  if (!cropped) {
    // The usual proportions of a style, in the lengths that were read. The reader tends to see too much volume.
    const usual = (style: HairDesign['style']): HairDesign => {
      const { volume, spike, frontLength, sideLength, backLength } = hairPreset(style);
      const back = read.sideLength * Math.min(1.6, Math.max(0.8, backLength / sideLength));
      return { ...read, style, volume, spike, frontLength, density: read.fringe === 'blunt' ? 1.2 : 1, backLength: read.backLength > 24 ? read.backLength : back };
    };
    // A tail seen from the side settles the cut.
    const styles = read.style === 'ponytail' ? [] : likeStyles(read);
    for (const style of [read.style, ...styles]) {
      if (!stop()) tried.push(await attempt(usual(style), false));
      if (style !== read.style && !stop()) tried.push(await attempt({ ...read, style }, style === 'tousled'));
    }
    if (goal.frontal && goal.shape.overSkin >= 0.4) {
      const best = ranked().map(({ cut, values }) => cut.shaped(values)), other = best.find((d) => d.style !== best[0]!.style);
      // Closed hair with few loose strands: a smooth cut starts far behind until its fringe and volume fit.
      const smooth = goal.shape.jagged < 0.045 && thinHair(goal.grid) < 0.12 && Math.max(read.sideLength, read.backLength) <= 24 ? { ...usual('bob'), volume: 0.3 } : null;
      // Loose strands over the forehead rule out hair that is combed to the sides.
      const fringes = (['spikes', 'swept', 'curtain', 'blunt', 'parted'] as const).filter((f) => f !== 'parted' || (goal.shape.jagged < 0.03 && Math.max(...goal.shape.fringe.map((v) => v ?? 1)) > 0.6));
      for (const design of [best[0]!, ...(other ? [other] : []), ...(smooth ? [smooth] : [])]) for (const fringe of fringes) {
        if ((fringe !== design.fringe || design === smooth) && !stop()) tried.push(await attempt({ ...design, fringe, frontLength: FRINGE[fringe], density: fringe === 'blunt' ? 1.2 : 1 }, false));
      }
    }
  }
  // A slightly better start may lead nowhere, so the best few go a little way before one is chosen.
  let ahead: Found[] = [];
  const kinds = new Set<string>();
  for (const one of ranked()) {
    const { style, fringe } = one.cut.shaped(one.values);
    if (ahead.length < 5 && !kinds.has(style + fringe)) ahead.push(one);
    kinds.add(style + fringe);
  }
  for (const [keep, finer, least] of [[2, 1, 0.004], [1, 2, 0.002]] as const) {
    const next: Found[] = [];
    for (const { cut, values } of ahead) {
      const { values: best, after } = await descend(values, cut.knobs.map((k) => ({ ...k, step: k.step / finer, finest: k.step / finer })), error(cut), { stop }, least);
      next.push({ cut, values: best, low: after });
    }
    ahead = next.sort((a, b) => a.low - b.low).slice(0, keep);
  }
  const winner = ahead[0]!;
  const result = await descend(winner.values, winner.cut.knobs, error(winner.cut), { stop }, 0.001);
  check();
  patch.hairDesign = { ...winner.cut.shaped(result.values), ...(goal.frontal && !cropped && looseTop(goal.grid) ? { ahoge: 1 } : {}) };
  put(patch.hairDesign);
  report.hairOverlap = [two(overlapBefore), two(laid(see().grid).overlap)];
  if (rear) report.backHair = [two(backBefore!), two(laidBehind!(seeBack()).overlap)];
}

/** Cuts the fringe of the first guess short, or grows it back. */
function showFace({ assembler, goal, patch }: Session, short: boolean): void {
  const design = patch.hairDesign;
  if (goal.hasHair && design.frontLength > 4) assembler.setHairDesign(short ? { ...design, frontLength: 3 } : design);
}

/** The surface of the head. The rest of a face is painted on it. */
const SURFACE = ['jawWidth', 'chinLength', 'chinWidth', 'cheekWidth', 'noseLength', 'noseWidth', 'lipFullness'];
/** Eyes, brows and mouth of a modeled face. */
const FEATURES = ['eyeSize', 'eyeOpen', 'eyeSpacing', 'eyeTilt', 'eyeHeight', 'browHeight', 'browAngle', 'mouthWidth', 'mouthCurve'];
const PAINT: Record<string, number> = { eyeOpen: 0.4, irisSize: 0.3, eyeSize: 0.3, eyeHeight: 0.3, eyeSpacing: 0.3, eyeTilt: 0.3, browHeight: 0.3, browAngle: 0.3, browThickness: 0.3, lashWeight: 0.4, mouthWidth: 0.4, mouthCurve: 0.3 };
/** How far fitting may move the chin, jaw, eye positions and mouth away from the measured face. */
const PROPORTION = 0.5;
const SIZES = ['eyeOpen', 'irisSize', 'eyeSize', 'lashWeight', 'browHeight', 'browThickness'];
/** Eye shapes far apart from each other. Small steps do not lead from one to the next. */
const EYES: Record<string, number>[] = [
  {}, { eyeOpen: 1, irisSize: -0.75, eyeSize: -0.3, eyeTilt: -0.4, lashWeight: -0.5, eyeHeight: 0.4 }, { eyeOpen: 0.5, irisSize: -0.35, eyeSize: -0.4, eyeTilt: -0.3, lashWeight: -0.4 }, { eyeOpen: -0.5, irisSize: -0.4, eyeSize: -0.3, lashWeight: -0.2 },
];

async function shapeFace({ goal, assembler, mirror, patch, config, report, until, check, progress }: Session): Promise<void> {
  if (goal.photo && !isAdultTemplate(config.body.assetId)) report.notes.push('The face in a photograph is only translated to the drawn style, not fitted point by point.');
  if (!goal.portrait || !fitsFace(goal, config.body.assetId) || !assembler.setFaceDesign) return;
  progress?.('Fitting the face');
  let design = patch.faceDesign as FaceDesign & Record<string, unknown>;
  // Proportions stay near the measured face. Pushed to their ends they trade one error for another.
  const measured = (goal.measured ??= { ...design }), near = (key: string) => {
    const from = typeof measured[key] === 'number' ? measured[key] : 0;
    return { min: Math.max(-1, from - PROPORTION), max: Math.min(1, from + PROPORTION) };
  };
  const wait = breathe(), put = (values: Record<string, number>) => assembler.setFaceDesign!({ ...design, ...values }, { refit: false });
  // Both faces are read by the same detector, so a modeled face can follow every point it finds.
  const traced=design.chinFlatness!=null || design.chinTaper!=null;
  const contourKeys=['jawWidth','chinWidth','chinLength','cheekWidth','mouthWidth','mouthCurve','lipFullness'];
  // Preserve paired portrait measurements through both numerical passes.
  const angular=design.eyeStyle==='angular_portrait';
  const knobs = (goal.photo ? [...SURFACE, ...FEATURES] : SURFACE).filter(key=>(!angular||!/^eye|^brow/.test(key))&&(!traced||!contourKeys.includes(key))).flatMap((key) => (typeof design[key] === 'number' ? [{ key, start: design[key] }] : []));
  const fit = await fitFace(goal.portrait, knobs, async (values) => {
    put(values);
    await wait();
    const points = mirror.findFace();
    return points && { portrait: readPortrait(mirror.near.pixels, points), scale: (2000 * mirror.stage.face.half) / SIZE };
  }, until(goal.photo ? 0.35 : 0.1));
  check();
  if (fit) design = { ...design, ...fit.values };
  const { jaw } = goal, now = jaw && mirror.findFace();
  if (jaw && now && !traced) {
    const keys = ['chinLength', 'jawWidth', 'chinWidth'].filter((k) => typeof design[k] === 'number');
    const error = async (values: Record<string, number>) => {
      put(values);
      await wait();
      // The same landmarks throughout: they only say where to look.
      const got = mirror.jaw(now), off = got && jawDifference(jaw, got);
      return (off ?? 1) + keys.reduce((s, k) => s + 0.002 * Math.abs(values[k]!), 0);
    };
    const start = Object.fromEntries(keys.map((k) => [k, design[k] as number]));
    const found = await descend(start, keys.map((key) => ({ key, ...near(key), step: 0.3, finest: 0.05 })), error, { stop: until(0.12) }, 5e-4);
    check();
    if (found.after < 0.5) {
      design = { ...design, ...Object.fromEntries(keys.map((k) => [k, two(found.values[k]!)])) };
      report.jaw = [two(found.before), two(found.after)];
    }
  }
  put({});
  const seen = goal.drawn && mirror.look();
  if (goal.drawn && seen && !angular) {
    // The head stays where it is, so its frame is found once and no trial depends on the detector.
    const frame = drawnFrame(seen.points, goal.jaw && mirror.jaw(seen.points)), colors = { skin: seen.skin, iris: goal.iris };
    const start = Object.fromEntries(Object.keys(PAINT).map((key) => [key, (design[key] as number | undefined) ?? 0]));
    // Turned heads slant every line, so there only sizes are compared.
    const free = Object.entries(PAINT).filter(([key]) => goal.jaw || SIZES.includes(key));
    const place = { u: 0, v: 0 };
    const error = async (values: Record<string, number>) => {
      const { u, v, ...face } = values;
      put(face);
      await wait();
      mirror.renders++;
      mirror.near = mirror.stage.look(mirror.stage.face);
      const drift = Object.keys(PAINT).reduce((s, k) => s + Math.abs(values[k]!), 0);
      // The two detected frames differ a little. That offset is no property of the face.
      const at = fromHead(frame, u!, v!);
      return drawnDifference(goal.drawn!, readDrawn(mirror.near.pixels, { ...frame, ...at }, colors)) + 0.002 * drift + 0.3 * Math.hypot(u!, v!);
    };
    // The bend of the mouth was measured on its line. Overlap alone trades a shifted mouth for a bent one.
    const anchor = (key: string) => (typeof measured[key] === 'number' ? measured[key] : start[key]!), bend = anchor('mouthCurve'), held = (key: string, by: number) => ({ min: Math.max(-1, anchor(key) - by), max: Math.min(1, anchor(key) + by) }), reach = (key: string) => (goal.held[key] ? held(key, goal.held[key]!) : key === 'mouthCurve' ? { min: Math.max(-1, bend - 0.3), max: Math.min(1, bend + 0.3) } : key === 'eyeSpacing' || key === 'eyeTilt' || key === 'mouthWidth' ? near(key) : { min: -1, max: 1 });
    const steps = [...free.map(([key, step]) => ({ key, ...reach(key), step, finest: 0.05 })), { key: 'u', min: -0.04, max: 0.04, step: 0.015, finest: 0.004 }, { key: 'v', min: -0.05, max: 0.05, step: 0.02, finest: 0.004 }];
    const starts: { values: Record<string, number>; low: number }[] = [];
    for (const eyes of EYES) {
      const values = { ...start, ...Object.fromEntries(Object.entries(eyes).filter(([key]) => !goal.held[key] && free.some(([k]) => k === key))), ...place };
      starts.push({ values, low: await error(values) });
    }
    const first = starts[0]!.low, found = await descend(starts.sort((a, b) => a.low - b.low)[0]!.values, steps, error, { stop: until(0.28) }, 5e-4);
    check();
    report.drawnFace = [two(first), two(found.after)];
    design = { ...design, ...Object.fromEntries(Object.keys(PAINT).map((k) => [k, two(found.values[k]!)])) };
    // The mouth is one thin line that hardly counts in the overlap, so its width and bend are measured.
    const line = goal.jaw && mouthLine(goal.drawn);
    if (line) {
      const at = fromHead(frame, found.values.u!, found.values.v!);
      const see = async (values: Record<string, number>) => {
        put({ ...design, ...values } as Record<string, number>);
        await wait();
        mirror.renders++;
        mirror.near = mirror.stage.look(mirror.stage.face);
        return mouthLine(readDrawn(mirror.near.pixels, { ...frame, ...at }, colors));
      };
      const own = await see({}), late = until(0.06);
      // One after the other: a mouth that cannot get wide enough would otherwise bend to look wider.
      const wide = await descend({ mouthWidth: design.mouthWidth as number }, [{ key: 'mouthWidth', ...near('mouthWidth'), step: 0.4, finest: 0.05 }], async (v) => Math.abs(((await see({ ...v, mouthCurve: 0 }))?.width ?? 1) - line.width), { stop: late }, 5e-4);
      const bent = await descend({ mouthCurve: 0 }, [{ key: 'mouthCurve', min: -0.6, max: 0.6, step: 0.3, finest: 0.05 }], async (v) => Math.abs(((await see({ ...wide.values, ...v }))?.bend ?? 1) - line.bend) + 0.002 * Math.abs(v.mouthCurve!), { stop: late }, 2e-4);
      check();
      const now = await see({ ...wide.values, ...bent.values });
      if (now) design = { ...design, mouthWidth: two(wide.values.mouthWidth!), mouthCurve: two(bent.values.mouthCurve!) };
      const width = (m: typeof now) => (m ? two(m.width) : 0);
      report.mouth = { wanted: two(line.width), width: [width(own), width(now)] };
    }
  }
  patch.faceDesign = design;
  if (fit) report.face = [two(fit.before), two(fit.after)];
  assembler.setFaceDesign(design);
  assembler.refitHair();
}

async function matchColors({ goal, assembler, mirror, patch, report, until, check, progress }: Session): Promise<void> {
  progress?.('Matching colors');
  const late = until(0.06);
  for (const part of ['hair', 'skin'] as const) {
    if (part === 'hair' && !goal.hasHair) continue;
    const put = (hex: string) => part === 'hair' ? assembler.setHairDesign({ ...patch.hairDesign, baseColor: hex }) : assembler.setSkinTone(hex);
    const read = () => {
      const seen = mirror.look();
      if (!seen) return null;
      return part === 'skin' ? seen.skin : measureHairColors(seen.lab, seen.mask, SIZE, SIZE, seen.frame, measureHair(seen.mask, SIZE, SIZE, seen.frame, seen.lab))?.base ?? null;
    };
    let hex = part === 'hair' ? patch.hairDesign.baseColor : patch.skinTone;
    // New hair is lit right from the next frame on.
    await pause();
    let seen = read(), rate = 0.8;
    if (!seen) continue;
    let low = distance(seen, goal[part]);
    const before = low;
    while (rate > 0.15 && low > 1.5 && !late()) {
      const next = labToHex(hexToLab(hex).map((c, k) => c + rate * (goal[part][k]! - seen![k]!)) as unknown as Lab);
      put(next);
      await pause();
      const after = read();
      if (after && distance(after, goal[part]) < low - 0.2) [hex, seen, low] = [next, after, distance(after, goal[part])];
      else rate /= 2;
      await pause();
    }
    check();
    put(hex);
    if (part === 'hair') patch.hairDesign.baseColor = hex;
    else patch.skinTone = hex;
    report[part === 'hair' ? 'hairColor' : 'skinColor'] = [two(before), two(low)];
  }
  // The finished character is judged over whole areas, with strands and shadows in them, so the last step compares those.
  const view = goal.scores.find((s) => s.view === 'face');
  const judge = () => {
    const got = view && mirror.board(view, report.view, [], null);
    return got ? colorScores(view.board, got.board, view.cells) : {};
  };
  await pause();
  let seen = judge();
  for (let step = 0; step < 2; step++) {
    const old = { hair: patch.hairDesign.baseColor, skin: patch.skinTone }, next = { ...old };
    for (const part of ['hair', 'skin'] as const) {
      const s = seen[part];
      if (s && s.difference > 2.5 && s.difference < 25 && (part === 'skin' || goal.hasHair)) next[part] = labToHex(hexToLab(old[part]).map((c, k) => c + 0.8 * (s.picture[k]! - s.render[k]!)) as unknown as Lab);
    }
    if (next.hair === old.hair && next.skin === old.skin) break;
    const put = ({ hair, skin }: typeof old) => {
      if (hair !== patch.hairDesign.baseColor) assembler.setHairDesign((patch.hairDesign = { ...patch.hairDesign, baseColor: hair }));
      if (skin !== patch.skinTone) assembler.setSkinTone((patch.skinTone = skin));
    };
    put(next);
    await pause();
    const now = judge(), worse = (part: 'hair' | 'skin') => (now[part]?.difference ?? 99) >= (seen[part]?.difference ?? 0);
    put({ hair: worse('hair') ? old.hair : next.hair, skin: worse('skin') ? old.skin : next.skin });
    if (worse('hair') && worse('skin')) break;
    seen = { hair: worse('hair') ? seen.hair : now.hair, skin: worse('skin') ? seen.skin : now.skin };
    await pause();
    check();
  }
}

/** Dark cloth never renders as dark as it is painted. Chasing that would end in pure black without any folds. */
export function clothColor(own: Lab, { picture, render }: { picture: Lab; render: Lab }): Lab {
  const [L, a, b] = own.map((c, k) => c + 0.8 * (picture[k]! - render[k]!)) as unknown as Lab;
  return [Math.max(L, own[0] - 6, Math.min(own[0], 6)), a, b];
}

/** Light and shading change cloth colors, so they are corrected by what the render shows. */
async function matchClothes({ goal, assembler, mirror, patch, config, report, check }: Session, poses: Pose[]): Promise<void> {
  const worn = (config.appearance as { outfitDesign?: OutfitDesign }).outfitDesign, view = goal.scores.find((s) => s.view === 'body');
  if (!worn || !assembler.setOutfitDesign || !view) return;
  type Colors = Partial<Record<'jacket' | 'collar' | 'trousers' | 'boots', string>>;
  const { top, bottom, shoes } = patch.outfitDesign;
  const dress = isDress(patch.outfitDesign);
  let colors: Colors = { jacket: top?.color, collar: top?.collarColor, trousers: dress ? bottom?.sockColor : bottom?.color, boots: shoes?.color };
  const dressed = (c: Colors) => {
    const next = structuredClone(patch.outfitDesign);
    if (next.top && c.jacket) next.top.color = c.jacket;
    if (next.top && c.collar) next.top.collarColor = c.collar;
    if (next.bottom && dress && c.jacket) next.bottom.color = c.jacket;
    if (next.bottom && c.trousers) next.bottom[dress ? 'sockColor' : 'color'] = c.trousers;
    if (next.shoes && c.boots) next.shoes.color = c.boots;
    return next;
  };
  // How much lower the hem of the top hangs than in the picture, as a part of the way from chin to soles.
  let low: number | null = null, lowLegs: number | null = null;
  const read = () => {
    const got = mirror.board(view, report.view, poses, null), colors = got ? colorScores(view.board, got.board, view.cells, view.sole) : {}, { jacket, trousers, boots } = colors;
    const wanted = jacket && trousers ? hemHeight(view.board, jacket.picture, trousers.picture) : null, own = got && jacket && trousers ? hemHeight(got.board, jacket.render, trousers.render) : null;
    low = wanted !== null && own !== null ? (wanted - own) / (1 - view.head) : null;
    const shoe = got && trousers && boots && hexToLab(patch.outfitDesign.shoes!.color), ankle = shoe ? [hemHeight(view.board, trousers.picture, boots.picture, true), hemHeight(got.board, trousers.render, shoe, true)] : [];
    lowLegs = ankle[0] != null && ankle[1] != null ? (ankle[0] - ankle[1]) / (1 - view.head) : null;
    return colors;
  };
  const seen = read(), parts = Object.keys(colors) as (keyof Colors)[], next = { ...colors };
  for (const part of parts) {
    const s = seen[part], hex = colors[part];
    // Two colors this far apart belong to two different things, such as cloth and the skin below its hem.
    if (s && hex && s.difference > 2.5 && s.difference < 25) next[part] = labToHex(clothColor(hexToLab(hex), s));
  }
  const off = low as number | null, offLegs = lowLegs as number | null, first = patch.outfitDesign;
  const clear = (by: number | null) => by !== null && Math.abs(by) > 0.01 && Math.abs(by) < 0.12, moved = (length: number, by: number) => two(Math.min(1, Math.max(0, length - by)));
  const newTop = !dress && first.top && first.top.kind !== 'coat' && clear(off) ? { ...first.top, length: moved(first.top.length, off! / hemStep) } : first.top;
  const newLegs = first.bottom?.kind === 'trousers' && clear(offLegs) ? { ...first.bottom, length: moved(first.bottom.length, offLegs! / legStep) } : first.bottom;
  const shorter = newTop !== first.top || newLegs !== first.bottom ? { ...first, top: newTop, bottom: newLegs } : null;
  // Tailoring takes a while, so there is one correction, and a second cut only to take something back.
  if (shorter || parts.some((part) => next[part] !== colors[part])) {
    if (shorter) patch.outfitDesign = shorter;
    assembler.setOutfitDesign(dressed(next));
    await pause();
    const now = read(), kept = { ...next };
    for (const part of parts) if ((now[part]?.difference ?? 99) >= (seen[part]?.difference ?? 0)) kept[part] = colors[part];
    const worseTop = newTop !== first.top && Math.abs((low as number | null) ?? 1) >= Math.abs(off!), worseLegs = newLegs !== first.bottom && Math.abs((lowLegs as number | null) ?? 1) >= Math.abs(offLegs!), worse = worseTop || worseLegs;
    if (worse) patch.outfitDesign = { ...first, top: worseTop ? first.top : newTop, bottom: worseLegs ? first.bottom : newLegs };
    if (worse || parts.some((part) => kept[part] !== next[part])) assembler.setOutfitDesign(dressed(kept));
    colors = kept;
  }
  check();
  patch.outfitDesign = dressed(colors);
}

/** Compare the mounted buffers even when offline landmark models cannot start
 * Mirror. Projection uses the same fixed occluder for all candidates. */
export function compareMountedHair(assembler:CharacterAssembler,design:UniversalHairDesign){
  const instance=assembler.getInstance();
  const mesh=instance?.object3D.getObjectByName('UniversalHair');
  const evidence=design.construction?.observations.filter(o=>o.mask);
  if(!instance||!(mesh instanceof THREE.Mesh)||!evidence?.length)return design;
  const frame:FaceFrame={x:48,y:40.32,unit:19.2,roll:0,turn:0,method:'skin area',eyes:[],width:34,confidence:1};
  const lab=new Float32Array(96*96*3);
  const measure=(mask:Uint8Array)=>({shape:measureHair(mask,96,96,frame,lab),grid:hairGrid(mask,96,96,frame)});
  const references=evidence.map(o=>{
    const mask=Uint8Array.from({length:9216},(_,k)=>(parseInt(o.mask![k>>2]!,16)>>(3-k%4))&1);
    return {view:o.view,mask,target:o.view==='front'?measure(mask):null};
  });
  const candidates:NonNullable<UniversalHairDesign['comparison']>['candidates']=[];
  const score=(name:string)=>{
    instance.hair.reset();
    const views:Record<string,number>={};
    let cost=0;
    for(const {view,mask,target} of references){
      const actual=projectHair(mesh.geometry,view,96,true).mask;
      const value=silhouetteOverlap(mask,actual);
      views[view]=value;
      cost+=target?hairError({...target,frontal:true},measure(actual)):1-value;
    }
    const trace=evidence.find(o=>o.view==='front')?.shape?.skinBoundary;
    const boundary=trace?hairlineDistances(projectHair(mesh.geometry,'front',96,true).mask,trace):undefined;
    const row: (typeof candidates)[number] = {name,views,error:cost/references.length,boundary};
    candidates.push(row);
    return row;
  };
  const source=evidence.find(o=>o.view==='front')?.recognized;
  const initial=score(design.comparison?.selected??'Spatial reconstruction');
  let selected=initial, winner=design;
  // A growth preset cannot preserve measured attachment paths.
  if(source && !design.bundles.length && !evidence.some(o=>o.ambiguousTie)){
    try{
      assembler.previewPhotoCut(source);
      const original=score('Original growth');
      const native=assembler.transferPhotoCut(source,design);
      assembler.setUniversalHairDesign(native);
      const converted=score('Exact transfer');
      if(Math.abs(original.error-converted.error)>1e-6)throw new Error('Transfer changed the fitted hairstyle');
      if(design.cropFit && initial.boundary){
        converted.reason='Growth transfer lacks measured crop roots';
        const refined=assembler.refineCrop?.(design);
        if(refined && refined!==design){
          assembler.setUniversalHairDesign(refined);
          const trial=score('Fitted crop');
          if(improvesHair(trial,initial) && (trial.boundary?.forehead??1)<=(initial.boundary.forehead??0)+.005){
            winner=refined;
            selected=trial;
          }
        }
      }else if(design.bundles.length&&source.style!=='ponytail'&&source.style!=='twinTails'){
        for(const row of candidates.slice(1))row.reason='Missing observed tie';
      }else if(!improvesHair(initial,converted)){
        winner=native;selected=converted;
      }
    }finally{assembler.setUniversalHairDesign(winner);}
  }
  return {...winner,comparison:{space:'mounted projection' as const,selected:selected.name,candidates}};
}

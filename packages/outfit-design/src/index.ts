import * as T from 'three';
import type { OutfitDesign, OutfitPiece, TopDesign } from '@character-studio/shared-types';
import { BodyForm, Surface } from './body.js';
import { cutBottom } from './bottom.js';
import { Garment, type Dye, type Sheet, type Skin } from './sheet.js';
import { cutArmband, cutSash } from './sash.js';
import { addSocks, bootTop, cutShoes, tone } from './shoes.js';
import { cutTop, type TopCut } from './top.js';
import { addButtons, addZip } from './trims.js';

export { BodyForm, Surface } from './body.js';

const V = T.Vector3;
const { smoothstep } = T.MathUtils;

export interface BuiltPiece {
  inner?: T.BufferGeometry;
  sash?: T.BufferGeometry;
  cloth: T.BufferGeometry;
  /** Buttons or a zip. Null when the closure has none. */
  hardware: T.BufferGeometry | null;
  /** Body triangles this piece covers completely, by face number. */
  covers: number[];
  triangles: number;
}
export interface BuiltOutfit {
  pieces: Partial<Record<OutfitPiece, BuiltPiece>>;
  /** Sole thickness in bind-pose metres. The character stands this much higher. */
  lift: number;
  /** What each piece was made from. */
  keys: Partial<Record<OutfitPiece, string>>;
}

export interface OutfitLayers {
  /** Surfaces of wardrobe pieces that stay on under the designed ones. */
  bottom?: Surface;
  shoes?: Surface;
}

const shape = (piece: object | undefined) => JSON.stringify(piece, (key, value: unknown) => (/^(color|accentColor|soleColor)$/.test(key) ? undefined : value)) ?? '';

/**
 * Tailors the design to a body. Deterministic: the same body and design give the same mesh.
 * Pieces of `last`, built for the same body and layers, are returned as they are when nothing about them changed.
 */
export function buildOutfit(design: OutfitDesign, body: BodyForm, worn: OutfitLayers = {}, last?: BuiltOutfit): BuiltOutfit {
  const pieces: BuiltOutfit['pieces'] = {};
  // Shoes shape the trousers above them, and trousers the top. Trousers share the top's highlight color.
  const keys: BuiltOutfit['keys'] = {
    shoes: JSON.stringify(design.shoes),
    bottom: design.bottom && JSON.stringify([design.bottom, shape(design.shoes), design.top?.color, design.top?.accentColor]),
    top: design.top && JSON.stringify([design.top, shape(design.bottom), shape(design.shoes)]),
  };
  const kept = (piece: OutfitPiece) => (last && keys[piece] && last.keys[piece] === keys[piece] ? last.pieces[piece] : undefined);
  let lift = 0;
  let footwear = worn.shoes, legs = worn.bottom;
  const own: Surface[] = [];
  const surface = (g: T.BufferGeometry) => {
    const made = new Surface(g.attributes.position!.array, g.index!.array);
    own.push(made);
    return made;
  };
  try {
    const [oldShoes, oldBottom, oldTop] = [kept('shoes'), kept('bottom'), kept('top')];
    if (oldShoes) {
      pieces.shoes = oldShoes;
      lift = last!.lift;
      if (design.bottom && !oldBottom) footwear = surface(oldShoes.cloth);
    } else if (design.shoes) {
      const out = new Garment(body);
      const cut = cutShoes(design.shoes, body, out);
      lift = cut.lift;
      const cloth = out.build();
      pieces.shoes = { cloth, hardware: null, covers: below(body, cut.covered), triangles: out.triangles };
      footwear = surface(cloth);
    }
    if (oldBottom) {
      pieces.bottom = oldBottom;
      if (design.top && !oldTop) legs = surface(oldBottom.cloth);
    } else if (design.bottom) {
      const cut = cutBottom(design.bottom, body, footwear ?? null, design.shoes && bootTop(design.shoes, body));
      const out = new Garment(body);
      out.shell(cut.sheet, {
        dyes: bottomDyes(design), folds: cut.folds,
        thickness: 0.0026,
        soften: cut.free ? 22 : 8,
        weigh: (_i, row, bone) => keepOffFeet(row, bone),
        finish: cut.free ? undefined : (i, row, bone) => splitLegs(cut.sheet, i, row, bone, cut.crotch),
      });
      const covers = new Set(cover(body, cut.sheet, 0.016, cut.free ? cut.crotch + 0.02 : -1));
      const socksStart = out.triangles * 3;
      if (design.bottom.sockColor) {
        const top = addSocks(design.bottom.sockColor, body, out, footwear ? design.shoes?.kind ?? 'dress' : null, design.bottom.sockHeight);
        for (const f of below(body, top)) covers.add(f);
      }
      const cloth = out.build();
      if (out.triangles * 3 > socksStart) {
        cloth.userData.itemRanges = { bottom: [0, socksStart], socks: [socksStart, out.triangles * 3 - socksStart] };
      }
      pieces.bottom = { cloth, hardware: null, triangles: out.triangles, covers: [...covers] };
      legs = surface(cloth);
    }
    if (oldTop) pieces.top = oldTop;
    else if (design.top) {
      const cut = cutTop(design.top, body, legs ?? null);
      const out = new Garment(body);
      const dyes = topDyes(design), thickness = design.top.kind === 'shirt' ? 0.002 : 0.0032, soften = 8;
      const calm = (sleeve?: TopCut['sleeve']) => (i: number, row: Float32Array, bone: Find) => {
        keepOffHands(row, bone, sleeve?.get(i)?.side);
        keepOffHead(row, bone);
      };
      const skins = out.shell(cut.sheet, { dyes, folds: cut.folds, thickness, soften, weigh: calm(cut.sleeve), finish: (i, row, bone) => standCollar(cut, i, row, bone) });
      const sheets = [cut.sheet];
      if (cut.cuffs) {
        out.shell(cut.cuffs, { dyes: [dye(new T.Color(design.top.cuffColor))], folds: [], thickness: 0.0018, soften: 3, weigh: calm() });
        sheets.push(cut.cuffs);
      }
      let inner:T.BufferGeometry|undefined;
      let innerTriangles=0;
      if ((design.top.closure === 'open' || design.top.closure === 'wrap') && design.top.underlayer !== 'none') {
        // An open front shows a plain layer underneath instead of bare skin.
        const inside = cutTop({ ...design.top, kind: 'shirt', sleeve: 0, fit: 0, collar: 'crew', collarHeight: 0.2, closure: 'hidden', cuffColor: undefined }, body, null, true);
        const plain = dye(new T.Color(design.top.innerColor??design.top.accentColor));
        const shirt=design.top.innerColor?new Garment(body):out;
        shirt.shell(inside.sheet, { dyes: [plain, plain, plain], folds: [], thickness: 0.0014, soften, weigh: calm(), finish: (i, row, bone) => standCollar(inside, i, row, bone) });
        if(shirt!==out){
          inner=shirt.build();
          innerTriangles=shirt.triangles;
          if(design.top.outerOff) sheets.length=0;
        }
        sheets.push(inside.sheet);
      }
      const sashStart = out.triangles * 3;
      let sash:T.BufferGeometry|undefined;
      if (design.top.sashColor && !(inner && design.top.outerOff)) {
        const { band, tails } = cutSash(cut, body, design.top.sashTail, design.top.bandHeight), dyes = [dye(new T.Color(design.top.sashColor))];
        const steady = (row: Float32Array, bone: Find) => { calm()(0, row, bone); for (const s of ['Left', 'Right']) { move(row, bone(s + 'UpperArm'), bone('Spine')); move(row, bone(s + 'LowerArm'), bone('Spine')); } };
        const wrap=design.top.bandHeight===undefined?out:new Garment(body);
        wrap.shell(band, { dyes, folds: [], thickness: 0.004, soften: 6, weigh: (_i, row, bone) => steady(row, bone) });
        if(wrap!==out)sash=wrap.build();
        // Tails follow the hips as one piece instead of splitting between the legs.
        if(design.top.bandHeight===undefined)out.shell(tails, { dyes, folds: [], thickness: 0.0024, soften: 6, weigh: (_i, row, bone) => { const hips = bone('Hips'); for (let b = 0; b < row.length; b++) if (b !== hips) move(row, b, hips); } });
      }
      const bandStart = out.triangles * 3;
      if (design.top.armband) {
        const { side, color } = design.top.armband;
        out.shell(cutArmband(cut, body, side), { dyes: [dye(new T.Color(color))], folds: [], thickness: 0.002, soften: 4, weigh: calm() });
      }
      const hardware = closure(design.top, body, cut, skins);
      const cloth = out.build();
      // These components share one draw call. Retain their index ranges for isolated previews.
      if (out.triangles * 3 > sashStart) {
        cloth.userData.itemRanges = {
          top: [0, sashStart],
          sash: [sashStart, bandStart - sashStart],
          armband: [bandStart, out.triangles * 3 - bandStart],
        };
      }
      const covers = new Set<number>();
      const floor = design.top.kind === 'coat' && cut.hem < cut.crotch ? cut.crotch + 0.03 : -1;
      for (const sheet of sheets) for (const f of cover(body, sheet, 0.02, floor)) covers.add(f);
      if(inner && design.top.outerOff){
        cloth.dispose();
        hardware?.dispose();
        pieces.top={cloth:inner,hardware:null,covers:[...covers],triangles:innerTriangles};
      } else pieces.top = { cloth, inner, sash, hardware, covers: [...covers], triangles: innerTriangles + (sash?.index?.count??0)/3 + out.triangles + (hardware ? hardware.index!.count / 3 : 0) };
    }
  } finally {
    for (const item of own) item.dispose();
  }
  return { pieces, lift, keys };
}

/** Lit and shaded marks for a cloth. `accent` tints the light, kept close to the cloth color. */
function dye(base: T.Color, accent = tone(base, 0.12)): Dye {
  const a = base.clone().convertLinearToSRGB(), b = accent.clone().convertLinearToSRGB();
  const distance = Math.hypot(b.r - a.r, b.g - a.g, b.b - a.b);
  const light = a.clone().lerp(b, Math.min(1, 0.36 / Math.max(distance, 1e-6))).convertSRGBToLinear();
  return { base, light, dark: base.clone().multiplyScalar(0.5) };
}

function topDyes({ top }: OutfitDesign): Dye[] {
  const base = new T.Color(top!.color), accent = new T.Color(top!.accentColor);
  const cloth = dye(base, accent);
  const line = { ...cloth, base: top!.kind === 'shirt' ? base.clone().lerp(cloth.light, 0.45) : cloth.light };
  return [cloth, line, top!.collarColor ? dye(new T.Color(top!.collarColor)) : cloth];
}

function bottomDyes(design: OutfitDesign): Dye[] {
  const base = new T.Color(design.bottom!.color);
  let cloth = dye(base);
  if (design.top) {
    // A matching suit shares its highlight color.
    const a = new T.Color(design.top.color).convertLinearToSRGB(), b = base.clone().convertLinearToSRGB();
    if (Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) < 0.09) cloth = dye(base, new T.Color(design.top.accentColor));
  }
  const { hemColor } = design.bottom!;
  return [cloth, { ...cloth, base: cloth.light }, ...(hemColor ? [dye(new T.Color(hemColor))] : [])];
}

type Find = (name: string) => number;
function move(row: Float32Array, from: number, to: number, share = 1) {
  if (from < 0 || to < 0) return;
  row[to]! += row[from]! * share;
  row[from]! *= 1 - share;
}
function keepOffHands(row: Float32Array, bone: Find, side: 'Left' | 'Right' | undefined) {
  for (const s of ['Left', 'Right'] as const) {
    const arm = bone(s + 'LowerArm');
    move(row, bone(s + 'Hand'), arm);
    for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) for (const k of [0, 1, 2]) move(row, bone(s[0] + digit + k), arm);
    // Nothing on one side ever follows the other arm.
    if (side && side !== s) { move(row, arm, bone('Chest')); move(row, bone(s + 'UpperArm'), bone('UpperChest')); }
  }
}
function keepOffHead(row: Float32Array, bone: Find) {
  for (const name of ['Head', 'Jaw', 'LeftEye', 'RightEye', 'Hair']) move(row, bone(name), bone('Neck'));
}
function keepOffFeet(row: Float32Array, bone: Find) {
  for (const s of ['Left', 'Right']) {
    move(row, bone(s + 'Toes'), bone(s + 'Foot'));
    move(row, bone(s + 'Foot'), bone(s + 'LowerLeg'), 0.9);
  }
}
/** Below the inseam a leg panel belongs to its own leg only. */
function splitLegs(sheet: Sheet, i: number, row: Float32Array, bone: Find, crotch: number) {
  const { part, t } = sheet.chart[i]!;
  if (part !== 'Left' && part !== 'Right') return;
  const other = part === 'Left' ? 'Right' : 'Left', k = smoothstep(crotch - t, 0.0, 0.06);
  for (const joint of ['UpperLeg', 'LowerLeg', 'Foot']) move(row, bone(other + joint), bone(part + joint), k);
}
/** The collar stands on the shoulders and gives a little when the head turns. */
function standCollar(cut: TopCut, i: number, row: Float32Array, bone: Find) {
  const t = cut.collar.get(i);
  const neck = bone('Neck'), chest = bone('UpperChest');
  if (neck < 0 || chest < 0) return;
  if (t === undefined) {
    move(row, neck, chest, 0.6);
    return;
  }
  const lean = 0.42 * smoothstep(t, 0.1, 1);
  move(row, neck, chest);
  for (let b = 0; b < row.length; b++) if (b !== chest) move(row, b, chest, smoothstep(t, 0, 0.6));
  move(row, chest, neck, lean);
}

function closure(top: TopDesign, body: BodyForm, cut: TopCut, skins: Skin[]) {
  if (!hasHardware(top)) return null;
  const out = new Garment(body), color = new T.Color(top.buttonColor ?? top.accentColor);
  if (top.closure === 'zip') addZip(out, cut, skins, color);
  if (cut.buttons.length) addButtons(out, cut, skins, color);
  return out.build();
}

/** Whether a top is drawn with buttons or a zip. */
export function hasHardware({ closure, collar, buttonColor }: TopDesign): boolean {
  return closure === 'buttons' || closure === 'zip' || closure === 'side' || collar === 'cowl' || ((closure === 'open' || closure === 'wrap') && !!buttonColor);
}

/** Skin that no camera can reach: under the cloth and away from every opening. */
function cover(body: BodyForm, sheet: Sheet, margin: number, floor: number): number[] {
  const shell = new Surface(sheet.position.flatMap((p) => [p.x, p.y, p.z]), sheet.triangles());
  const edges = new Map<string, { at: T.Vector3; reach: number }[]>();
  const cell = 0.06, key = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (const [a, b] of sheet.border()) for (const t of [0, 0.5]) {
    const p = sheet.position[a]!.clone().lerp(sheet.position[b]!, t), k = key(p.x, p.y, p.z);
    // An edge that stands away from the body lets a camera see further in.
    const reach = margin + 0.012 + Math.min(0.016, Math.max(0, body.skin.nearest(p).distance - 0.012));
    edges.set(k, [...(edges.get(k) ?? []), { at: p, reach }]);
  }
  const p = new V(), n = new V();
  const nearEdge = () => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++)
      for (const q of edges.get(key(p.x + x * cell, p.y + y * cell, p.z + z * cell)) ?? [])
        if (q.at.distanceTo(p) < q.reach) return true;
    return false;
  };
  const covered = new Uint8Array(body.count);
  const box = new T.Box3().setFromPoints(sheet.position);
  for (let i = 0; i < body.count; i++) {
    p.fromArray(body.position, i * 3);
    if (p.y < floor || !box.containsPoint(p)) continue;
    n.fromArray(body.normal, i * 3);
    const hit = shell.exit(p, n, 0.16);
    if (hit && hit.normal.dot(n) > 0 && !nearEdge()) covered[i] = 1;
  }
  shell.dispose();
  return faces(body, covered);
}

/** Every body face lower than a height on the leg. */
function below(body: BodyForm, height: number): number[] {
  const covered = new Uint8Array(body.count), knee = body.joint('LeftLowerLeg').y;
  for (let i = 0; i < body.count; i++) if (body.position[i * 3 + 1]! < Math.min(height, knee)) covered[i] = 1;
  return faces(body, covered);
}

function faces(body: BodyForm, covered: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < body.index.length; i += 3)
    if (covered[body.index[i]!] && covered[body.index[i + 1]!] && covered[body.index[i + 2]!]) out.push(i / 3);
  return out;
}


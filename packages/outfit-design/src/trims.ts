import * as T from 'three';
import type { Garment, Skin } from './sheet.js';
import type { TopCut } from './top.js';

const V = T.Vector3;

/** Profile of a sewn button: radius and height from the back to the center of the face. */
const PROFILE = [[0.7, 0], [1, 0.12], [1, 0.42], [0.86, 0.58], [0.72, 0.5], [0, 0.46]] as const;

function disc(out: Garment, at: T.Vector3, normal: T.Vector3, skin: Skin, color: T.Color, radius: number, depth: number, stretch = 1) {
  const up = new V(0, 1, 0).addScaledVector(normal, -normal.y).normalize(), across = new V().crossVectors(up, normal);
  const around = 14;
  const point = (r: number, h: number, a: number) => at.clone()
    .addScaledVector(across, Math.cos(a) * r * radius).addScaledVector(up, Math.sin(a) * r * radius * stretch).addScaledVector(normal, h * depth);
  const rows = PROFILE.slice(0, -1).map(([r, h], i) => Array.from({ length: around }, (_, k) => {
    const a = (k / around) * 2 * Math.PI;
    const side = i < 1 ? -0.6 : i < 3 ? 0.3 : 1.2;
    const n = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).addScaledVector(normal, side).normalize();
    return out.vertex(point(r, h, a), n, color, [k / around, i / 5], skin);
  }));
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < around; k++) {
    const d = (k + 1) % around, a = rows[i]!, b = rows[i + 1]!;
    out.face(a[k]!, a[d]!, b[d]!);
    out.face(a[k]!, b[d]!, b[k]!);
  }
  const cap = (ring: number[], h: number, n: T.Vector3, front: boolean) => {
    const c = out.vertex(at.clone().addScaledVector(normal, h * depth), n, color, [0.5, 0.5], skin);
    ring.forEach((a, k) => (front ? out.face(c, a, ring[(k + 1) % around]!) : out.face(c, ring[(k + 1) % around]!, a)));
  };
  cap(rows.at(-1)!, 0.46, normal, true);
  cap(rows[0]!, 0, normal.clone().negate(), false);
}

export function addButtons(out: Garment, cut: TopCut, skins: readonly Skin[], color: T.Color) {
  const normals = cut.sheet.normals();
  for (const i of cut.buttons) disc(out, cut.sheet.position[i]!.clone().addScaledVector(normals[i]!, 0.0004), normals[i]!, skins[i]!, color, cut.toggles ? 0.0165 : 0.0084, cut.toggles ? 0.0085 : 0.0062, cut.toggles ? 0.42 : 1);
}

export function addZip(out: Garment, cut: TopCut, skins: readonly Skin[], color: T.Color) {
  const { sheet, front } = cut, normals = sheet.normals();
  const chain = front.filter((i, k) => k === 0 || sheet.position[i]!.distanceTo(sheet.position[front[k - 1]!]!) > 1e-4);
  // A flat closed ribbon with a raised spine, riding just above the cloth.
  const section = [[-0.0036, 0.0004], [-0.0024, 0.0021], [0, 0.003], [0.0024, 0.0021], [0.0036, 0.0004], [0, -0.0006]] as const;
  const teeth = color.clone().multiplyScalar(0.72);
  const rows = chain.map((i, r) => section.map(([x, h]) => {
    const n = normals[i]!, p = sheet.position[i]!.clone().addScaledVector(n, h);
    p.x += x;
    return out.vertex(p, n.clone().multiplyScalar(h < 0 ? -1 : Math.abs(x) > 0.003 ? 0.2 : 1).add(new V(x * 160, 0, 0)).normalize(), r % 2 ? color : teeth, [x * 100 + 0.5, r / chain.length], skins[i]!);
  }));
  const k = section.length;
  for (let r = 0; r + 1 < rows.length; r++) for (let s = 0; s < k; s++) {
    const a = rows[r]!, b = rows[r + 1]!, d = (s + 1) % k;
    out.face(a[s]!, a[d]!, b[d]!);
    out.face(a[s]!, b[d]!, b[s]!);
  }
  for (let s = 1; s + 1 < k; s++) {
    out.face(rows[0]![0]!, rows[0]![s + 1]!, rows[0]![s]!);
    out.face(rows.at(-1)![0]!, rows.at(-1)![s]!, rows.at(-1)![s + 1]!);
  }
  const top = chain[Math.max(0, chain.length - 4)]!;
  const n = normals[top]!;
  disc(out, sheet.position[top]!.clone().addScaledVector(n, 0.002).add(new V(0, -0.012, 0)), n, skins[top]!, color, 0.0042, 0.004, 2.6);
}

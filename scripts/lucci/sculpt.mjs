// Local deltas in cm, applied before the existing Beast morphs and garment fit.
import { readFileSync } from 'node:fs'
export function sculpt([x, y, z]) {
  const a = Math.abs(x),
    s = Math.sign(x)
  const bell = (t, w) => Math.exp(-((t / w) ** 2))
  const front = Math.max(0, Math.min(1, z / 12))
  if (y > 132 && y < 204 && a < 54) {
    const pec = bell(a - 17, 14) * bell(y - 169, 14)
    const cage = bell(a, 35) * bell(y - 164, 21)
    const trap = bell(a - 21, 13) * bell(y - 187, 10)
    const fade = Math.min(1, (y - 132) / 10, (204 - y) / 8, (54 - a) / 10)
    return [
      x + Math.tanh(x / 9) * fade * (1.6 * cage + trap),
      y + fade * (3.6 * trap + 1.4 * pec),
      z +
        fade *
          (front * (5 * pec + 4 * cage) -
            Math.min(1, Math.max(0, -z / 15)) * 2 * cage),
    ]
  }
  if (y < 84 && y > 9 && a > 15 && a < 54) {
    const hock = bell(y - 32, 10) * bell(z + 10, 18)
    const k = bell(y - 68, 9)
    return [x, y + 3 * hock, z - 4 * hock + 3 * k]
  }
  if (a > 52 && y > 84 && y < 116) {
    const palm = bell(y - 106, 5) * bell(a - 68, 6)
    const split = bell(y - 95, 6) * bell(a - 67, 6)
    const ridge = Math.cos(((y - 96) * Math.PI) / 2.65)
    return [
      x + (a - 68) * 0.28 * palm + s * 0.32 * split * ridge,
      y,
      z +
        (z - 7) * 0.075 * palm +
        0.43 * split * Math.sin(((z - 6.95) * 2 * Math.PI) / 4.7),
    ]
  }
  return [x, y, z]
}
export function applySculpt(body) {
  const p = body.geometry.attributes.position
  for (let i = 0; i < p.count; i++)
    p.setXYZ(
      i,
      ...sculpt([p.getX(i) * 100, p.getY(i) * 100, p.getZ(i) * 100]).map(
        (v) => v / 100,
      ),
    )
  body.geometry.computeVertexNormals()
}
if (process.argv.includes('--points'))
  process.stdout.write(JSON.stringify(JSON.parse(readFileSync(0)).map(sculpt)))

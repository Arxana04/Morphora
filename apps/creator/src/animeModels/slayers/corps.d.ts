import type { Group } from 'three'
import type { exercise } from './alex-rig.js'
export const corps: Record<string, [string, number, ...number[]]>
export function makeCorps(root: Group, id: string): (
  time: number, distance?: number, angle?: number, speech?: number,
  clock?: number, storm?: number, action?: ReturnType<typeof exercise>
) => void

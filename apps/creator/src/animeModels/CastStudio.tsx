import { createContext, useLayoutEffect } from 'react'
import { useThree } from '@react-three/fiber'
import type { Group } from 'three'

export const InCastStudio = createContext(false)

// Camera movement cannot change a directional shadow on a stationary actor.
// The light and edit state can, so invalidate once when either changes.
export function RestShadows({
  actor,
  playing,
  lighting,
}: {
  actor: Group
  playing: boolean
  lighting: string
}) {
  const gl = useThree((s) => s.gl)
  useLayoutEffect(() => {
    const map = gl.shadowMap
    const previous = map.autoUpdate
    if (!playing) map.autoUpdate = false
    map.needsUpdate = true
    return () => {
      map.autoUpdate = previous
      map.needsUpdate = true
    }
  }, [actor, playing, lighting, gl])
  return null
}

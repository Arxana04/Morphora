import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Box3, Group, Mesh } from 'three'
import { StudioLights } from '../components/StudioLights'
import { StudioGround } from '../components/StudioGround'
import { StudioEffects } from '../components/StudioEffects'
import { makeCorps, corps } from './slayers/corps.js'
import { exercise } from './slayers/alex-rig.js'

function build(name: string) {
  const id = Object.keys(corps).find(key => corps[key]![0] === name)
  if (!id) throw Error('Unknown Swordsmith Village character')
  const root = new Group()
  const pose = makeCorps(root, id)
  const bounds = new Box3().setFromObject(root)
  return { root, pose, height: bounds.max.y - bounds.min.y }
}

function Actor({ actor, motion, speed }: {
  actor: ReturnType<typeof build>
  motion: string
  speed: number
}) {
  const clock = useRef(0)
  useFrame((_, delta) => {
    const t = clock.current += Math.min(delta, 0.1) * speed
    actor.pose(t, 0, 0, motion === 'Talk' ? 1 : 0, t, 0,
      motion === 'Sword drill' ? exercise(t % 3) : undefined)
  })
  return <><primitive object={actor.root} /><StudioEffects root={actor.root} /></>
}

export default function SlayerPreview({ name }: { name: string }) {
  const actor = useMemo(() => build(name), [name])
  const [motion, select] = useState('Idle')
  const [paused, pause] = useState(false)
  useEffect(() => () => {
    // The vertex-color material belongs to the whole collection.
    actor.root.traverse(part => { if (part instanceof Mesh) part.geometry.dispose() })
  }, [actor])
  const y = actor.height / 2
  return (
    <section>
      <div className="cast-stage">
        <Canvas shadows camera={{ position: [0, y, actor.height * 2.15], fov: 34 }} dpr={[1, 1.6]}>
          <StudioLights />
          <StudioGround />
          <Actor actor={actor} motion={motion} speed={paused ? 0 : 1} />
          <OrbitControls makeDefault target={[0, y, 0]} enableDamping />
        </Canvas>
      </div>
      <aside>
        <h2>{name}</h2>
        <p>Demon Slayer V1 · Swordsmith Village</p>
        <h3>Animation</h3>
        <div className="cast-playback">
          {['Idle', 'Talk', 'Sword drill'].map(label => (
            <button key={label} aria-pressed={motion === label}
              onClick={() => { select(label); pause(false) }}>{label}</button>
          ))}
          <button onClick={() => pause(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
        </div>
        <p>Drag to rotate · Scroll or pinch to zoom</p>
      </aside>
    </section>
  )
}

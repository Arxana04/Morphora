import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { AnimationMixer, Mesh, type AnimationClip } from 'three'
import type { SpawnedCharacter } from '@character-studio/character-runtime'
import { StudioLights } from '../components/StudioLights'
import { StudioGround } from '../components/StudioGround'
import { StudioEffects } from '../components/StudioEffects'
import { anyaPreviewClips, clonePreviewClips } from '../runtime/alexMotion'
import { tintHairInk } from '../runtime/hairInk'
import { getCreatorRuntime } from '../runtime/runtimeBridge'
import { customModel } from './customModels'

function Actor({ actor, clips, motion }: { actor: SpawnedCharacter; clips: AnimationClip[]; motion: string }) {
  const { object3D: root, hair, face, config } = actor
  const mixer = useRef<AnimationMixer>(undefined)
  useEffect(() => {
    // A clip starts from the resting skeleton. The held pose returns after it.
    actor.pose(undefined)
    const clip = clips.find(c => c.name === motion)
    if (!clip) return actor.pose(config.pose)
    const player = new AnimationMixer(root)
    player.clipAction(clip).play()
    mixer.current = player
    return () => {
      mixer.current = undefined
      player.stopAllAction()
      player.uncacheRoot(root)
    }
  }, [actor, clips, motion, root, config.pose])
  useEffect(() => {
    if (root.parent) tintHairInk(root.parent, config.appearance.hairDesign)
  }, [root, config])
  useFrame(({ camera }, delta) => {
    const step = Math.min(0.1, delta)
    mixer.current?.update(step)
    face.update(step)
    hair.update(step, camera.position.length())
  })
  return <><primitive object={root} /><StudioEffects root={root} /></>
}

/** Characters made in Morphora. They load as editable characters, not as fixed files. */
export default function CustomPreview({ name, open }: { name: string; open: () => void }) {
  const model = customModel(name)
  const [actor, setActor] = useState<SpawnedCharacter>()
  const [clips, setClips] = useState<AnimationClip[]>([])
  const [motion, setMotion] = useState('')
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let gone = false, made: SpawnedCharacter | undefined
    fail(false)
    void (async () => {
      const runtime = await getCreatorRuntime()
      const spawned = await runtime.spawn({ config: structuredClone(model.config) })
      if (gone) return spawned.assembler.dispose()
      made = spawned
      spawned.object3D.traverse(part => { if (part instanceof Mesh) part.castShadow = true })
      setActor(spawned)
      const source = await clonePreviewClips()
      if (!gone) setClips(model.config.gender === 'female' ? anyaPreviewClips(source) : source)
    })().catch(error => {
      console.error(error)
      if (!gone) fail(true)
    })
    return () => {
      gone = true
      setActor(undefined)
      made?.assembler.dispose()
    }
  }, [model, attempt])
  const y = useMemo(() => model.config.body.height / 2 + 0.05, [model])
  return (
    <section>
      <div className="cast-stage" data-testid="custom-model" data-ready={!!actor}>
        {failed ? (
          <div className="cast-loading" role="status">
            <button onClick={() => retry(attempt + 1)}>Couldn’t load {name}. Retry</button>
          </div>
        ) : !actor ? (
          <div className="cast-loading" role="status">Loading {name}…</div>
        ) : (
          <Canvas shadows camera={{ position: [0.5, y + 0.25, y * 4], fov: 34, near: 0.01 }} dpr={[1, 1.6]}>
            <StudioLights />
            <StudioGround />
            <Actor actor={actor} clips={clips} motion={motion} />
            <OrbitControls makeDefault target={[0, y, 0]} minDistance={0.3} maxDistance={7} enableDamping />
          </Canvas>
        )}
      </div>
      <aside>
        <h2>{model.config.name}</h2>
        <small>{model.note}</small>
        <h3>Animation</h3>
        <div>
          {['', ...clips.map(c => c.name)].map(value => (
            <button key={value} aria-pressed={motion === value} onClick={() => setMotion(value)}>
              {value.replace('_Forward', '') || 'Pose'}
            </button>
          ))}
        </div>
        <button className="cast-export" data-testid="custom-open" onClick={open}>Edit in the studio</button>
        <small>Opens your own copy. Change anything, pose it and export a GLB.</small>
      </aside>
    </section>
  )
}

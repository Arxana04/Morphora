import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { AnimationMixer, Mesh, type AnimationClip, type Group, type Quaternion } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { SpawnedCharacter } from '@character-studio/character-runtime'
import { StudioLights } from '../components/StudioLights'
import { StudioGround } from '../components/StudioGround'
import { StudioEffects } from '../components/StudioEffects'
import { anyaPreviewClips, clonePreviewClips } from '../runtime/alexMotion'
import { tintHairInk } from '../runtime/hairInk'
import { getCreatorRuntime } from '../runtime/runtimeBridge'
import { customModel } from './customModels'

function GlbActor({ root, clips, motion }: { root: Group; clips: AnimationClip[]; motion: string }) {
  const mixer = useRef<AnimationMixer>(undefined)
  const restQuats = useMemo(() => {
    const map = new Map<string, Quaternion>()
    root.traverse(obj => { if (obj.type === 'Bone') map.set(obj.uuid, obj.quaternion.clone()) })
    return map
  }, [root])
  useEffect(() => {
    const clip = clips.find(c => c.name === motion)
    if (!clip) {
      root.traverse(obj => {
        const q = restQuats.get(obj.uuid)
        if (q) obj.quaternion.copy(q)
      })
      return
    }
    const player = new AnimationMixer(root)
    player.clipAction(clip).play()
    mixer.current = player
    return () => {
      mixer.current = undefined
      player.stopAllAction()
      player.uncacheRoot(root)
    }
  }, [root, clips, motion, restQuats])
  useFrame((_s, delta) => { mixer.current?.update(Math.min(0.1, delta)) })
  return <><primitive object={root} /><StudioEffects root={root} /></>
}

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

/** Characters made in Morphora. Editable configs load via runtime; showcase GLBs load directly. */
export default function CustomPreview({ name, open }: { name: string; open: () => void }) {
  const model = customModel(name)
  const [actor, setActor] = useState<SpawnedCharacter>()
  const [glbRoot, setGlbRoot] = useState<Group>()
  const [clips, setClips] = useState<AnimationClip[]>([])
  const [motion, setMotion] = useState('')
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let gone = false, made: SpawnedCharacter | undefined
    fail(false)
    setActor(undefined)
    setGlbRoot(undefined)
    setMotion('')
    void (async () => {
      if (model.glbUrl) {
        const loader = new GLTFLoader()
        const gltf = await loader.loadAsync(model.glbUrl)
        if (gone) return
        gltf.scene.traverse(part => { if (part instanceof Mesh) part.castShadow = true })
        setGlbRoot(gltf.scene)
        const source = await clonePreviewClips()
        if (!gone) setClips(anyaPreviewClips(source))
        return
      }
      const config = model.config!
      const runtime = await getCreatorRuntime()
      const spawned = await runtime.spawn({ config: structuredClone(config) })
      if (gone) return spawned.assembler.dispose()
      made = spawned
      spawned.object3D.traverse(part => { if (part instanceof Mesh) part.castShadow = true })
      setActor(spawned)
      const source = await clonePreviewClips()
      if (!gone) setClips(config.gender === 'female' ? anyaPreviewClips(source) : source)
    })().catch(error => {
      console.error(error)
      if (!gone) fail(true)
    })
    return () => {
      gone = true
      setActor(undefined)
      setGlbRoot(undefined)
      made?.assembler.dispose()
    }
  }, [model, attempt])
  const y = useMemo(() => (model.config ? model.config.body.height / 2 + 0.05 : 0.8), [model])
  const ready = !!(actor || glbRoot)
  const title = model.config?.name ?? name
  return (
    <section>
      <div className="cast-stage" data-testid="custom-model" data-ready={ready}>
        {failed ? (
          <div className="cast-loading" role="status">
            <button onClick={() => retry(attempt + 1)}>Couldn’t load {name}. Retry</button>
          </div>
        ) : !ready ? (
          <div className="cast-loading" role="status">Loading {name}…</div>
        ) : (
          <Canvas shadows camera={{ position: [0.5, y + 0.25, y * 4], fov: 34, near: 0.01 }} dpr={[1, 1.6]}>
            <StudioLights />
            <StudioGround />
            {glbRoot ? <GlbActor root={glbRoot} clips={clips} motion={motion} /> : actor ? <Actor actor={actor} clips={clips} motion={motion} /> : null}
            <OrbitControls makeDefault target={[0, y, 0]} minDistance={0.3} maxDistance={7} enableDamping />
          </Canvas>
        )}
      </div>
      <aside>
        <h2>{title}</h2>
        <small>{model.note}</small>
        <h3>Animation</h3>
        <div>
          {['', ...clips.map(c => c.name)].map(value => (
            <button key={value} aria-pressed={motion === value} onClick={() => setMotion(value)}>
              {value.replace('_Forward', '') || 'Pose'}
            </button>
          ))}
        </div>
        {model.config ? (
          <>
            <button className="cast-export" data-testid="custom-open" onClick={open}>Edit in the studio</button>
            <small>Opens your own copy. Change anything, pose it and export a GLB.</small>
          </>
        ) : (
          <>
            <a className="cast-export" href={model.glbUrl} download={`${name.toLowerCase().replace(/\s+/g, '_')}.glb`}>Download GLB</a>
            <small>Direct GLB showcase of all sculpted modular assets and rig.</small>
          </>
        )}
      </aside>
    </section>
  )
}

import { NINJA_SPRINT } from '../aniguard/ninja'
import { useStudioWheel } from '../components/useStudioWheel'
import { StudioLights } from '../components/StudioLights'
import { StudioEffects } from '../components/StudioEffects'
import { ThemeToggle } from '../components/StudioTheme'
import React, { useEffect, useMemo, useState } from 'react'
import { StudioGround } from '../components/StudioGround'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as T from 'three'
import { collections, collectionIds, type Collection } from './collections'
import { editedModel, meshes, type Edit } from './edits'
import { downloadModel } from './rig'
import './editor.css'
import { forms, residents, copyActor, releaseActor, loadOnePiece, modelRecord } from './onePiece'

import { CastPreview, characterLabel } from './CastPreview'
import { MorphoraWordmark } from '../brand/MorphoraLogo'
import { getCreatorRuntime } from '../runtime/runtimeBridge'
import { useMotion } from '../runtime/alexMotion'
import { useCreatorStore } from '../store/useCreatorStore'

const SlayerPreview = React.lazy(() => import('./SlayerPreview'))

const joints = [
  'hand-l',
  'hand-r',
  'toes-l',
  'toes-r',
  'head',
  'body',
  'hip',
  'arm-l',
  'elbow-l',
  'arm-r',
  'elbow-r',
  'thigh-l',
  'shin-l',
  'foot-l',
  'thigh-r',
  'shin-r',
  'foot-r',
]

export default function AnimeModels({ close, motion }: { close: () => void; motion?: boolean }) {
  const [collection, setCollection] = useState<Collection>('naruto/v2')
  const { roster, editor } = collections[collection]
  const classic = editor === 'builder'
  const sea = editor === 'crew'
  const [form, setForm] = useState(0)
  const [npc, setNpc] = useState(false)
  const [motionName, play] = useState(motion ? 'Walk_Forward' : '')
  function choose(value: string) {
    select(value)
    setForm(0)
    if (!residents[value] && ['Talk', 'Work'].includes(motionName)) play('')
  }
  const [name, select] = useState<string>(roster[0]!)
  const [clip, setClip] = useState(motion ? 'Walk_Forward' : '')
  const enterStudioWithGender = useCreatorStore((s) => s.enterStudioWithGender)
  const setSelectedCategory = useCreatorStore((s) => s.setSelectedCategory)

  const openAnimations = async (clip: string) => {
    try {
      const runtime = await getCreatorRuntime()
      const bodies = runtime.registry.listAvailableByCategory('body', 'male')
      const preferred = bodies.find((b) => b.id === 'body_male_alex_v2') ?? bodies[0]
      enterStudioWithGender('male', preferred?.id, preferred?.version)
    } catch {
      enterStudioWithGender('male')
    }
    setSelectedCategory('animations')
    if (clip === NINJA_SPRINT) useCreatorStore.getState().triggerCameraPreset('threeQuarterLeft')
    useMotion.setState({ clip, playing: true, fraction: 0, seek: 0 })
  }

  return (
    <main className="cast-editor">
      <header>
        <button onClick={close}>← Back</button>
        <MorphoraWordmark />
        <strong>Anime models</strong>
        <ThemeToggle />
      </header>
      <nav aria-label="Characters">
        <select
          aria-label="Collection"
          value={collection}
          onChange={(e) => {
            const next = e.target.value as Collection
            setCollection(next)
            setNpc(false)
            choose(collections[next].roster[0]!)
          }}
        >
          {collectionIds.map(id => <option key={id} value={id}>{collections[id].label}</option>)}
        </select>
        {sea && (
          <select
            aria-label="One Piece roster"
            value={npc ? 'npc' : 'cp9'}
            onChange={(e) => {
              const people = e.target.value === 'npc'
              setNpc(people)
              choose(people ? 'Shipwright' : roster[0]!)
            }}
          >
            <option value="cp9">CP9</option>
            <option value="npc">NPCs</option>
          </select>
        )}
        {sea && npc ? (
          <select aria-label="NPC" value={name} onChange={(e) => choose(e.target.value)}>
            {[false, true].map((civic) => (
              <optgroup key={String(civic)} label={civic ? 'Enies Lobby' : 'Water Seven'}>
                {Object.entries(residents)
                  .filter(([, r]) => r[2] === civic)
                  .map(([n]) => (
                    <option key={n}>{n}</option>
                  ))}
              </optgroup>
            ))}
          </select>
        ) : (
          roster.map((n) => (
            <button key={n} aria-pressed={name === n} onClick={() => choose(n)}>
              {characterLabel(n, classic)}
            </button>
          ))
        )}
        {motion && <>
          <button onClick={() => openAnimations('Idle')}>Alex editor ↗</button>
          <button onClick={() => openAnimations(NINJA_SPRINT)}>Ninja Animations · Alex ↗</button>
        </>}
      </nav>
      {editor === 'corps' ? (
        <React.Suspense fallback={<div role="status">Loading Swordsmith Village…</div>}>
          <SlayerPreview key={name} name={name} />
        </React.Suspense>
      ) : sea ? (
        <SeaEditor
          key={name + form}
          name={name}
          form={form}
          setForm={setForm}
          clip={motionName}
          play={play}
        />
      ) : classic ? (
        <Editor key={name} name={name} />
      ) : (
        <CastPreview collection={collection} key={collection + name} name={name} clip={clip} setClip={setClip} />
      )}
    </main>
  )
}

interface Selection {
  name: string
  form: number
  setForm: (index: number) => void
  clip: string
  play: (clip: string) => void
}
function SeaEditor(props: Selection) {
  const id = residents[props.name] ? props.name : forms(props.name)[props.form]![1]
  const [root, setRoot] = useState<T.Group>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let model: T.Group | undefined
    loadOnePiece(id, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return releaseActor(value)
        value.name = id
        model = value
        setRoot(value)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error(error)
          fail(true)
        }
      })
    return () => {
      controller.abort()
      if (model) releaseActor(model)
    }
  }, [id, attempt])
  if (!root)
    return (
      <div className="cast-loading" role="status">
        {failed ? (
          <button
            onClick={() => {
              fail(false)
              retry(attempt + 1)
            }}
          >
            Couldn’t load {props.name}. Retry
          </button>
        ) : (
          'Loading ' + props.name + '…'
        )}
      </div>
    )
  return <Editor name={props.name} sea={props} source={root} />
}

function Playback({ actor, clip, speed }: { actor: T.Group; clip: string; speed: number }) {
  const mixer = useMemo(() => new T.AnimationMixer(actor), [actor])
  useEffect(() => {
    const action = actor.animations.find((a) => a.name === clip)
    if (action) mixer.clipAction(action).play()
    return () => {
      mixer.stopAllAction()
      mixer.uncacheRoot(actor)
    }
  }, [actor, mixer, clip])
  useFrame((_, dt) => {
    if (clip && speed) mixer.update(Math.min(0.1, dt) * speed)
  })
  return null
}

function Editor({ name, sea, source }: { name: string; sea?: Selection; source?: T.Group }) {
  const key = source
    ? 'morphora:one-piece:v1:' + (residents[name] ? name : modelRecord(source.name).hash)
    : 'morphora:cast:v2:' + name
  const [speed, setSpeed] = useState(1)
  const [paused, pause] = useState(false)
  const controls = useMemo(() => {
    if (!source) return joints
    const list: string[] = []
    source.traverse((o) => {
      if (
        o instanceof T.Bone ||
        (residents[name] && o !== source && !(o instanceof T.Mesh) && !o.name.startsWith('Joint_'))
      )
        list.push(o.name)
    })
    return list
  }, [source, name])
  const [edits, setEdits] = useState<Edit[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || '[]')
    } catch {
      return []
    }
  })
  const [future, setFuture] = useState<Edit[]>([])
  const [tool, setTool] = useState('Orbit')
  const [joint, setJoint] = useState(
    source ? (controls.includes('Head') ? 'Head' : controls[0]!) : 'head',
  )
  const [radius, setRadius] = useState(45)
  const [strength, setStrength] = useState(4)
  const [color, setColor] = useState('#bc98ff')
  const orbit = React.useRef<React.ElementRef<typeof OrbitControls>>(null)
  const stage = React.useRef<HTMLDivElement>(null)
  useStudioWheel(stage, orbit, true)
  const [view, setView] = useState('Color')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const actor = useMemo(() => {
    const model = editedModel(name, edits, source ? copyActor(source) : undefined)
    meshes(model).forEach((mesh) => {
      mesh.castShadow = true
    })
    return model
  }, [name, edits, source])
  const parts = useMemo(() => meshes(actor), [actor])
  const pivot = actor.getObjectByName(joint)!
  const framing = useMemo(() => {
    if (!source) return { height: 1.84, offset: 0, distance: 3.6 }
    source.updateMatrixWorld(true)
    const box = new T.Box3().setFromObject(source, true)
    const size = box.getSize(new T.Vector3())
    return {
      height: size.y,
      offset: -box.min.y,
      distance: Math.max(size.y * 2.22, size.z * 1.4, size.x * 2.1),
    }
  }, [source])
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(edits))
      setStatus('Saved on this device')
    } catch {
      setStatus('Local save failed. Export before leaving.')
    }
  }, [key, edits])
  useEffect(() => {
    actor.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.vertexColors = view !== 'Clay'
        o.material.wireframe = view === 'Wire'
        o.material.needsUpdate = true
      }
    })
  }, [actor, view])
  useEffect(() => () => releaseActor(actor), [actor])
  function add(edit: Edit) {
    setFuture([])
    setEdits([...edits, edit])
  }
  function click(e: ThreeEvent<MouseEvent>) {
    const mesh = e.object as T.Mesh
    const part = parts.includes(mesh) ? mesh.userData.editIndex : -1
    if (sea?.clip || part < 0 || !e.face || e.delta > 3 || tool === 'Orbit') return
    e.stopPropagation()
    if (tool === 'Tint') return add({ kind: 'tint', part, color })
    const normal = e.face.normal.clone()
    if (normal.clone().transformDirection(mesh.matrixWorld).dot(e.ray.direction) > 0) normal.negate()
    add({
      kind: 'brush',
      part,
      point: mesh.worldToLocal(e.point.clone()).toArray(),
      delta: normal.multiplyScalar(((tool === 'Push' ? -1 : 1) * strength) / 1000).toArray(),
      radius: radius / 1000,
    })
  }
  async function save() {
    setBusy(true)
    try {
      await downloadModel(actor)
      setStatus('GLB exported')
    } catch {
      setStatus('Export failed. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <div className="cast-stage" ref={stage}>
        <Canvas
          shadows
          camera={{
            position: [0, source ? framing.height * 0.62 : 1.35, framing.distance],
            fov: 34,
            near: 0.01,
          }}
          dpr={[1, 1.6]}
        >
          <StudioLights />
          <StudioGround />
          <group position-y={framing.offset}>
            <primitive object={actor} onClick={click} />
            <StudioEffects root={actor} enabled={view === 'Color'} />
          </group>
          {sea && <Playback actor={actor} clip={sea.clip} speed={paused ? 0 : speed} />}
          <OrbitControls
            ref={orbit}
            makeDefault
            target={[0, framing.height / 2, 0]}
            minDistance={0.15}
            maxDistance={Math.max(7, framing.distance * 2)}
          />
        </Canvas>
        <footer>Drag to rotate · Two-finger slide to pan · Pinch or Ctrl + scroll to zoom</footer>
      </div>
      <aside>
        <h2>{characterLabel(name, !sea)}</h2>
        {sea && source && (
          <>
            <small>One Piece V1 · In review</small>
            {forms(name).length > 1 && (
              <>
                <h3>Form</h3>
                <div>
                  {forms(name).map(([label, id], i) => (
                    <button key={id} aria-pressed={sea.form === i} onClick={() => sea.setForm(i)}>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <h3>Animation</h3>
            <div>
              {['', ...source.animations.map((a) => a.name)].map((value) => (
                <button
                  key={value}
                  aria-pressed={sea.clip === value}
                  onClick={() => {
                    pause(false)
                    sea.play(value)
                  }}
                >
                  {value.replace('_Forward', '') || 'Rest'}
                </button>
              ))}
            </div>
            {sea.clip && (
              <>
                <button onClick={() => pause(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
                <label>
                  Speed
                  <input
                    type="range"
                    min=".25"
                    max="2"
                    step=".25"
                    value={speed}
                    onChange={(e) => setSpeed(+e.target.value)}
                  />
                  {speed}×
                </label>
                <small>Choose Rest to sculpt, pose or export.</small>
              </>
            )}
          </>
        )}
        <small>
          {parts.length} meshes ·{' '}
          {parts.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0).toLocaleString()}{' '}
          vertices
        </small>
        <div>
          {['Color', 'Clay', 'Wire'].map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
              {v}
            </button>
          ))}
        </div>
        {!source && (
          <>
            <h3>Layers</h3>
            <div>
              {(['hair', 'upper', 'lower', 'shoes'] as const).map((layer) => (
                <button
                  key={layer}
                  aria-pressed={actor.userData.layers[layer]}
                  onClick={() => add({ kind: 'layer', layer, visible: !actor.userData.layers[layer] })}
                >
                  {layer}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setFuture([])
                setEdits([
                  ...edits,
                  ...(['hair', 'upper', 'lower', 'shoes'] as const).map((layer) => ({
                    kind: 'layer' as const,
                    layer,
                    visible: false,
                  })),
                ])
                setView('Clay')
              }}
            >
              Body only · Clay
            </button>
            <small>
              Hand and toe controls affect the uncovered body. Costume sections replace the corresponding
              body preview.
            </small>
          </>
        )}
        {!sea?.clip && (
          <>
            <h3>Surface</h3>
            <div>
              {['Orbit', 'Pull', 'Push', 'Tint'].map((t) => (
                <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)}>
                  {t}
                </button>
              ))}
            </div>
            {tool === 'Tint' ? (
              <label>
                Click a mesh to tint it
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
              </label>
            ) : (
              tool !== 'Orbit' && (
                <>
                  <small>Click the surface to sculpt one mesh.</small>
                  <label>
                    Radius
                    <input
                      type="range"
                      min="10"
                      max="120"
                      value={radius}
                      onChange={(e) => setRadius(+e.target.value)}
                    />
                    {radius} mm
                  </label>
                  <label>
                    Depth
                    <input
                      type="range"
                      min="1"
                      max="15"
                      value={strength}
                      onChange={(e) => setStrength(+e.target.value)}
                    />
                    {strength} mm
                  </label>
                </>
              )
            )}
            <h3>Pose & proportions</h3>
            <select aria-label="Joint" value={joint} onChange={(e) => setJoint(e.target.value)}>
              {controls.map((j) => (
                <option key={j}>{j}</option>
              ))}
            </select>
            {(['x', 'y', 'z'] as const).map((axis) => (
              <label key={axis}>
                {axis.toUpperCase()}
                <input
                  type="range"
                  min="-180"
                  max="180"
                  value={Math.round(T.MathUtils.radToDeg(pivot.rotation[axis]))}
                  onChange={(e) =>
                    add({
                      kind: 'pose',
                      joint,
                      axis,
                      value: T.MathUtils.clamp(+e.target.value, -180, 180),
                    })
                  }
                />
                {Math.round(T.MathUtils.radToDeg(pivot.rotation[axis]))}°
              </label>
            ))}
            <label>
              Scale
              <input
                type="range"
                min="60"
                max="150"
                value={Math.round(pivot.scale.x * 100)}
                onChange={(e) =>
                  add({ kind: 'scale', joint, value: T.MathUtils.clamp(+e.target.value, 60, 150) / 100 })
                }
              />
              {Math.round(pivot.scale.x * 100)}%
            </label>
            <div>
              <button
                disabled={!edits.length}
                onClick={() => {
                  setFuture([...future, edits.at(-1)!])
                  setEdits(edits.slice(0, -1))
                }}
              >
                Undo
              </button>
              <button
                disabled={!future.length}
                onClick={() => {
                  setEdits([...edits, future.at(-1)!])
                  setFuture(future.slice(0, -1))
                }}
              >
                Redo
              </button>
              <button
                disabled={!edits.length}
                onClick={() => {
                  setFuture([...edits].reverse())
                  setEdits([])
                }}
              >
                Reset
              </button>
            </div>
            <button className="cast-export" disabled={busy} onClick={save}>
              {busy ? 'Exporting…' : 'Export GLB'}
            </button>
          </>
        )}
        <small role="status">{status}</small>
      </aside>
    </section>
  )
}

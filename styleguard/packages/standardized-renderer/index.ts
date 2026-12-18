import { profile } from '../shared-types/profile.ts'
import { animator, suite } from '../physics-validator/clips.ts'
import type { Run } from '../physics-validator/motion.ts'
import { applyPreset } from '../physics-validator/scene.ts'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { VRMLoaderPlugin } from '@pixiv/three-vrm'
import { metadata, preset, rig, sha, issue } from '../shared-types/index.ts'
import { preflight } from '../gltf-inspector/index.ts'
import type { Report } from '../report-generator/index.ts'
const rendering = profile.render
export const views = rendering.views
export type Mode = 'Production' | 'Geometry'
export type Frame = { mode: Mode; view: string; data: string }
export interface FitGuides {
  points: number[][]
  contacts: number[][]
  segments: number[][]
}
export interface RenderInput {
  bytes: Uint8Array
  reference?: Uint8Array
  isolate?: boolean
  referenceId?: string
  meta: unknown
}
export async function render(
  input: RenderInput,
  canvas: HTMLCanvasElement,
  progress?: (s: string) => void,
) {
  const { bytes, reference, referenceId } = input,
    meta = metadata.parse(input.meta)
  const loader = new GLTFLoader()
  const json = preflight(bytes)
  if (json.extensions?.VRMC_vrm || json.extensions?.VRM)
    loader.register((parser) => new VRMLoaderPlugin(parser))
  const loaded = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  const asset = loaded.scene
  const base = reference
    ? (await new GLTFLoader().parseAsync(new Uint8Array(reference).buffer, '')).scene
    : null
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 100)
  const ref = preset(referenceId ?? '', meta.bodyRevision)

  const mats = new Map<T.Mesh, T.Material | T.Material[]>()
  const neutral = new T.MeshStandardMaterial({ color: 0xc2cad9, roughness: 0.88, side: T.DoubleSide })
  const wire = new T.MeshBasicMaterial({ wireframe: true, color: 0x83f5d4 })
  const rigs: T.SkeletonHelper[] = []
  for (const group of [base, asset])
    if (group) {
      if (ref) applyPreset(group, ref)
      group.traverse((o) => {
        if (o instanceof T.Mesh) {
          mats.set(o, o.material)
          if (group === base && !Array.isArray(o.material)) {
            const material = o.material.name
            if (
              (meta.category === 'hair' && material.startsWith('mat_hair_')) ||
              (meta.category === 'lower-clothing' && material === 'mat_outfit_shorts')
            )
              o.visible = false
          }
        }
      })
      scene.add(group)
      if (group.getObjectByProperty('isBone', true)) {
        const helper = new T.SkeletonHelper(group)
        helper.visible = false
        scene.add(helper)
        rigs.push(helper)
      }
    }
  let attach: (() => void) | undefined
  if (base && meta.sockets.length && !asset.getObjectByProperty('isSkinnedMesh', true)) {
    const socket = rig.sockets.find((s) => s.name === meta.sockets[0])!
    const parent = base.getObjectByName(socket.parentBone)!
    scene.updateMatrixWorld(true)
    const local = asset.matrix.clone()
    attach = () => {
      asset.matrix.copy(local)
      asset.matrix.decompose(asset.position, asset.quaternion, asset.scale)
      asset.applyMatrix4(
        parent.matrixWorld
          .clone()
          .multiply(
            new T.Matrix4().makeTranslation(...(socket.localOffset as [number, number, number])),
          ),
      )
    }
    attach()
  }
  scene.updateMatrixWorld(true)
  const animateBase = base && animator(base),
    animateAsset = animator(asset)
  const nodes = new Map<number, { node: T.Object3D; rest: T.Quaternion }>()
  asset.traverse((node) => {
    const index = loaded.parser.associations.get(node)?.nodes
    if (index !== undefined) nodes.set(index, { node, rest: node.quaternion.clone() })
  })
  const box = new T.Box3().setFromObject(asset, true),
    center = box.getCenter(new T.Vector3()),
    size = box.getSize(new T.Vector3())
  let span = Math.max(size.y, Math.hypot(size.x, size.z)) * 1.25
  if (meta.category === 'upper-clothing' && base) {
    span = Math.max(span, 1.04)
    center.y += 0.14
  }
  if (!Number.isFinite(span) || span <= 0 || span > 20) throw Error('Invalid framing dimensions')
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
  renderer.setSize(rendering.size, rendering.size, false)
  renderer.setPixelRatio(1)
  if (rendering.colorSpace !== 'srgb' || rendering.toneMapping !== 'none')
    throw Error('Unsupported inspection render settings')
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.NoToneMapping
  renderer.toneMappingExposure = rendering.exposure
  scene.background = new T.Color(rendering.background)
  const [sky, ground, power] = rendering.hemisphere
  scene.add(new T.HemisphereLight(sky, ground, Number(power)))
  for (const [x, y, z, power] of rendering.lights) {
    const light = new T.DirectionalLight(0xffffff, power)
    light.position.set(x, y, z)
    scene.add(light)
  }
  const controls = new OrbitControls(cam, canvas)
  controls.target.copy(center)
  controls.enablePan = false
  controls.minZoom = 0.45
  controls.maxZoom = 6
  const draw = () => renderer.render(scene, cam)
  function resize(w: number, h: number) {
    const ratio = w / h
    cam.left = (-span / 2) * Math.max(1, ratio)
    cam.right = -cam.left
    cam.top = (span / 2) * Math.max(1, 1 / ratio)
    cam.bottom = -cam.top
    cam.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    draw()
  }
  function angle(view: keyof typeof views) {
    const theta = (views[view] * Math.PI) / 180
    cam.position
      .copy(controls.target)
      .add(new T.Vector3(Math.sin(theta), 0, Math.cos(theta)).multiplyScalar(2 + span))
    cam.zoom = 1
    cam.updateProjectionMatrix()
    controls.update()
    draw()
  }
  function mode(m: Mode | 'Wireframe') {
    for (const [mesh, orig] of mats)
      mesh.material = m === 'Production' ? orig : m === 'Geometry' ? neutral : wire
    draw()
  }
  // Inspection guides are created only after the clean evidence captures.
  const overlays = new T.Group()
  const clearGuides = () => {
    for (const obj of overlays.children) {
      if (obj instanceof T.Points || obj instanceof T.LineSegments) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
    }
    overlays.clear()
  }
  const frames: Frame[] = [],
    isolated: Frame[] = []
  resize(512, 512)
  for (const m of ['Production', 'Geometry'] as const) {
    mode(m)
    for (const view of Object.keys(views) as (keyof typeof views)[]) {
      progress?.(m + ' · ' + view)
      angle(view)
      frames.push({ mode: m, view, data: canvas.toDataURL('image/png') })
      if (input.isolate) {
        const bg: T.Scene['background'] = scene.background
        scene.background = null
        if (base) base.visible = false
        draw()
        isolated.push({ mode: m, view, data: canvas.toDataURL('image/png') })
        if (base) base.visible = true
        scene.background = bg
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }
  mode('Production')
  angle('Front')
  controls.addEventListener('change', draw)
  scene.add(overlays)
  return {
    frames,
    isolated,
    angle,
    mode,
    resize,
    hasRig: !!rigs.length,
    pose(run?: Run, index = 0) {
      const clip = run && suite(run.preset).find((x) => x.clip.name === run.name)?.clip
      const frame = run?.frames[index]
      for (const { node, rest } of nodes.values()) node.quaternion.copy(rest)
      animateBase?.(clip, frame?.time)
      if (!attach) animateAsset(clip, frame?.time)
      for (const [i, ...q] of frame?.springPose ?? []) nodes.get(i)?.node.quaternion.fromArray(q)
      scene.updateMatrixWorld(true)
      attach?.()
      scene.updateMatrixWorld(true)
      const target = frame ? new T.Box3().setFromObject(asset, true).getCenter(new T.Vector3()) : center
      cam.position.add(target.clone().sub(controls.target))
      controls.target.copy(target)
      controls.update()
      this.showFit(
        frame
          ? {
              contacts: [
                ...frame.hits.map((h) => h.point),
                ...(frame.deepHair?.point ? [frame.deepHair.point] : []),
              ],
              segments: [],
              points: frame.stretched && frame.worst ? [frame.worst] : [],
            }
          : undefined,
      )
    },
    showFit(guides?: FitGuides) {
      clearGuides()
      if (guides) {
        const geometry = (points: number[][]) =>
          new T.BufferGeometry().setFromPoints(
            points.map((p) => new T.Vector3().fromArray(p).multiplyScalar(0.001)),
          )
        const marks = (points: number[][], color: number, size: number) => {
          if (!points.length) return
          const m = new T.Points(
            geometry(points),
            new T.PointsMaterial({
              color,
              size,
              depthTest: false,
              depthWrite: false,
              transparent: true,
              sizeAttenuation: false,
            }),
          )
          m.renderOrder = 100 + size
          overlays.add(m)
        }
        if (guides.segments.length)
          overlays.add(
            new T.LineSegments(
              geometry(guides.segments),
              new T.LineBasicMaterial({
                color: 0x68f0d0,
                depthTest: false,
                depthWrite: false,
                transparent: true,
              }),
            ),
          )
        marks(guides.points, 0x58ffda, 7)
        marks(guides.contacts, 0xff566c, 9)
      }
      draw()
    },
    toggleRig(value: boolean) {
      for (const r of rigs) r.visible = value
      draw()
    },
    toggleReference(value: boolean) {
      if (base) base.visible = value
      draw()
    },
    dispose() {
      clearGuides()
      controls.dispose()
      for (const [mesh, mat] of mats) {
        mesh.geometry.dispose()
        for (const m of [mat].flat()) {
          for (const v of Object.values(m)) if (v instanceof T.Texture) v.dispose()
          m.dispose()
        }
      }
      for (const r of rigs) r.dispose()
      neutral.dispose()
      wire.dispose()
      renderer.dispose()
    },
  }
}
export async function attachEvidence(r: Report, frames: Frame[], reference?: string) {
  r.renders = await Promise.all(
    frames.map(async (f) => ({
      assetHash: r.assetHash,
      view: f.view,
      mode: f.mode,
      reference,
      file: f.mode + '-' + f.view.replace(' ', '-') + '.png',
      sha256: await sha(Uint8Array.from(atob(f.data.split(',')[1]), (x) => x.charCodeAt(0))),
    })),
  )
  const check = issue(
    'render.views',
    'pass',
    'Orthographic • 512 × 512 • neutral pose',
    frames.length,
    12,
  )
  check.evidence = r.renders.map((x) => x.file)
  r.checks = r.checks.map((x) => (x.ruleId === 'render.views' ? check : x))
}

import { useEffect, useRef, useState } from 'react';
import { Bone, Camera, Grid2X2, Orbit, ScanFace, SlidersHorizontal } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { LiveValues } from './tracking';
import { poseAt } from './retarget';
import { download } from '../runtime/capture';
import { applyPose, safeName, setPalette, type Avatar, type AvatarEdits, type Triplet } from './vrm';

export interface Playback {
  clip: THREE.AnimationClip | null;
  playing: boolean;
  speed: number;
  idle: boolean;
  seek: { position: number };
}
type Joint = Avatar['bones'][number];
type Hand = 'right' | 'left';
interface Props {
  selected: Joint;
  select: (name: Joint) => void;
  reach: (side: Hand, offset: Triplet) => void;
  gesture: (active: boolean) => void;
  locked: boolean;
  live: LiveValues;
  avatar: Avatar;
  edits: AvatarEdits;
  playback: Playback;
  onProgress: (seconds: number) => void;
  onError: (message: string) => void;
}

function sceneFor(canvas: HTMLCanvasElement, avatar: Avatar) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff5e7, 1.85), rim = new THREE.DirectionalLight(0xc3cdff, 1.4);
  sun.position.set(-2, 4, 3); rim.position.set(2, 3, -3);
  scene.add(avatar.scene, new THREE.HemisphereLight(0xfffaff, 0xdac9ff, 1.85), sun, rim);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, 300);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true; orbit.dampingFactor = 0.18;
  orbit.minZoom = 0.3; orbit.maxZoom = 18;
  const center = avatar.bounds.getCenter(new THREE.Vector3()), size = avatar.bounds.getSize(new THREE.Vector3());
  let face = false, dirty = true;
  const invalidate = () => { dirty = true; };
  orbit.addEventListener('change', invalidate);
  canvas.addEventListener('webglcontextrestored', invalidate);
  function resize() {
    invalidate();
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    const ratio = width / height;
    const half = face ? size.y * 0.145 / Math.min(ratio, 1) : Math.max(size.y, size.x / ratio, size.z / ratio) * 0.56;
    camera.left = -half * ratio; camera.right = half * ratio; camera.top = half; camera.bottom = -half;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(width, height, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const view = (degrees: number, portrait = false) => {
    face = portrait;
    orbit.target.copy(portrait ? avatar.head : center);
    if (portrait) orbit.target.y += size.y * 0.043;
    camera.zoom = 1;
    const a = THREE.MathUtils.degToRad(degrees);
    camera.position.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.max(3, size.length() * 1.2)).add(orbit.target);
    camera.lookAt(orbit.target);
    orbit.update(); resize();
  };
  view(0);

  const mixer = new THREE.AnimationMixer(avatar.scene);
  const channels = new Set(avatar.expressions);
  let lastClip: THREE.AnimationClip | null = null, action: THREE.AnimationAction | undefined;
  let seek: Playback['seek'] | undefined, clock = 0;
  let previous: Props | undefined;
  let hadTracking = false;
  function render(delta: number, props: Props) {
    const { clip, speed, playing, idle } = props.playback;
    // The preserved canvas already contains the current pose. Keep polling
    // controls for damping, but don't reskin and draw a static mesh every frame.
    orbit.update();
    const trackingActive = !!props.live.current && !props.locked;
    const draw = dirty || playing || idle || trackingActive || hadTracking ||
      avatar.vrm.springBoneManager?.joints.size || previous?.edits !== props.edits ||
      previous.playback !== props.playback;
    if (!draw) return action?.time ?? 0;
    dirty = false;
    previous = props;
    hadTracking = trackingActive;
    if (lastClip !== clip) {
      action?.stop();
      if (lastClip) mixer.uncacheClip(lastClip);
      avatar.vrm.humanoid.resetNormalizedPose();
      avatar.vrm.expressionManager?.resetValues();
      avatar.vrm.lookAt?.reset();
      lastClip = clip;
      action = clip ? mixer.clipAction(clip).reset().play() : undefined;
      seek = undefined;
    }
    if (action && clip) {
      if (seek !== props.playback.seek) {
        seek = props.playback.seek;
        action.time = Math.min(clip.duration - 1e-6, seek.position);
      }
      mixer.update(playing ? delta * speed : 0);
    } else {
      clock += delta;
      const tracking = props.live.current;
      if (tracking && !props.locked) {
        const face = poseAt(0,tracking,channels,!!avatar.vrm.lookAt);
        applyPose(avatar, { ...props.edits, rotation: { ...props.edits.rotation, head: face.rotation.head },
          expression: { ...props.edits.expression, ...face.expression }, gaze: face.gaze }, clock, false);
      } else applyPose(avatar, props.edits, clock, idle);
    }
    avatar.vrm.update(delta);
    renderer.render(scene, camera);
    return action?.time ?? 0;
  }
  return {
    render, view,
    lighting(mode: string) {
      invalidate();
      const light = mode === 'Morning' ? [0xffdfb6,0xdac9ff,2.15,1.8] as const
        : mode === 'Dusk' ? [0xc4caff,0xffaf8d,1.35,2.8] as const
        : [0xfff5e7,0xc3cdff,1.85,1.4] as const;
      sun.color.setHex(light[0]); rim.color.setHex(light[1]);
      sun.intensity = light[2]; rim.intensity = light[3];
    },
    capture(edge: number, sheet: boolean) {
      const aspect = sheet ? 1 : canvas.clientWidth / canvas.clientHeight;
      const width = Math.max(1, Math.round(edge * Math.min(aspect, 1)));
      const height = Math.max(1, Math.round(edge * Math.min(1 / aspect, 1)));
      const image = Object.assign(document.createElement('canvas'), { width, height });
      const g = image.getContext('2d');
      if (!g) throw Error('Could not open the picture buffer.');
      try {
        renderer.setPixelRatio(1);
        if (sheet) {
          const half = Math.max(size.y,size.x,size.z) * .56, tile = edge / 2;
          const lens = new THREE.OrthographicCamera(-half,half,half,-half,.001,300);
          renderer.setSize(tile,tile,false);
          for (const [index, degrees] of [0,45,90,180].entries()) {
            const a = THREE.MathUtils.degToRad(degrees);
            lens.position.set(Math.sin(a),0,Math.cos(a)).multiplyScalar(Math.max(3,size.length()*1.2)).add(center);
            lens.lookAt(center);
            renderer.render(scene,lens);
            g.drawImage(canvas, (index%2)*tile, Math.floor(index/2)*tile);
          }
        } else {
          renderer.setSize(width,height,false);
          renderer.render(scene,camera);
          g.drawImage(canvas,0,0);
        }
        return image;
      } finally { resize(); renderer.render(scene,camera); }
    },
    guides(elements: Map<Joint, HTMLButtonElement>, segments: Map<Joint, SVGLineElement>) {
      if (!elements.size) return;
      const point = new THREE.Vector3(), xy = new Map<THREE.Object3D, [number,number]>();
      for (const [name, element] of elements) {
        const joint = avatar.vrm.humanoid.getNormalizedBoneNode(name)!;
        joint.getWorldPosition(point).project(camera);
        const x = (1 + point.x) * 50, y = (1 - point.y) * 50;
        xy.set(joint, [x, y]);
        element.style.left = x + '%'; element.style.top = y + '%';
      }
      for (const [name, line] of segments) {
        const joint = avatar.vrm.humanoid.getNormalizedBoneNode(name)!;
        const from = xy.get(joint), to = joint.parent && xy.get(joint.parent);
        if (!from || !to) continue;
        line.setAttribute('x1', String(from[0])); line.setAttribute('y1', String(from[1]));
        line.setAttribute('x2', String(to[0])); line.setAttribute('y2', String(to[1]));
      }
    },
    handOffset(side: Hand) {
      const world = (joint: Joint) => avatar.vrm.humanoid.getNormalizedBoneNode(joint)!.getWorldPosition(new THREE.Vector3());
      return world((side + 'Hand') as Joint).sub(world((side + 'UpperArm') as Joint));
    },
    displacement(x: number, y: number) {
      return new THREE.Vector3(x * (camera.right-camera.left) / canvas.clientWidth, -y * (camera.top-camera.bottom) / canvas.clientHeight,0)
        .divideScalar(camera.zoom).applyQuaternion(camera.quaternion);
    },
    dispose() {
      canvas.removeEventListener('webglcontextrestored', invalidate);
      orbit.removeEventListener('change', invalidate);
      observer.disconnect(); orbit.dispose(); mixer.stopAllAction(); mixer.uncacheRoot(avatar.scene);
      scene.remove(avatar.scene); renderer.dispose();
    },
  };
}

export function Stage(props: Props) {
  const { avatar, edits } = props;
  const canvas = useRef<HTMLCanvasElement>(null), current = useRef(props);
  const controller = useRef<ReturnType<typeof sceneFor> | null>(null);
  const points = useRef(new Map<Joint, HTMLButtonElement>()), lines = useRef(new Map<Joint, SVGLineElement>());
  const drag = useRef<{ x: number; y: number; start: THREE.Vector3; side: Hand } | null>(null);
  const [edge, setEdge] = useState(2048), [settings, toggle] = useState(false), [light, setLight] = useState('Studio');
  const [guides, showGuides] = useState(false);
  const [grid, setGrid] = useState(false), [angle, setAngle] = useState('Front');
  useEffect(() => { current.current = props; });
  useEffect(() => { setPalette(avatar, edits.palette); }, [avatar, edits.palette]);
  useEffect(() => {
    let frame = 0, last = 0, reported = 0;
    try {
      const stage = sceneFor(canvas.current!, avatar);
      controller.current = stage;
      const tick = (now: number) => {
        try {
          if (!canvas.current?.clientWidth || document.hidden) {
            last = 0; frame = requestAnimationFrame(tick); return;
          }
          const position = stage.render(last ? Math.min((now - last) / 1000, 0.1) : 0, current.current);
          stage.guides(points.current, lines.current);
          if (current.current.playback.clip && now - reported > 80) {
            current.current.onProgress(position); reported = now;
          }
          last = now; frame = requestAnimationFrame(tick);
        } catch (e) { current.current.onError(String(e)); }
      };
      frame = requestAnimationFrame(tick);
    } catch (e) { current.current.onError(String(e)); }
    return () => { cancelAnimationFrame(frame); controller.current?.dispose(); controller.current = null; };
  }, [avatar]);
  const capture = (sheet: boolean) => {
    try {
      const picture = controller.current?.capture(edge,sheet);
      if (!picture) throw Error('Wait for the model to load.');
      picture.toBlob((blob) => {
        if (blob) download(blob, safeName(avatar.meta.name) + (sheet ? '-views' : '') + '.png');
        else props.onError('Unable to capture this frame.');
        picture.width = picture.height = 1;
      });
    } catch (e) { props.onError(String(e)); }
  };
  const joints = avatar.bones.filter((bone) => !/Thumb|Index|Middle|Ring|Little|Eye|Toes|jaw/.test(bone));
  const end = () => { if (drag.current) { drag.current = null; props.gesture(false); } };
  return <>
    <canvas ref={canvas} className="av-canvas" data-testid="avatar-canvas" aria-label={avatar.meta.name + ' 3D avatar'} onPointerDown={() => setAngle('')} />
    {grid && <div className="av-guide" />}
    {guides && <div className="av-joints">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {joints.map((joint) => <line key={joint} ref={(el) => { if (el) lines.current.set(joint,el); else lines.current.delete(joint); }} vectorEffect="non-scaling-stroke" />)}
      </svg>
      {joints.map((joint) => {
        const wrist = joint.endsWith('Hand'), caption = joint.replace(/([A-Z])/g,' $1');
        return <button key={joint} aria-label={'Select ' + caption} title={caption + (wrist ? ' · Drag to reach' : '')}
          ref={(el) => { if (el) points.current.set(joint,el); else points.current.delete(joint); }}
          className={wrist ? 'av-wrist' : ''} aria-pressed={props.selected === joint} disabled={props.locked}
          onClick={() => props.select(joint)}
          onPointerDown={(e) => {
            if (!wrist || !controller.current || !e.isPrimary || e.button !== 0) return;
            const side = joint === 'leftHand' ? 'left' : 'right';
            drag.current = { side, x: e.clientX, y: e.clientY, start: controller.current.handOffset(side) };
            e.currentTarget.setPointerCapture(e.pointerId); props.gesture(true);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !controller.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const delta = controller.current.displacement(e.clientX - d.x,e.clientY - d.y);
            props.reach(d.side, d.start.clone().add(delta).toArray());
          }}
          onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />;
      })}
    </div>}
    <div className="av-tools">
      {([['Front', 0], ['¾', 40], ['Side', 90], ['Back', 180], ['Face', 0]] as const).map(([label, a]) =>
        <button key={label} aria-pressed={angle === label} onClick={() => { controller.current?.view(a, label === 'Face'); setAngle(label); }}>
          {label === 'Face' && <ScanFace size={14} />}{label}
        </button>)}
      <button aria-label="Joint guides" title="Select a joint or drag a wrist" aria-pressed={guides} onClick={() => showGuides(!guides)}><Bone size={15}/></button>
      <button aria-label="Alignment grid" title="Alignment grid" aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid2X2 size={15}/></button>
      <button aria-label="Render settings" title="Lighting, image size and four views" aria-pressed={settings} onClick={() => toggle(!settings)}><SlidersHorizontal size={15}/></button>
      <button onClick={() => capture(false)} title="Save transparent PNG"><Camera size={14}/>PNG</button>
    </div>
    {settings && <div className="av-render av-controls">
      <label>Lighting
        <select value={light} onChange={(e) => { setLight(e.target.value); controller.current?.lighting(e.target.value); }}>
          {['Studio','Morning','Dusk'].map((preset) => <option key={preset}>{preset}</option>)}
        </select>
      </label>
      <label>Longest side
        <select value={edge} onChange={(e) => setEdge(+e.target.value)}>
          {[1024,2048,4096].map((px) => <option key={px} value={px}>{px} px</option>)}
        </select>
      </label>
      <p>Transparent PNG without guides. Four views use the same pose and scale.</p>
      <button onClick={() => capture(true)}><Grid2X2 size={15}/>Save four views</button>
    </div>}
    <span className="av-orbit"><Orbit size={13}/> {guides ? 'Select a joint · Drag a wrist to position the arm' : 'Drag to orbit · Scroll to zoom · Shift-drag to pan'}</span>
  </>;
}

// Photographs the live character from the front with its own camera, so the result
// can be measured with the same code as the picture. The visible view is not moved.
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { getViewport } from '../agent/viewportHandle';
import type { Pixels } from './color';

const SIDE = 384;
const white = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, toneMapped: false, fog: false });
const black = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide, toneMapped: false, fog: false });

const unseen = new THREE.MeshBasicMaterial({ visible: false });
/** Distance from the plane through the middle of the window, 1 mm per step of gray. */
const middle = { value: 0 };
const depth = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
depth.onBeforeCompile = (shader) => {
  shader.uniforms.middle = middle;
  shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying float vDeep;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvDeep = mvPosition.z;');
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vDeep;\nuniform float middle;\nvoid main() {').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = vec4(vec3(clamp((vDeep + middle) * 1000.0 / 255.0 + 0.5, 0.01, 1.0)), 1.0);');
};

export interface Shot { canvas: HTMLCanvasElement; pixels: Pixels }
export interface Window { x: number; y: number; z: number; half: number }
/** `behind` looks from the back and mirrors the picture, so left and right stay as in front. */
export interface Shooting { behind?: boolean; size?: number; /** One over the distance of the camera in metres. */ inverse?: number }

export class CharacterStage {
  private camera = new THREE.PerspectiveCamera(8, 1, 0.1, 100);
  private readonly canvases = new Map<number, CanvasRenderingContext2D>();
  /** Head with all its hair, and just the face at a higher resolution. */
  readonly head: Window;
  readonly face: Window;
  /** Where the camera stands, in degrees: around the head to the viewer's left, and up. */
  turn = { yaw: 0, pitch: 0 };

  constructor(private readonly instance: CharacterInstance, tall: number) {
    instance.object3D.updateWorldMatrix(true, true);
    const at = (instance.boneMap.Head ?? instance.object3D).getWorldPosition(new THREE.Vector3());
    // Long hair needs a taller window. The face stays above the middle.
    const half = 0.36 + 0.055 * Math.min(4, Math.max(0, tall - 1.2)), size = instance.config.body.proportions.headSize ?? 1;
    this.head = { x: at.x, y: at.y + size * (0.36 - half + 0.03), z: at.z, half: size * half };
    this.face = { x: at.x, y: at.y + size * 0.09, z: at.z, half: size * 0.2 };
  }

  /** The character as it looks, on white. */
  look(window: Window, options?: Shooting): Shot {
    return this.shoot(window, '#ffffff', null, options);
  }
  /** Hair where it is visible from the front, or the whole figure. */
  mask(window: Window, part: 'hair' | 'figure', options?: Shooting): Uint8Array {
    const { data, width, height } = this.shoot(window, '#000000', (mesh) => (part === 'figure' || isHair(mesh) ? white : black), options).pixels;
    return Uint8Array.from({ length: width * height }, (_, i) => (data[i * 4]! > 127 ? 1 : 0));
  }
  /** How far the bare body stands towards the camera, in millimetres. 0 is empty. */
  depth(window: Window): Uint8Array {
    const { data, width, height } = this.shoot(window, '#000000', (mesh) => (isBody(mesh) ? depth : unseen)).pixels;
    return Uint8Array.from({ length: width * height }, (_, i) => data[i * 4]!);
  }
  private shoot({ x, y, z, half }: Window, background: string, paint: ((mesh: THREE.Mesh) => THREE.Material) | null, { behind = false, size = SIDE, inverse = 0 }: Shooting = {}): Shot {
    let ctx = this.canvases.get(size);
    if (!ctx) {
      ctx = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', { willReadFrequently: true })!;
      this.canvases.set(size, ctx);
    }
    const view = getViewport();
    if (!view) throw new Error('The 3D viewport is not open.');
    const { gl, scene } = view;
    const width = gl.domElement.width, height = gl.domElement.height;
    const side = Math.min(width, height);
    const camera = this.camera;
    // The square in the middle of the viewport shows exactly the window.
    camera.aspect = width / height;
    const reach = half * (height / side);
    camera.fov = inverse ? 2 * THREE.MathUtils.radToDeg(Math.atan(reach * inverse)) : 8;
    const distance = reach / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    middle.value = distance;
    // An almost parallel lens stands more than a hundred metres away, and the character still has to lie between the planes.
    [camera.near, camera.far] = clipPlanes(distance, reach);
    const yaw = THREE.MathUtils.degToRad(this.turn.yaw + (behind ? 180 : 0)), pitch = THREE.MathUtils.degToRad(this.turn.pitch);
    camera.position.set(x - distance * Math.sin(yaw) * Math.cos(pitch), y + distance * Math.sin(pitch), z + distance * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(x, y, z);
    camera.updateProjectionMatrix();

    const undo: (() => void)[] = [];
    const root = this.instance.object3D;
    const inside = new Set<THREE.Object3D>();
    root.traverse((node) => inside.add(node));
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!inside.has(node)) {
        const drawn = mesh.isMesh || (node as THREE.Line).isLine || (node as THREE.Points).isPoints || (node as THREE.Sprite).isSprite;
        if (drawn && node.visible) {
          node.visible = false;
          undo.push(() => { node.visible = true; });
        }
      } else if (paint && mesh.isMesh) {
        const material = mesh.material;
        mesh.material = paint(mesh);
        undo.push(() => { mesh.material = material; });
      }
    });
    const backdrop = scene.background, fog = scene.fog;
    scene.background = new THREE.Color(background);
    scene.fog = null;
    try {
      gl.render(scene, camera);
      ctx.setTransform(behind ? -1 : 1, 0, 0, 1, behind ? size : 0, 0);
      ctx.drawImage(gl.domElement, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    } finally {
      scene.background = backdrop;
      scene.fog = fog;
      for (const back of undo) back();
      // Nothing of this reaches the screen: the normal view is drawn again right away.
      gl.render(scene, view.camera());
    }
    return { canvas: ctx.canvas, pixels: ctx.getImageData(0, 0, size, size) };
  }
}

/** Nearest and farthest distance to draw. Arms and hair reach out of a small window, but never by three metres. */
export function clipPlanes(distance: number, reach: number): [number, number] {
  const around = Math.max(3, 6 * reach);
  return [Math.max(0.05, distance - around), distance + around];
}

const isBody = (mesh: THREE.Object3D) => /Body$/.test(mesh.name);

export function isHair(mesh: THREE.Object3D): boolean {
  // Hair that belongs to a preset is only known by its name.
  if (/hair/i.test(mesh.name)) return true;
  for (let node: THREE.Object3D | null = mesh; node; node = node.parent) if (node.name === 'DesignedHair' || node.userData.morphoraSlot === 'hair') return true;
  return false;
}

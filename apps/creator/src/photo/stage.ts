// Photographs the live character from the front with its own camera, so the result
// can be measured with the same code as the picture. The visible view is not moved.
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { getViewport } from '../agent/viewportHandle';
import type { Pixels } from './color';

const SIDE = 384;
const white = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, toneMapped: false, fog: false });
const black = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide, toneMapped: false, fog: false });

export interface Shot { canvas: HTMLCanvasElement; pixels: Pixels }
export interface Window { x: number; y: number; z: number; half: number }

export class CharacterStage {
  private camera = new THREE.PerspectiveCamera(8, 1, 0.1, 100);
  private canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  /** Head with all its hair, and just the face at a higher resolution. */
  readonly head: Window;
  readonly face: Window;
  /** Where the camera stands, in degrees: around the head to the viewer's left, and up. */
  turn = { yaw: 0, pitch: 0 };

  constructor(private readonly instance: CharacterInstance, tall: number) {
    instance.object3D.updateWorldMatrix(true, true);
    const at = (instance.boneMap.Head ?? instance.object3D).getWorldPosition(new THREE.Vector3());
    // Long hair needs a taller window. The face stays above the middle.
    const half = 0.36 + 0.055 * Math.min(4, Math.max(0, tall - 1.2));
    this.head = { x: at.x, y: at.y + 0.36 - half + 0.03, z: at.z, half };
    this.face = { x: at.x, y: at.y + 0.09, z: at.z, half: 0.2 };
  }

  /** The character as it looks, on white. */
  look(window: Window): Shot {
    return this.shoot(window, '#ffffff', null);
  }
  /** Hair where it is visible from the front, or the whole figure. */
  mask(window: Window, part: 'hair' | 'figure'): Uint8Array {
    const { data } = this.shoot(window, '#000000', (mesh) => (part === 'figure' || isHair(mesh) ? white : black)).pixels;
    return Uint8Array.from({ length: SIDE * SIDE }, (_, i) => (data[i * 4]! > 127 ? 1 : 0));
  }
  figure(): Window {
    const box = new THREE.Box3().setFromObject(this.instance.object3D);
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    return { x: c.x, y: c.y, z: c.z, half: Math.max(s.y, s.x) * 0.54 };
  }

  private shoot({ x, y, z, half }: Window, background: string, paint: ((mesh: THREE.Mesh) => THREE.Material) | null): Shot {
    const view = getViewport();
    if (!view) throw new Error('The 3D viewport is not open.');
    const { gl, scene } = view;
    const width = gl.domElement.width, height = gl.domElement.height;
    const side = Math.min(width, height);
    const camera = this.camera;
    // The square in the middle of the viewport shows exactly the window.
    camera.aspect = width / height;
    const distance = (half * (height / side)) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const yaw = THREE.MathUtils.degToRad(this.turn.yaw), pitch = THREE.MathUtils.degToRad(this.turn.pitch);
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
    const behind = scene.background, fog = scene.fog;
    scene.background = new THREE.Color(background);
    scene.fog = null;
    try {
      gl.render(scene, camera);
      this.ctx.drawImage(gl.domElement, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIDE, SIDE);
    } finally {
      scene.background = behind;
      scene.fog = fog;
      for (const back of undo) back();
      // Nothing of this reaches the screen: the normal view is drawn again right away.
      gl.render(scene, view.camera());
    }
    return { canvas: this.canvas, pixels: this.ctx.getImageData(0, 0, SIDE, SIDE) };
  }
}

export function isHair(mesh: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = mesh; node; node = node.parent) if (node.name === 'DesignedHair' || node.userData.morphoraSlot === 'hair') return true;
  return false;
}

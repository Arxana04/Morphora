import * as T from 'three';
import type { CharacterConfig } from '@character-studio/shared-types';
import { getCreatorRuntime } from '../runtime/runtimeBridge';

export interface ItemView {
  id: string;
  label: string;
  nodes?: string[];
  slot?: string;
  angle?: number;
}

type Slice = { mesh: T.Mesh; start: number; count: number };

// A garment may include several independently removable pieces in the same index buffer.
function slices(root: T.Object3D, item: ItemView, config: CharacterConfig) {
  const result: Slice[] = [];
  const goggles = config.slots.accessories.findIndex(a => a.assetId === 'accessory_gaby_goggles_v1');
  const slot = item.id === 'goggles' ? (goggles < 0 ? undefined : 'accessories:' + goggles) : item.slot;
  root.traverseVisible(node => {
    if (!(node instanceof T.Mesh)) return;
    const geometry = node.geometry;
    const range = geometry.userData.itemRanges?.[item.id];
    let found = item.nodes?.includes(node.name);
    for (let parent: T.Object3D | null = node; parent && !found; parent = parent.parent) {
      found = !!slot && parent.userData.morphoraSlot === slot ||
        parent.name === 'DesignedEarrings' && item.id === 'earrings' ||
        !!item.nodes?.includes(parent.name);
    }
    if (!range && !found) return;
    const [start, count] = range ?? [geometry.drawRange.start, geometry.drawRange.count];
    const length = Math.min(count, (geometry.index?.count ?? geometry.attributes.position.count) - start);
    if (length > 0) result.push({ mesh: node, start, count: length });
  });
  return result;
}

function frame(parts: Slice[], camera: T.OrthographicCamera, angle: number) {
  const bounds = new T.Box3();
  const point = new T.Vector3();
  camera.position.set(Math.sin(angle), .16, Math.cos(angle));
  camera.lookAt(0, 0, 0);
  const inverse = camera.quaternion.clone().invert();
  for (const {mesh, start, count} of parts) {
    const { index } = mesh.geometry;
    const visited = new Uint8Array(mesh.geometry.getAttribute("position").count);
    for (let i = start; i < start + count; i++) {
      const vertex = index ? index.getX(i) : i;
      if (visited[vertex]) continue;
      visited[vertex] = 1;
      mesh.getVertexPosition(vertex, point);
      bounds.expandByPoint(point.applyMatrix4(mesh.matrixWorld).applyQuaternion(inverse));
    }
  }
  const size = bounds.getSize(new T.Vector3());
  const extent = Math.max(size.x, size.y);
  if (!Number.isFinite(extent) || !extent) return false;
  camera.position.copy(bounds.getCenter(point)).add(new T.Vector3(0, 0, size.z + 2)).applyQuaternion(camera.quaternion);
  camera.zoom = 1.72 / extent;
  camera.updateProjectionMatrix();
  return true;
}

// One isolated rig and one context per batch, never the live studio scene.
export async function renderItems(config: CharacterConfig, items: ItemView[], signal: AbortSignal) {
  const runtime = await getCreatorRuntime();
  signal.throwIfAborted();
  const assembler = runtime.createAssembler();
  let renderer: T.WebGLRenderer | undefined;
  try {
    const {object3D} = await assembler.loadCharacter(config);
    signal.throwIfAborted();
    const scene = new T.Scene();
    scene.add(object3D);
    const key = new T.DirectionalLight(0xfff6ed, 2.1);
    key.position.set(-3, 4, 5);
    const rim = new T.DirectionalLight(0xd3d5ff, 2.6);
    rim.position.set(2, 3, -3);
    scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xbcb5d9, 1.7));
    scene.updateMatrixWorld(true);
    object3D.traverse(node => {
      if (node instanceof T.Mesh || node instanceof T.Line || node instanceof T.Points) node.layers.disableAll();
      if (node instanceof T.SkinnedMesh) node.skeleton.update();
    });
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .001, 20);
    renderer = new T.WebGLRenderer({alpha:true, antialias:true});
    renderer.setSize(256, 256, false);
    const images: Record<string,string> = {};
    for (const item of items) {
      signal.throwIfAborted();
      const parts = slices(object3D, item, config);
      if (!parts.length || !frame(parts, camera, item.angle ?? .25)) continue;
      const ranges = parts.map(({mesh}) => ({ ...mesh.geometry.drawRange }));
      try {
        for (const {mesh, start, count} of parts) {
          mesh.layers.enable(0);
          mesh.geometry.setDrawRange(start, count);
        }
        renderer.render(scene, camera);
        images[item.id] = renderer.domElement.toDataURL();
      } finally {
        parts.forEach(({mesh}, i) => {
          mesh.layers.disableAll();
          mesh.geometry.setDrawRange(ranges[i]!.start, ranges[i]!.count);
        });
      }
    }
    return images;
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
    assembler.dispose();
  }
}

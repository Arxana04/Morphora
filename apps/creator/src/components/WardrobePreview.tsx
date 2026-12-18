import React from 'react';
import * as T from 'three';
import type { AssetMetadata } from '@character-studio/shared-types';
import { getCreatorRuntime } from '../runtime/runtimeBridge';

// One off-screen context for the entire picker. Only the resulting pixels
// survive a render, never a live character, skeleton or garment instance.
const size = 320;
const cache = new Map<string, HTMLCanvasElement>();
let renderer: T.WebGLRenderer | undefined;
let idle: number | undefined;
let pending = Promise.resolve();

async function renderItem(item: AssetMetadata) {
  const shared = item.shared!;
  if (shared.payload.kind !== 'mesh') throw Error('Expected wearable');
  const runtime = await getCreatorRuntime();
  const from = item.gender[0];
  const template = runtime.registry.getById(
    from === 'male' ? 'body_male_alex_v2' : 'body_female_anya_v2',
    '2.0.0',
  );
  if (!template) throw Error('Missing reference body');
  // Builder items acquire their own donor frame. Enabling legacy grouping
  // would fold the matching belt, wraps and pouches into the pants.
  const options =
    shared.payload.source === 'builder'
      ? { signal: undefined, legacy: false }
      : { signal: undefined, template, sourceBody: template, recipient: template.id };
  const asset = await runtime.loader.acquire(item, options);
  try {
    const scene = new T.Scene();
    const bounds = new T.Box3();
    const point = new T.Vector3();
    asset.scene.updateMatrixWorld(true);
    asset.scene.traverseVisible((node) => {
      if (!(node instanceof T.Mesh)) return;
      if (
        shared.payload.kind === 'mesh' &&
        shared.payload.source !== 'glb' &&
        node.userData.nativeId !== item.id
      )
        return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.some((m) => m.name === 'mat_body_skin')) return;
      // Display the independent rest mesh. Only indexed vertices contribute
      // to framing, even when a GLB shares buffers between primitives.
      const mesh = new T.Mesh(node.geometry, node.material);
      mesh.applyMatrix4(node.matrixWorld);
      const pos = node.geometry.getAttribute('position'),
        index = node.geometry.index;
      for (let k = 0; k < (index?.count ?? pos.count); k++)
        bounds.expandByPoint(
          point.fromBufferAttribute(pos, index?.getX(k) ?? k).applyMatrix4(node.matrixWorld),
        );
      scene.add(mesh);
    });
    if (bounds.isEmpty()) throw Error('No isolated mesh for ' + item.id);
    const center = bounds.getCenter(new T.Vector3()),
      extent = bounds.getSize(new T.Vector3());
    const half = Math.max(extent.x, extent.y) * 0.58;
    const camera = new T.OrthographicCamera(-half, half, half, -half, 0.001, 20);
    camera.position.copy(center);
    camera.position.z += extent.z + 2;
    const key = new T.DirectionalLight(0xfffaf4, 2.1);
    key.position.set(-3, 5, 6);
    scene.add(new T.HemisphereLight(0xffffff, 0xd8dbef, 1.85), key);
    if (!renderer) {
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setSize(size, size, false);
    }
    renderer.render(scene, camera);
    const image = document.createElement('canvas');
    image.width = image.height = size;
    image.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    return image;
  } finally {
    asset.release();
    window.clearTimeout(idle);
    idle = window.setTimeout(() => {
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = undefined;
    }, 15000);
  }
}

export function WardrobePreview({ item }: { item: AssetMetadata }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error'>('loading');
  React.useEffect(() => {
    const target = ref.current!;
    let active = true;
    const key = JSON.stringify([item.id, item.version, item.shared!.revision, item.modelUrl]);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        pending = pending
          .then(async () => {
            if (!active) return;
            let image = cache.get(key);
            if (!image) {
              await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
              if (!active) return;
              image = await renderItem(item);
              if (cache.size >= 48) cache.delete(cache.keys().next().value!);
              cache.set(key, image);
            }
            if (!active) return;
            target.getContext('2d')!.drawImage(image, 0, 0);
            setStatus('ready');
          })
          .catch(() => {
            if (active) setStatus('error');
          });
      },
      { rootMargin: '200px' },
    );
    observer.observe(target);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [item]);
  return (
    <span className="relative block aspect-square w-full bg-[#e6e6e9]">
      <canvas
        ref={ref}
        width={size}
        height={size}
        aria-hidden="true"
        data-preview={status}
        className="block w-full h-full drop-shadow-[0_3px_3px_rgba(0,0,0,0.23)]"
      />
      {status !== 'ready' && (
        <span className="absolute inset-0 grid place-items-center text-xs text-[#555563]">
          {status === 'loading' ? 'Loading…' : 'Preview unavailable'}
        </span>
      )}
    </span>
  );
}

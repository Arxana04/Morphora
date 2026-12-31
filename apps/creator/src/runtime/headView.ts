import * as T from 'three';

// Preview geometry lives outside the exported actor. Camera layers keep
// temporary visibility changes out of GLTFExporter.traverseVisible.
export function createHeadView(root: T.Object3D, parent: T.Object3D) {
  const layers = new Map<T.Mesh, number>();
  let skin: T.SkinnedMesh | undefined;
  const hair = new Set<T.Mesh>();
  root.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    layers.set(node, node.layers.mask);
    if (node instanceof T.SkinnedMesh && node.userData.head) skin = node;
    if (node.name.endsWith('_Hair') || node.userData.morphoraSlot === 'hair') hair.add(node);
    node.traverseAncestors((p) => {
      if (p.userData.morphoraSlot === 'hair') hair.add(node);
    });
  });
  let current = '',
    refresh: (() => void) | undefined,
    clear: (() => void) | undefined;
  const restore = () => {
    for (const [mesh, mask] of layers) mesh.layers.mask = mask;
    clear?.();
    clear = refresh = undefined;
  };
  function switchView(view: string) {
    restore();
    current = view;
    if (view === 'Hair hidden' || view === 'Clay')
      for (const m of hair) m.layers.disable(0);
    const mesh = skin;
    if (
      !mesh ||
      !['Head only', 'Landmarks', 'Neck seam', 'Skin weights'].includes(view)
    )
      return;
    const g = mesh.geometry;
    const ids: number[] = g.userData.headVertices;
    if (!ids || !g.index) return;
    const dots = view === 'Landmarks' || view === 'Neck seam';
    const vertices: number[] = dots
      ? view === 'Landmarks'
        ? Object.values(mesh.userData.head.landmarks)
        : mesh.userData.head.boundary
      : ids;
    const geo = new T.BufferGeometry();
    const pos = new T.BufferAttribute(new Float32Array(vertices.length * 3), 3);
    geo.setAttribute('position', pos);
    if (!dots) {
      for (const m of layers.keys()) m.layers.disable(0);
      const remap = new Map(ids.map((v, i) => [v, i]));
      const idx: number[] = [];
      for (let i = 0; i < g.index.count; i += 3) {
        const a = remap.get(g.index.getX(i)),
          b = remap.get(g.index.getX(i + 1)),
          c = remap.get(g.index.getX(i + 2));
        if (a !== undefined && b !== undefined && c !== undefined)
          idx.push(a, b, c);
      }
      geo.setIndex(idx);
      if (view === 'Skin weights') {
        const head = mesh.skeleton.bones.findIndex((b) => b.name === 'Head');
        const weights = g.getAttribute('skinWeight'),
          joints = g.getAttribute('skinIndex');
        geo.setAttribute(
          'color',
          new T.Float32BufferAttribute(
            ids.flatMap((v) => {
              let w = 0;
              for (let i = 0; i < 4; i++)
                if (joints.getComponent(v, i) === head)
                  w += weights.getComponent(v, i);
              return [w, 0.2, 1 - w];
            }),
            3,
          ),
        );
      }
    }
    const preview = dots
      ? new T.Points(
          geo,
          new T.PointsMaterial({
            size: 5,
            sizeAttenuation: false,
            depthTest: false,
            color: 0x52fff4,
          }),
        )
      : new T.Mesh(
          geo,
          new T.MeshStandardMaterial({
            color: 0xbbbacc,
            vertexColors: view === 'Skin weights',
          }),
        );
    preview.frustumCulled = false;
    preview.renderOrder = 999;
    parent.add(preview);
    const p = new T.Vector3(),
      matrix = new T.Matrix4();
    refresh = () => {
      root.updateWorldMatrix(true, true);
      matrix.copy(parent.matrixWorld).invert().multiply(mesh.matrixWorld);
      vertices.forEach((v, i) => {
        mesh.getVertexPosition(v, p).applyMatrix4(matrix);
        pos.setXYZ(i, p.x, p.y, p.z);
      });
      pos.needsUpdate = true;
      if (!dots) geo.computeVertexNormals();
    };
    clear = () => {
      preview.removeFromParent();
      geo.dispose();
      preview.material.dispose();
    };
  }
  return {
    inspect(view: string) {
      if (view !== current) switchView(view);
      refresh?.();
    },
    restore,
  };
}

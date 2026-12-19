import * as T from 'three';

// Seeds are in metres relative to eye level. Resolve once on the rest surface,
// then follow the selected geometry using its attribute correspondence.
export function bindFace(
  mesh: T.SkinnedMesh,
  ids: number[],
  base: Float32Array,
  fade: Float32Array,
  eye: number,
) {
  const anchors: Record<string, number> = {};
  const position = mesh.geometry.getAttribute('position');
  function anchor(key: string, x: number, y: number, z: number) {
    let distance = Infinity;
    ids.forEach((v, i) => {
      const d =
        (base[3 * i]! - x) ** 2 +
        (base[3 * i + 1]! - eye - y) ** 2 +
        (base[3 * i + 2]! - z) ** 2;
      if (d < distance) {
        distance = d;
        anchors[key] = v;
      }
    });
  }
  anchor('crown', 0, 0.14, 0);
  anchor('chin', 0, -0.11, 0.08);
  anchor('underChin', 0, -0.09, 0.05);
  anchor('forehead', 0, 0.05, 0.094);
  anchor('hairline', 0, 0.08, 0.08);
  anchor('rear', 0, 0.04, -0.11);
  anchor('nape', 0, -0.04, -0.08);
  anchor('noseRoot', 0, 0.005, 0.09);
  anchor('bridge', 0, -0.02, 0.1);
  anchor('noseTip', 0, -0.035, 0.115);
  anchor('noseBase', 0, -0.045, 0.09);
  anchor('mouth', 0, -0.06, 0.092);
  anchor('upperLip', 0, -0.055, 0.092);
  anchor('lowerLip', 0, -0.066, 0.092);
  for (const sign of [-1, 1]) {
    const side = sign > 0 ? 'Left' : 'Right';
    const add = (name: string, x: number, y: number, z: number) =>
      anchor(name + side, sign * x, y, z);
    add('eye', 0.034, 0, 0.091);
    add('inner', 0.014, -0.004, 0.09);
    add('outer', 0.056, 0.006, 0.076);
    add('upperLid', 0.034, 0.01, 0.088);
    add('lowerLid', 0.034, -0.01, 0.088);
    add('brow', 0.035, 0.024, 0.09);
    add('temple', 0.082, 0.025, 0.03);
    add('cheek', 0.061, -0.025, 0.068);
    add('jaw', 0.058, -0.065, 0.021);
    add('lipCorner', 0.019, -0.06, 0.083);
    add('nostril', 0.008, -0.041, 0.095);
    add('ear', 0.087, -0.02, 0);
    add('earTop', 0.086, 0.005, 0);
    add('lobe', 0.084, -0.047, 0);
  }
  const g = mesh.geometry;
  const targets = g.morphAttributes.position;
  if (!targets || !g.morphTargetsRelative) return anchors;
  const point = (key: string) =>
    new T.Vector3().fromBufferAttribute(position, anchors[key]!);
  const mouth = point('mouth'),
    jaw = point('jawLeft').lerp(point('jawRight'), 0.5);
  const brow = point('browLeft'),
    corner = point('lipCornerLeft');
  const names = [
    'smile',
    'frown',
    'jawOpen',
    'mouthClose',
    'browUp',
    'browDown',
    'visemeO',
    'visemeM',
  ];
  const streams = names.map(
    () => new T.BufferAttribute(new Float32Array(position.count * 3), 3),
  );
  ids.forEach((v, i) => {
    const p = new T.Vector3().fromBufferAttribute(position, v);
    const x = Math.abs(p.x),
      y = p.y - mouth.y;
    const weight = fade[i]! * T.MathUtils.smoothstep(p.z, 0.02, 0.065);
    const region = (dx: number, dy: number) =>
      weight * Math.exp(-dx * dx - dy * dy);
    const lip = region(x / 0.029, y / 0.015),
      edge = region((x - corner.x) / 0.014, y / 0.017) * Math.min(1, x / 0.015);
    const arch = region((x - brow.x) / 0.03, (p.y - brow.y) / 0.011);
    const hinge = p
      .clone()
      .sub(jaw)
      .applyAxisAngle(new T.Vector3(1, 0, 0), 0.15)
      .add(jaw)
      .sub(p)
      .multiplyScalar(weight * (1 - T.MathUtils.smoothstep(y, -0.009, 0.011)));
    streams[0]!.setXYZ(v, p.x * 0.12 * edge, 0.005 * edge, 0);
    streams[1]!.setY(v, -0.004 * edge);
    streams[2]!.setXYZ(v, hinge.x, hinge.y, hinge.z);
    streams[3]!.setY(v, -hinge.y * lip);
    streams[4]!.setY(v, 0.005 * arch);
    streams[5]!.setY(v, -0.003 * arch);
    streams[6]!.setXYZ(v, -0.24 * p.x * lip, 0.45 * y * lip, 0.004 * lip);
    streams[7]!.setY(v, -0.35 * y * lip);
  });
  streams.forEach((stream, i) => {
    const key = names[i]!;
    if (mesh.morphTargetDictionary?.[key] !== undefined) return;
    stream.name = key;
    mesh.morphTargetDictionary![key] = targets.length;
    mesh.morphTargetInfluences!.push(0);
    targets.push(stream);
    for (const group of [g.morphAttributes.normal, g.morphAttributes.color]) {
      if (group?.length)
        group.push(
          new T.BufferAttribute(
            new Float32Array(position.count * group[0]!.itemSize),
            group[0]!.itemSize,
          ),
        );
    }
  });
  return anchors;
}

import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, LinearFilter, Mesh, MeshStandardMaterial,
  MirroredRepeatWrapping, RepeatWrapping, SRGBColorSpace,
  type InterleavedBufferAttribute, type Object3D, type Texture,
} from 'three';

type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** Expand attributes and all relative morphs together. A change in vertex order must
 * never change which point follows which joint or expression. */
export function remapGeometry(source: BufferGeometry, vertices: number[], triangles: number[]) {
  const geometry = new BufferGeometry();
  function copy(a: Attribute) {
    const ArrayType = a.array.constructor as { new (length: number): typeof a.array };
    const result = new BufferAttribute(new ArrayType(vertices.length * a.itemSize), a.itemSize, a.normalized);
    result.name = a.name;
    for (let i = 0; i < vertices.length; i++) {
      for (let c = 0; c < a.itemSize; c++) result.setComponent(i, c, a.getComponent(vertices[i]!, c));
    }
    return result;
  }
  for (const [name, a] of Object.entries(source.attributes)) geometry.setAttribute(name, copy(a));
  for (const [name, list] of Object.entries(source.morphAttributes)) {
    geometry.morphAttributes[name as 'position'] = list!.map(copy);
  }
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  geometry.setIndex(triangles);
  return geometry;
}

function pixels(map: Texture) {
  const canvas = document.createElement('canvas');
  const image = map.image as CanvasImageSource & { width: number; height: number };
  canvas.width = image.width; canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  if (map.flipY) { ctx.translate(0, canvas.height); ctx.scale(1, -1); }
  ctx.drawImage(image, 0, 0);
  const { width, height } = canvas, data = ctx.getImageData(0, 0, width, height).data;
  const srgb = map.colorSpace === SRGBColorSpace;
  const linear = Float32Array.from({ length: 256 }, (_, i) => srgb ? new Color(i/255,0,0).convertSRGBToLinear().r : i / 255);
  function at(i: number, n: number, wrap: number) {
    if (wrap === RepeatWrapping) return (i % n + n) % n;
    if (wrap === MirroredRepeatWrapping) { const x = (i % (2*n) + 2*n) % (2*n); return x < n ? x : 2*n - 1 - x; }
    return Math.min(n - 1, Math.max(0, i));
  }
  return { canvas, width, height, sample(u: number, v: number, target: Color) {
    const x = u * width - 0.5, y = v * height - 0.5;
    const left = Math.floor(x), top = Math.floor(y), s = x - left, t = y - top;
    const a = at(left, width, map.wrapS), b = at(left + 1, width, map.wrapS);
    const c = at(top, height, map.wrapT) * width, d = at(top + 1, height, map.wrapT) * width;
    const channel = (k: number) => {
      const value = (p: number) => k === 3 ? data[4*p+3]! / 255 : linear[data[4*p+k]!]!;
      return (1-t)*((1-s)*value(a+c) + s*value(b+c)) + t*((1-s)*value(a+d) + s*value(b+d));
    };
    target.r *= channel(0); target.g *= channel(1); target.b *= channel(2);
    return channel(3);
  } };
}

/** MToon readers can ignore COLOR_0. Preserve the full portrait texture for white
 * vertices. Only faces using vertex paint need new UV islands. A one-pixel gutter
 * prevents bleeding at the seams. Texture and vertex paint multiply in linear space. */
export function prepareToonColors(root: Object3D) {
  const releases: (() => void)[] = [];
  const dispose = () => releases.forEach((fn) => fn());
  let budget = 32 * 1024 * 1024;
  try {
    root.traverseVisible((mesh) => {
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
      const original: BufferGeometry = mesh.geometry, paint = original.getAttribute('color');
      const { map, normalMap, alphaMap } = mesh.material;
      if (!paint || !mesh.material.vertexColors || normalMap || alphaMap || original.groups.length > 1) return;
      const tex = original.getAttribute(map?.channel ? 'uv' + map.channel : 'uv');
      if (map && (!tex || !map.image || Math.max(map.width, map.height) > 4096 ||
        map.rotation || map.offset.lengthSq() || map.repeat.x !== 1 || map.repeat.y !== 1)) return;
      const count = original.index?.count ?? paint.count;
      if (count % 3 || !count || count > 750000) return;
      const index = (i: number) => original.index?.getX(i) ?? i;
      const white = (i: number) => paint.getX(i) === 1 && paint.getY(i) === 1 && paint.getZ(i) === 1 &&
        (paint.itemSize < 4 || paint.getW(i) === 1);
      const painted = new Uint8Array(count / 3);
      let tiles = 0;
      for (let i = 0; i < count; i += 3) {
        if (map && white(index(i)) && white(index(i+1)) && white(index(i+2))) continue;
        painted[i / 3] = 1; tiles++;
      }
      if (!tiles) { original.deleteAttribute('color'); mesh.material.vertexColors = false; return; }
      const keep = tiles * 3 < count ? paint.count : 0;
      const attributes = [...Object.values(original.attributes), ...Object.values(original.morphAttributes).flat()];
      const cost = (keep + tiles * 3) * attributes.reduce((total, a) => total + (a?.itemSize ?? 0) * 4, 0);
      const tile = map ? 16 : 8, cols = Math.max(Math.ceil(Math.sqrt(tiles)), keep ? Math.ceil(map!.width/tile) : 0);
      const height = keep ? map!.height : 0, w = cols * tile, h = height + Math.ceil(tiles / cols) * tile;
      if (cost > budget || w > 4096 || h > 4096) return;
      budget -= cost;
      const source = map && pixels(map);
      const vertices = Array.from({ length: keep }, (_, i) => i), triangles: number[] = [], uv = new Float32Array(2*(keep+3*tiles));
      for (let i = 0; i < keep; i++) {
        uv[2*i] = tex.getX(i) * map!.width / w;
        uv[2*i+1] = tex.getY(i) * height / h;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d')!, image = ctx.createImageData(w,h-height);
      if (keep && source) ctx.drawImage(source.canvas,0,0);
      const color = new Color();
      let slot = 0;
      for (let i = 0; i < count; i += 3) {
        const a = index(i), b = index(i+1), c = index(i+2);
        if (!painted[i/3]) { triangles.push(a,b,c); continue; }
        const x = (slot % cols) * tile, y = Math.floor(slot++ / cols) * tile;
        const start = vertices.length;
        vertices.push(a,b,c); triangles.push(start,start+1,start+2);
        for (let j = 0; j < 3; j++) {
          uv[(start+j)*2] = (x + (j === 1 ? tile - 1.5 : 1.5)) / w;
          uv[(start+j)*2+1] = (height + y + (j === 2 ? tile - 1.5 : 1.5)) / h;
        }
        for (let row = 0; row < tile; row++) for (let col = 0; col < tile; col++) {
          const u = (col - 1) / (tile - 3), v = (row - 1) / (tile - 3);
          const mix = (attr: Attribute, k: number) => attr.getComponent(a,k)*(1-u-v) + attr.getComponent(b,k)*u + attr.getComponent(c,k)*v;
          const at = 4 * ((y+row)*w + x + col);
          color.setRGB(mix(paint,0),mix(paint,1),mix(paint,2));
          const alpha = source ? source.sample(mix(tex,0),mix(tex,1),color) : 1;
          color.convertLinearToSRGB();
          image.data[at] = color.r*255; image.data[at+1] = color.g*255; image.data[at+2] = color.b*255;
          image.data[at+3] = 255*alpha*(paint.itemSize === 4 ? mix(paint,3) : 1);
        }
      }
      ctx.putImageData(image,0,height);
      const geo = remapGeometry(original, vertices, triangles);
      geo.setAttribute('uv', new BufferAttribute(uv,2));
      geo.deleteAttribute('color');
      if (map?.channel) geo.deleteAttribute('uv' + map.channel);
      const mat = mesh.material.clone(), texture = new CanvasTexture(canvas);
      texture.flipY = false; texture.colorSpace = SRGBColorSpace;
      texture.minFilter = LinearFilter; texture.generateMipmaps = false;
      mat.vertexColors = false; mat.map = texture;
      mesh.material = mat; mesh.geometry = geo;
      releases.push(() => { geo.dispose(); mat.dispose(); texture.dispose(); canvas.width = canvas.height = 1; });
    });
    return dispose;
  } catch (e) { dispose(); throw e; }
}

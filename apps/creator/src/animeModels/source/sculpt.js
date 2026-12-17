import * as T from 'three'

export const tau = 2 * Math.PI
export const point = (p) => new T.Vector3(...p)
export const sides = [-1, 1]
export function joint(parent, x = 0, y = 0, z = 0, name = '') {
  const obj = new T.Group()
  obj.name = name
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}

// A rigid batch per animated joint. Details share vertex colours and do not
// cost a separate draw for each strand, finger or stitch.
export function studio(compact = false, omitSkin) {
  const cloth = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  cloth.userData.chakra = { value: 0 }
  cloth.userData.moisture = { value: new T.Vector3() }
  cloth.onBeforeCompile = (s) => {
    s.uniforms.moisture = cloth.userData.moisture
    s.uniforms.chakra = cloth.userData.chakra
    s.vertexShader =
      'varying float altitude; varying vec3 garmentPoint;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngarmentPoint=position;altitude=(modelMatrix*vec4(position,1.)).y;',
      )
    s.fragmentShader =
      'uniform vec3 moisture; varying float altitude; uniform float chakra; varying vec3 garmentPoint;\n' +
      s.fragmentShader
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    vec3 V=normalize(vViewPosition);
    float key=dot(normal,normalize(vec3(-.36,.66,.85)));
    float rim=pow(1.-max(0.,dot(normal,V)),3.);
    float ramp=.62+.18*smoothstep(-.17,-.1,key)+.21*smoothstep(.35,.5,key);
    float ambient=clamp(dot(outgoingLight,vec3(.27,.65,.08))/(dot(diffuseColor.rgb,vec3(.27,.65,.08))+.001),.1,1.);
    outgoingLight=.32*outgoingLight+diffuseColor.rgb*ramp*(.46+.3*ambient);
    outgoingLight+=rim*vec3(.072,.085,.105)*(.24+.76*max(0.,normal.y));
    float edge=abs(dot(normal,V));
    outgoingLight*=.49+.51*smoothstep(.015,.175,edge);
    vec2 thread=(garmentPoint.xy+garmentPoint.zz*vec2(.58,-.69))*310.;
    float weave=1.-smoothstep(.22,.6,length(fwidth(thread)));
    outgoingLight*=1.+weave*.047*cos(thread.x*6.283)*sin(thread.y*6.283);
    if(moisture.y>.001) {
      vec2 fibre=garmentPoint.xy+garmentPoint.zz*vec2(.31,.59);
      float edgeWet=moisture.x+.02*sin(fibre.x*87.)+.009*sin(fibre.x*153.);
      float wet=moisture.y*(1.-smoothstep(edgeWet-.16,edgeWet+.04,altitude));
      vec2 drop=fract(fibre*vec2(97.,34.)+vec2(0.,moisture.z))-.5;
      float beads=(1.-smoothstep(.025,.135,length(drop)))*weave;
      float sheen=pow(max(0.,dot(normal,normalize(V+vec3(.17,.79,.53)))),24.);
      outgoingLight*=1.-wet*vec3(.58,.5,.42);
      outgoingLight+=wet*vec3(.39,.59,.72)*(.71*sheen+.27*rim+beads);
    }
    if(chakra>.5){
      vec3 c=diffuseColor.rgb;
      float ink=1.-smoothstep(.03,.122,max(c.r,max(c.g,c.b)));
      ink=max(ink,1.-smoothstep(.026,.086,c.g+.12*c.r));
      vec3 fire=mix(vec3(1.34,.29,.012),vec3(1.52,.865,.152),smoothstep(.02,.68,edge));
      vec3 radiance=fire*(.74+.34*key)+.11*c;
      if(c.r>.85 && c.b>.19)radiance=mix(outgoingLight,radiance,.45);
      outgoingLight=mix(radiance,vec3(.047,.012,.004),ink);
    }
    #include <opaque_fragment>
  `,
    )
  }
  const batches = new Map()
  function add(parent, tint, g, shade) {
    // Native bodies already supply the exposed neck, limbs, hands and toes.
    if (omitSkin !== undefined && tint === omitSkin) {
      g.dispose()
      return
    }
    let batch = batches.get(parent)
    if (!batch) {
      batch = { positions: [], normals: [], colors: [], indices: [] }
      batches.set(parent, batch)
    }
    const { positions, normals, colors, indices } = batch
    const start = positions.length / 3
    const c = new T.Color(tint)
    if (!g.attributes.normal) g.computeVertexNormals()
    const { position: p, normal: n } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const k = shade ? shade(i, p.getX(i), p.getY(i), p.getZ(i)) : 1
      positions.push(p.getX(i), p.getY(i), p.getZ(i))
      normals.push(n.getX(i), n.getY(i), n.getZ(i))
      colors.push(c.r * k, c.g * k, c.b * k)
    }
    if (g.index) for (const i of g.index.array) indices.push(start + i)
    else for (let i = 0; i < p.count; i++) indices.push(start + i)
    g.dispose()
  }
  function bake() {
    for (const [parent, { positions, normals, colors, indices }] of batches) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      g.setIndex(indices)
      const m = new T.Mesh(g, cloth)
      m.name = 'garment'
      m.receiveShadow = true
      parent.add(m)
    }
    batches.clear()
  }
  function ball(parent, tint, x, y, z, w, h, d, rz = 0, rx = 0, ry = 0) {
    add(
      parent,
      tint,
      new T.SphereGeometry(1, compact ? 10 : 20, compact ? 7 : 12)
        .scale(w, h, d)
        .rotateX(rx)
        .rotateZ(rz)
        .rotateY(ry)
        .translate(x, y, z),
    )
  }
  function seam(parent, tint, pts, r = 0.002, closed = false) {
    const path = new T.CatmullRomCurve3(pts.map(point), closed)
    add(parent, tint, new T.TubeGeometry(path, pts.length === 2 ? 1 : pts.length * 3, r, 7, closed))
  }
  function panel(parent, tint, cols, rows, sample, shade) {
    const p = [],
      ids = []
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const k = p.length / 3
        p.push(...sample(i / cols, j / rows, i, j))
        if (i && j) ids.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setIndex(ids)
    add(parent, tint, g, shade)
  }
  function rings(parent, tint, levels, fold = 0, angle = 0, span = tau) {
    panel(
      parent,
      tint,
      compact ? 18 : 40,
      levels.length - 1,
      (u, v, i, j) => {
        const [y, w, d = w, z = 0, x = 0] = levels[j]
        const a = angle + span * u
        const f = 1 + fold * (0.7 * Math.cos(a * 9 + y * 15) + 0.39 * Math.sin(a * 14 - y * 18))
        return [x + w * Math.sin(a) * f, y, z + d * Math.cos(a) * f]
      },
      fold ? (i, x, y, z) => 0.95 + 0.06 * Math.cos(Math.atan2(x, z) * 9 + y * 15) : null,
    )
  }
  // Quadratic tapered locks, with curved flutes and a darker root.
  function lock(parent, tint, a, b, c, width, depth = width * 0.54, axis = [1, 0, 0]) {
    const start = point(a),
      mid = point(b),
      end = point(c)
    const path = new T.QuadraticBezierCurve3(start, mid, end)
    const U = point(axis)
    const centers = []
    for (let j = 0; j <= 9; j++) {
      const t = j / 9,
        D = path.getTangent(t),
        B = new T.Vector3().crossVectors(D, U).normalize()
      centers.push([path.getPoint(t), new T.Vector3().crossVectors(B, D), B])
    }
    panel(
      parent,
      tint,
      12,
      9,
      (u, t, i, j) => {
        const [p, X, Z] = centers[j],
          r = Math.max(0.002, (1 - t ** 1.65) * (0.84 + 0.28 * Math.sin(t * 3)))
        return p
          .clone()
          .addScaledVector(X, r * width * Math.sin(tau * u))
          .addScaledVector(Z, r * depth * Math.cos(tau * u))
          .toArray()
      },
      (i) => {
        const j = Math.floor(i / 13),
          k = i % 13
        return (
          (0.61 + 0.41 * Math.sin(j * 0.29)) *
          (k === 2 || k === 8 ? 0.71 : k === 0 || k === 6 ? 1.13 : 1)
        )
      },
    )
  }
  function patch(parent, tint, points, place) {
    const loop = points.map(([x, y]) => new T.Vector2(x, y))
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        points.flatMap(([x, y]) => place(x, y)),
        3,
      ),
    )
    g.setIndex(T.ShapeUtils.triangulateShape(loop, []).flat())
    add(parent, tint, g)
  }
  return { add, ball, seam, rings, lock, panel, patch, bake }
}

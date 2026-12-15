// Lengths in Alex's bind-space metres, colours in linear RGB.
const ivory = [0.91, 0.776, 0.62],
  piping = [0.34, 0.245, 0.18],
  green = [0.018, 0.052, 0.036];
const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const bell = (u) => Math.exp(-u * u);

export function tailorAcademyShirt({
  points,
  neighbors,
  indices,
  colors,
  torso,
  sleeves,
  sleeve,
  neck,
  vertex,
  bridge,
  white,
}) {
  function paint(id, rgb, shade = 1) {
    for (let k = 0; k < 3; k++) colors[4 * id + k] = rgb[k] * shade;
    return id;
  }
  white = [0.886, 0.871, 0.99];
  const add = (p, rgb, shade) => paint(vertex(...p), rgb, shade);
  points.forEach((_, i) => paint(i, ivory, colors[4 * i] / white[0]));

  // Set the vest opening on the bind pose. Diffuse its displacement into
  // the two adjacent panels while pinning the neckline and lower torso.
  const pinned = new Set([...neck, ...torso[7]]);
  let delta = points.map(()=>[0,0,0]);
  for(const rows of sleeves) {
    const side=Math.sign(points[rows[0][0]][0]);
    rows[0].forEach((id,k)=>{
      const a=2*Math.PI*k/rows[0].length;
      const c=-Math.cos(a), s=side*Math.sin(a);
      const edge=[side*( .108+.027*c*c+.003*c),1.314+.09*c,.079*s-.003];
      delta[id]=edge.map((v,j)=>v-points[id][j]);
      pinned.add(id);
    });
  }
  for(let pass=0;pass<36;pass++){
    delta=delta.map((d,id)=>{
      if(pinned.has(id)||sleeve.has(id)||points[id][1]<1.16) return d;
      const adj=[...neighbors[id]].filter(i=>!sleeve.has(i));
      return d.map((_,j)=>adj.reduce((sum,n)=>sum+delta[n][j],0)/adj.length);
    });
  }
  points.forEach((p,i)=>p.forEach((_,j)=>p[j]+=delta[i][j]));
  // Refine the torso between the original boundary loops. Keep the armholes welded.
  const n = torso[0].length;
  indices.splice(0, (torso.length - 1) * n * 6);
  const baseCount = points.length;
  let prev;
  for (let r = 0; r < torso.length; r++) {
    const count = r < 2 ? 1 : 7;
    for (let j = 1; j <= count; j++) {
      const row = torso[r].map((id, k) =>
        j === count ? id : vertex(...lerp(points[torso[r - 1][k]], points[id], j / count)),
      );
      if (prev) bridge(prev, row);
      prev = row;
    }
  }
  // Diagonal tension lines and short compression folds above the waistband.
  function drape([x, y, z]) {
    const front = z > 0;
    const u = front ? x : -x;
    const ridge = (line, center, length, width) => {
      const d = (y - line) / width;
      return bell((u - center) / length) * (bell(d) - 0.6 * bell(d - 1.36));
    };
    const hFront =
      0.011 * ridge(1.073 + 0.59 * u + 1.32 * u * u, 0.018, 0.106, 0.017) +
      0.009 * ridge(1.069 - 0.31 * u - 1.26 * u * u, -0.091, 0.054, 0.011) +
      0.008 * ridge(1.029 + 0.3 * u + 0.4 * u * u, 0.099, 0.049, 0.011) +
      0.008 * ridge(1.114 - 0.54 * u + 5.9 * u * u, -0.052, 0.054, 0.023) +
      0.005 * ridge(1.148 - 1.03 * u + 4.3 * u * u, -0.073, 0.048, 0.024) +
      0.004 * ridge(1.093 + 1.12 * u + 4 * u * u, 0.084, 0.046, 0.025);
    const hBack =
      0.008 * ridge(1.063 + 0.51 * u + 1.25 * u * u, 0.034, 0.094, 0.016) +
      0.006 * ridge(1.072 - 0.28 * u - 1.7 * u * u, -0.086, 0.05, 0.011) +
      0.005 * ridge(1.044 + 0.24 * u, 0.09, 0.043, 0.011);
    let h = front ? hFront : hBack;
    h *= Math.min(1, Math.max(0, (y - 1.027) / 0.02), Math.max(0, (1.267 - y) / 0.04));
    const gather = 0.01 * bell((y - 1.052) / 0.021) - 0.004 * bell((y - 1.027) / 0.009);
    const scale = 1 + (h + gather) / 0.13;
    return [
      [x * scale, y, z * scale],
      0.97 +
        11 * h -
        0.13 * bell((y - 1.054 - 0.6 * u - 1.32 * u * u) / 0.013) * bell((u - 0.025) / 0.095) -
        0.16 * bell((y - 1.026) / 0.007),
    ];
  }
  for (const row of torso)
    for (const id of row) {
      const [p, s] = drape(points[id]);
      points[id] = p;
      paint(id, ivory, s);
    }
  // Intermediate rings were appended after the base pattern.

  for (let id = baseCount; id < points.length; id++) {
    const [p, s] = drape(points[id]);
    points[id] = p;
    paint(id, ivory, s);
  }

  // Checked knit welt. Paired fine vertical threads and two green bands.
  prev = null;
  for (const [dy, col] of [
    [0, piping],
    [0.002, ivory],
    [0.007, ivory],
    [0.008, green],
    [0.011, green],
    [0.012, ivory],
    [0.022, ivory],
    [0.023, green],
    [0.026, green],
    [0.027, ivory],
    [0.033, ivory],
    [0.035, piping],
  ]) {
    const row = [];
    for (let i = 0; i < 32; i++) {
      for (const t of [0, 0.07, 0.12, 0.18, 0.24, 0.5]) {
        const a = ((i + t) * Math.PI) / 16,
          c = Math.cos(a);
        const thread = t === 0.07 || t === 0.18;
        row.push(
          add(
            [
              (0.152 - 0.095 * dy) * c,
              0.985 + dy + 0.008 * c * c,
              -0.002 + (0.114 - 0.08 * dy) * Math.sin(a),
            ],
            thread && col === ivory ? piping : col,
          ),
        );
      }
    }
    if (prev) bridge(prev, row);
    prev = row;
  }

  for (const p of points) if (p[1] < 1.27) p[0] *= 1 - 0.066 * Math.min(1, (1.27 - p[1]) / 0.14);
  for (const rows of sleeves) {
    const side = Math.sign(points[rows[0][0]][0]);
    // Curve the armhole down around the shoulder and flare to a cut cuff.
    for (let k = 0; k < rows[0].length; k++) {
      const a = (2 * Math.PI * k) / rows[0].length;
      const c = -Math.cos(a),
        w = (1 + c) / 2,
        s = Math.sin(a) * side;
      const root = points[rows[0][k]];
      const cap = [side*( .125+.019*c+.017*c*c+.007*(1-w)**5),1.309+.075*c,.061*s-.003];
      const cuff = [side*(.181+.0515*c),1.199+.021*c+.013*s,.063*s];
      for (const [r,row] of rows.entries()){
        const id=row[k];
        if(r<=3){
          const t=r/3;
          const p=lerp(root,cap,t);
          p[0]+=side*.001*Math.sin(Math.PI*t);
          p[2]+=.002*s*Math.sin(Math.PI*t);
          p[1]+=.001*c*Math.sin(Math.PI*t);
          points[id]=p;
          paint(id,r===3?piping:ivory,.84+.16*w);
          continue;
        }
        // A rounded shoulder cap settles into a gently flared straight sleeve.
        const control=[side*(.160+.038*c),1.263+.05*c+.007*s,.057*s-.002];
        const t=Math.min(1,(r-3)/13);
        const p=lerp(lerp(cap,control,t),lerp(control,cuff,t),t);
        const crease=bell((c-.08)/.18)*bell((t-.32)/.36);
        p[2]-=.002*s*crease;
        p[0]+=side*.001*w*Math.sin(2*Math.PI*t);
        if(r>16){
          p[0]-=side*(r===17?.0015:.0035)*c;
          p[1]+=r===17?-.00035:.0012;
          p[2]-=(r===17?.0015:.0035)*s;
        }
        points[id]=p;
        const shade=.70+.30*w-.16*crease;
        paint(id,white,r===17?.82:r===18?.52:shade*(r===4?.86:r===14?.75:1));
      }
    }
    // Narrow cross threads around the vest armhole. Retain the original
    // boundary vertices at the shoulder and at the white sleeve seam.
    let last;
    for (const r of [0, 0.07, 0.13, 1, 2, 3]) {
      const row = [];
      const band = Number.isInteger(r)
        ? rows[r]
        : rows[0].map((id, k) => {
            const v = add(lerp(points[id], points[rows[1][k]], r), r === 0.07 ? piping : ivory);
            sleeve.set(v, r / 16);
            return v;
          });
      band.forEach((id, k) => {
        const next = band[(k + 1) % band.length];
        row.push(id);
        for (const t of [0.22, 0.38, 0.5, 0.62, 0.78]) {
          const thread = (t === 0.38 || t === 0.62) && k % 2 === 0;
          const v = add(
            lerp(points[id], points[next], t),
            thread ? lerp(piping,ivory,.18) : r === 3 || r === 0.07 ? piping : ivory,
          );
          sleeve.set(v, r / 16);
          row.push(v);
        }
      });
      if (last) bridge(last, row);
      last = row;
    }
  }

  // Concentrate three loops at the cuff seam to retain a crisp stitched line.
  for (const rows of sleeves) {
    rows[16].forEach((id, k) => {
      const cuff = points[id],
        upper = points[rows[12][k]];
      for (const [r, t] of [
        [13, 0.48],
        [14, 0.445],
        [15, 0.41],
      ]) {
        points[rows[r][k]] = lerp(cuff, upper, t);
        sleeve.set(rows[r][k], 1-t/4);
      }
    });
  }
  // Turn the cuff back along the same taper, preserving arm weights on both walls.
  for(const rows of sleeves){
    const side=Math.sign(points[rows[0][0]][0]);
    let last=rows[18];
    for(let r=15;r>=4;r--){
      const inside=rows[r].map((id,k)=>{
        const a=2*Math.PI*k/rows[r].length;
        const [x,y,z]=points[id];
        const v=add([x+side*.003*Math.cos(a),y,z-side*.003*Math.sin(a)],white,.115+.24*(r-4)/11);
        sleeve.set(v,sleeve.get(id));
        return v;
      });
      bridge(last,inside);
      last=inside;
    }
  }
  // Extend the white collar stand from the original neckline.
  const collarHeight = (a) =>
    1.462 - 0.044 * Math.max(0, Math.sin(a)) ** 2 + 0.016 * Math.max(0, -Math.sin(a));
  const stand = neck.flatMap((id, k) => [
    id,
    ...[0.25, 0.5, 0.75].map((t) =>
      add(lerp(points[id], points[neck[(k + 1) % neck.length]], t), white, 0.78),
    ),
  ]);
  prev = stand;
  for (const t of [0.04, 0.5, 0.96, 1]) {
    const row = stand.map((id, k) => {
      const a = (k * 2 * Math.PI) / stand.length;
      return add(
        lerp(points[id], [0.062 * Math.cos(a), collarHeight(a), -0.007 + 0.061 * Math.sin(a)], t),
        white,
        t === 0.04 ? 0.72 : 1,
      );
    });
    bridge(prev, row);
    prev = row;
  }
  // Roll the top edge inward and shade the inside of the shirt stand.
  for (const [inset, drop, shade] of [
    [0.002, 0, 1],
    [0.003, 0.002, 0.75],
    [0.004, 0.031, 0.48],
    [0.004, 0.062, 0.31],
  ]) {
    const row = stand.map((id, k) => {
      const a = (2 * Math.PI * k) / stand.length;
      return add(
        [(0.062 - inset) * Math.cos(a), collarHeight(a) - drop, -0.007 + (0.061 - inset) * Math.sin(a)],
        white,
        shade,
      );
    });
    bridge(prev, row);
    prev = row;
  }
  // Continue the ribbing across the nape.
  patch(72, 6, (u, v, i, j) => {
    const a = Math.PI * (1 + u);
    const x = (0.078 + 0.008 * v) * Math.cos(a);
    const y = 1.43 - 0.015 * v - 0.005 * Math.sin(a) ** 2;
    const z = -0.006 + (0.068 + 0.007 * v) * Math.sin(a);
    return add([x, y, z], j === 6 || i % 8 === 0 ? piping : ivory);
  });
  // The placket sits behind the raised V binding. Sample the actual chest
  // triangles so the layers share the curvature of the underlying garment.
  const chest = [];
  for (let i = 0; i < indices.length; i += 3) {
    const tri = indices.slice(i, i + 3).map((id) => points[id]);
    if (tri.every((p) => p[2] > -0.01 && p[1] > 1.215)) chest.push(tri);
  }
  function surface(x, y) {
    let z = 0;
    for (const [[a, b, c], [d, e, f], [g, h, i]] of chest) {
      const det = (e - h) * (a - g) + (g - d) * (b - h);
      if (!det) continue;
      const u = ((e - h) * (x - g) + (g - d) * (y - h)) / det;
      const v = ((h - b) * (x - g) + (a - g) * (y - h)) / det;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001)
        z = Math.max(z, u * c + v * f + (1 - u - v) * i);
    }
    return z;
  }
  function patch(cols, rows, fn) {
    let last;
    for (let j = 0; j <= rows; j++) {
      const row = Array.from({ length: cols + 1 }, (_, i) => fn(i / cols, j / rows, i, j));
      if (last) bridge(last, row, false);
      last = row;
    }
  }
  patch(24, 28, (u, v) => {
    const x = (2 * u - 1) * (0.003 + 0.076 * v),
      y = 1.298 + 0.119 * v;
    return add([x, y, surface(x, y) + 0.003], white, 0.88);
  });
  // Faceted silk tie and tapered knot.
  const tie = [
    [1.303, 0.003],
    [1.326, 0.018],
    [1.35, 0.014],
    [1.351, 0.014],
    [1.353, 0.014],
    [1.354, 0.014],
    [1.373, 0.011],
    [1.378, 0.012],
    [1.38, 0.014],
    [1.382, 0.014],
    [1.384, 0.014],
    [1.404, 0.022],
    [1.412, 0.018],
  ];
  patch(10, tie.length - 1, (u, v, i, j) => {
    const [y, w] = tie[j],
      x = (2 * u - 1) * w;
    return add(
      [x, y, surface(x, y) + 0.006 + 0.007 * Math.sin(Math.PI * u)],
      [3, 4, 8, 9].includes(j) ? [0.48, 0.55, 0.5] : green,
      0.7 + 0.6 * Math.sin(Math.PI * u),
    );
  });
  for (const side of [-1, 1]) {
    patch(8, 64, (u, v, i, j) => {
      const x = side * (0.077 + 0.022 * u) * v,
        y = mix(1.307 - 0.037 * u, 1.421 - 0.007 * u, v);
      const edge = i === 0 || i === 8;
      return add(
        [x, y, surface(x, y) + (edge ? 0.001 : 0.008) + 0.003 * Math.sin(Math.PI * u)],
        edge || j % 10 === 2 || j % 10 === 4 ? piping : ivory,
      );
    });
    // Pointed fold-over collar leaves, with a curved roll at the neck.
    patch(16, 12, (u, v, i, j) => {
      const a = (u * Math.PI) / 2;
      const low = lerp([0.009, 1.412, 0.09], [0.055, 1.365, 0.085], u);
      const high = [0.062 * Math.sin(a), 1.418 + 0.044 * Math.sin(a) ** 2, -0.007 + 0.061 * Math.cos(a)];
      const [x, y, z] = lerp(low, high, v);
      const roll = 0.009 * Math.sin(Math.PI * v);
      return add(
        [side * (x + roll * u), y, Math.max(surface(x, y) + 0.011 * (1 - v), z + roll)],
        white,
        j === 0 || i === 16 ? 0.7 : 1.04,
      );
    });
  }

  // Bare upper arms extend to the deltoid on Alex. Let the fabric rest over
  // them when equipped, while keeping the relaxed drape on the hanger.
  const armFit=new Float32Array(points.length*3);
  for(const [id,t] of sleeve){
    const [x]=points[id];
    const across=Math.max(0,Math.min(1,(Math.abs(x)-.137)/.065));
    const along=Math.max(0,(16*t-3)/13);
    const lift=.013*along+.013*Math.sin(Math.PI*along);
    armFit[id*3]=Math.sign(x)*lift*across;
  }
  return {armFit};
}

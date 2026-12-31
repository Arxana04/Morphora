import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function hexToLinearRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
  return srgb.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
}

/**
 * Regional ink profile & exclusion rules (universal across all Morphora characters).
 * Returns null to exclude eyes/irises/lenses/transparent materials from outline hulls.
 */
function inkProfileForMaterial(mat) {
  const name = mat?.name || '';
  if (mat?.alphaMode === 'BLEND') return null;
  if (/eye|iris|pupil|lash|brow|lens|glass|highlight|glint|blush|decal/i.test(name)) return null;
  if (/hair/i.test(name)) return { hex: '#140e1c', thicknessM: 0.0022 };
  if (/skin|body|face/i.test(name)) return { hex: '#3d1e28', thicknessM: 0.0014 };
  if (/metal|hardware|buckle|button|zip|wrench/i.test(name)) return { hex: '#181422', thicknessM: 0.0015 };
  return { hex: '#1a1524', thicknessM: 0.0026 };
}

/**
 * Converts a GLB into a self-contained Morphora Studio Fidelity GLB:
 *  - Enables KHR_materials_unlit on base opaque artistic materials so anime colors,
 *    vertex gradients, facial artwork and textures render crisply in ANY glTF viewer
 *    without depending on viewer lighting or Morphora Runtime.
 *  - Appends portable inverted-hull backface _StudioInk outline primitives with full
 *    skeletal bindings (JOINTS_0, WEIGHTS_0) and regional exclusions (eyes/glass/alpha).
 *  - Preserves original mesh topology, animations, UVs, normals, vertex colors, and morphs.
 */
export function bakeSelfContainedStudioGlb(glbPath, options = {}) {
  const rebake = options.rebake ?? true;
  const buf = fs.readFileSync(glbPath);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a GLB: ' + glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const jsonStr = buf.subarray(20, 20 + jsonLen).toString('utf8').replace(/\0+$/, '').trim();
  const gltf = JSON.parse(jsonStr);
  const binOff = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOff);
  const origBin = buf.subarray(binOff + 8, binOff + 8 + binLen);

  const alreadyBaked = gltf.asset?.extras?.studioInkBaked === true || (gltf.materials || []).some((m) => m.extras?.morphoraStudioInk);
  if (alreadyBaked && !rebake) {
    console.log('SKIP (already baked):', path.basename(glbPath));
    return null;
  }

  // Idempotent strip of prior _StudioInk primitives/materials
  if (alreadyBaked && rebake) {
    const oldInkMats = new Set();
    (gltf.materials || []).forEach((m, idx) => {
      if (m.extras?.morphoraStudioInk || /_StudioInk$/i.test(m.name || '')) oldInkMats.add(idx);
    });
    for (const mesh of gltf.meshes || []) {
      mesh.primitives = (mesh.primitives || []).filter(
        (p) => !p.extras?.morphoraStudioInk && !oldInkMats.has(p.material),
      );
    }
    while (gltf.materials.length > 0 && (gltf.materials.at(-1).extras?.morphoraStudioInk || /_StudioInk$/i.test(gltf.materials.at(-1).name || ''))) {
      gltf.materials.pop();
    }
  }

  // Apply KHR_materials_unlit + matte roughness on base artistic materials (preserves baseColorTexture & COLOR_0!)
  let unlitCount = 0;
  for (const mat of gltf.materials || []) {
    if (mat.extras?.morphoraStudioInk) continue;
    mat.extensions = { ...(mat.extensions || {}), KHR_materials_unlit: {} };
    if (mat.pbrMetallicRoughness) {
      mat.pbrMetallicRoughness.metallicFactor = 0;
      mat.pbrMetallicRoughness.roughnessFactor = 1;
    }
    mat.extras = { ...(mat.extras || {}), morphoraStudioUnlit: true };
    unlitCount++;
  }

  const extraChunks = [];
  let curLen = origBin.length;
  const align4 = (n) => (4 - (n % 4)) % 4;
  const initPad = align4(curLen);
  if (initPad) { extraChunks.push(Buffer.alloc(initPad)); curLen += initPad; }

  const pushBytes = (bytes, target) => {
    const pad = align4(bytes.length);
    const offset = curLen;
    extraChunks.push(bytes);
    if (pad) extraChunks.push(Buffer.alloc(pad));
    curLen += bytes.length + pad;
    gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    return gltf.bufferViews.length - 1;
  };

  let addedPrims = 0;
  let excludedPrims = 0;

  for (const mesh of gltf.meshes || []) {
    const origPrims = [...(mesh.primitives || [])];
    for (const prim of origPrims) {
      if ((prim.mode ?? 4) !== 4) continue;
      const posIdx = prim.attributes?.POSITION;
      const normIdx = prim.attributes?.NORMAL;
      if (posIdx === undefined || normIdx === undefined) continue;
      const posAcc = gltf.accessors[posIdx];
      const normAcc = gltf.accessors[normIdx];
      if (!posAcc || !normAcc || posAcc.componentType !== 5126 || normAcc.componentType !== 5126) continue;
      const posBV = gltf.bufferViews[posAcc.bufferView];
      const normBV = gltf.bufferViews[normAcc.bufferView];
      if (posBV.byteStride || normBV.byteStride) continue;

      const baseMat = gltf.materials[prim.material ?? 0];
      const profile = inkProfileForMaterial(baseMat);
      if (!profile) { excludedPrims++; continue; }

      const { hex, thicknessM } = profile;
      const rgb = hexToLinearRgb(hex);

      const count = posAcc.count;
      const posBase = (posBV.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
      const normBase = (normBV.byteOffset ?? 0) + (normAcc.byteOffset ?? 0);
      const outPos = new Float32Array(count * 3);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < count; i++) {
        const px = origBin.readFloatLE(posBase + i * 12);
        const py = origBin.readFloatLE(posBase + i * 12 + 4);
        const pz = origBin.readFloatLE(posBase + i * 12 + 8);
        const nx = origBin.readFloatLE(normBase + i * 12);
        const ny = origBin.readFloatLE(normBase + i * 12 + 4);
        const nz = origBin.readFloatLE(normBase + i * 12 + 8);
        const nlen = Math.hypot(nx, ny, nz) || 1;
        const x = px + (nx / nlen) * thicknessM;
        const y = py + (ny / nlen) * thicknessM;
        const z = pz + (nz / nlen) * thicknessM;
        outPos[i * 3] = x; outPos[i * 3 + 1] = y; outPos[i * 3 + 2] = z;
        if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x;
        if (y < min[1]) min[1] = y; if (y > max[1]) max[1] = y;
        if (z < min[2]) min[2] = z; if (z > max[2]) max[2] = z;
      }

      const newPosBV = pushBytes(Buffer.from(outPos.buffer, outPos.byteOffset, outPos.byteLength), 34962);
      const newPosAcc = gltf.accessors.length;
      gltf.accessors.push({ bufferView: newPosBV, componentType: 5126, count, type: 'VEC3', min, max });

      let newIdxAcc;
      if (prim.indices !== undefined) {
        const idxAcc = gltf.accessors[prim.indices];
        const idxBV = gltf.bufferViews[idxAcc.bufferView];
        const idxBase = (idxBV.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
        const ic = idxAcc.count;
        if (idxAcc.componentType === 5125) {
          const outIdx = new Uint32Array(ic);
          for (let i = 0; i < ic; i++) outIdx[i] = origBin.readUInt32LE(idxBase + i * 4);
          for (let i = 0; i + 2 < ic; i += 3) { const t = outIdx[i + 1]; outIdx[i + 1] = outIdx[i + 2]; outIdx[i + 2] = t; }
          const bv = pushBytes(Buffer.from(outIdx.buffer, outIdx.byteOffset, outIdx.byteLength), 34963);
          newIdxAcc = gltf.accessors.length;
          gltf.accessors.push({ bufferView: bv, componentType: 5125, count: ic, type: 'SCALAR' });
        } else if (idxAcc.componentType === 5123) {
          const outIdx = new Uint16Array(ic);
          for (let i = 0; i < ic; i++) outIdx[i] = origBin.readUInt16LE(idxBase + i * 2);
          for (let i = 0; i + 2 < ic; i += 3) { const t = outIdx[i + 1]; outIdx[i + 1] = outIdx[i + 2]; outIdx[i + 2] = t; }
          const bv = pushBytes(Buffer.from(outIdx.buffer, outIdx.byteOffset, outIdx.byteLength), 34963);
          newIdxAcc = gltf.accessors.length;
          gltf.accessors.push({ bufferView: bv, componentType: 5123, count: ic, type: 'SCALAR' });
        }
      }
      if (newIdxAcc === undefined) continue;

      const matName = baseMat?.name || mesh.name || path.basename(glbPath);
      const matIdx = gltf.materials.length;
      gltf.materials.push({
        name: `${matName}_StudioInk`,
        pbrMetallicRoughness: { baseColorFactor: [rgb[0], rgb[1], rgb[2], 1], metallicFactor: 0, roughnessFactor: 1 },
        doubleSided: false,
        extensions: { KHR_materials_unlit: {} },
        extras: { morphoraStudioInk: true, inkHex: hex, thicknessM },
      });

      const inkAttrs = { POSITION: newPosAcc };
      if (prim.attributes.JOINTS_0 !== undefined) inkAttrs.JOINTS_0 = prim.attributes.JOINTS_0;
      if (prim.attributes.WEIGHTS_0 !== undefined) inkAttrs.WEIGHTS_0 = prim.attributes.WEIGHTS_0;

      mesh.primitives.push({
        attributes: inkAttrs,
        indices: newIdxAcc,
        material: matIdx,
        extras: { morphoraStudioInk: true },
      });
      addedPrims++;
    }
  }

  gltf.extensionsUsed = Array.from(new Set([...(gltf.extensionsUsed || []), 'KHR_materials_unlit']));
  gltf.asset = gltf.asset || { version: '2.0' };
  gltf.asset.extras = {
    ...(gltf.asset.extras || {}),
    studioEffect: 'morphora-anime-v2',
    studioInkBaked: true,
    studioUnlitBaked: true,
  };
  gltf.buffers[0].byteLength = curLen;

  let jsonBuf = Buffer.from(JSON.stringify(gltf));
  const jPad = align4(jsonBuf.length);
  if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);
  const finalBin = Buffer.concat([origBin, ...extraChunks]);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + finalBin.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(totalLen, 8);
  const jHdr = Buffer.alloc(8); jHdr.writeUInt32LE(jsonBuf.length, 0); jHdr.write('JSON', 4);
  const bHdr = Buffer.alloc(8); bHdr.writeUInt32LE(finalBin.length, 0); bHdr.write('BIN\0', 4);
  const finalBuf = Buffer.concat([header, jHdr, jsonBuf, bHdr, finalBin]);
  fs.writeFileSync(glbPath, finalBuf);
  const sha = crypto.createHash('sha256').update(finalBuf).digest('hex');
  console.log(`BAKED ${glbPath}: unlit=${unlitCount}, +${addedPrims} StudioInk prims (excluded=${excludedPrims}), ${(finalBuf.length / 1024).toFixed(1)} KB, sha256=${sha}`);
  return { sha, bytes: finalBuf.length, addedPrims, excludedPrims, unlitCount };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const rebake = !args.includes('--no-rebake');
  for (const t of args.filter((a) => !a.startsWith('--'))) bakeSelfContainedStudioGlb(t, { rebake });
}

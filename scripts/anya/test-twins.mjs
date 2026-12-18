import { chromium } from '@playwright/test';
import fs from 'node:fs';
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.goto(
    new URL('/assets/registry.json', process.argv[2] || 'http://localhost:5174')
      .href,
  );
  const result = await page.evaluate(async () => {
    const { getCreatorAssembler, exportCurrentCharacterGlb } =
      await import('/src/runtime/runtimeBridge.ts');
    const { useCreatorStore } = await import('/src/store/useCreatorStore.ts');
    const { twinTailMotion } = await import('/src/runtime/twinTailMotion.ts');
    const store = useCreatorStore.getState;
    store().enterStudioWithGender('female', 'body_female_anya_v2', '2.0.0');
    const assembler = await getCreatorAssembler();
    const load = async () => {
      const inst = await assembler.loadCharacter(
        structuredClone(store().config),
      );
      return inst.object3D;
    };
    const root = await load();
    const mesh = root.getObjectByName('AnyaLowTwins');
    if (!mesh || root.getObjectByName('AnyaBody_Hair').visible)
      throw Error('Default hair mismatch');
    const move = twinTailMotion(root);
    const head = mesh.skeleton.getBoneByName('Head');
    move(1 / 60);
    head.rotateY(0.55);
    move(1 / 60);
    const targets = mesh.morphTargetDictionary;
    if (
      !(mesh.morphTargetInfluences[targets.turnLeft] > 0.45) ||
      mesh.morphTargetInfluences[targets.turnRight] !== 0
    )
      throw Error('Shoulder clearance missing on head turn');
    const swing = mesh.morphTargetInfluences.slice(0, 2);
    if (!swing.every(Number.isFinite) || swing[0] === swing[1])
      throw Error('Sway missing');
    head.rotateY(-0.55);
    move(0.5);
    if (mesh.morphTargetInfluences.slice(0, 2).some((x) => x !== 0))
      throw Error('Sway reset failed');
    const { buffer } = await exportCurrentCharacterGlb();
    const url = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(new Blob([buffer]));
    });
    store().setTwinTails(false);
    const bob = await load();
    if (
      !bob.getObjectByName('AnyaBody_Hair').visible ||
      bob.getObjectByName('AnyaLowTwins')
    )
      throw Error('Bob not restored');
    store().setTwinTails(true);
    store().setShirt('anya_hoodie_v2', '2.0.0');
    for (const preset of [
      'female_slim',
      'female_petite',
      'female_full_bodied',
      'female_athletic',
      'female_strong',
    ]) {
      store().setBodyPreset(preset, 'body_female_anya_v2', '2.0.0');
      const hair = (await load()).getObjectByName('AnyaLowTwins');
      if (
        hair?.morphTargetInfluences[
          hair.morphTargetDictionary.hoodClearance
        ] !== 1
      )
        throw Error('Hood fit ' + preset);
    }
    return { url, swing };
  });
  const bytes = Buffer.from(result.url.split(',')[1], 'base64');
  const g = JSON.parse(
    bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString(),
  );
  if (
    !g.nodes.some((n) => n.name === 'AnyaLowTwins') ||
    g.nodes.some((n) => n.name === 'AnyaBody_Hair')
  )
    throw Error('Unexpected export');
  // Put skinned meshes at scene root in the portable review copy. The
  // skeleton retains the Creator height transform and drives every mesh.
  const skinned = new Set(
    g.nodes.flatMap((n, i) => (n.skin === undefined ? [] : [i])),
  );
  for (const n of g.nodes) {
    if (!n.children) continue;
    n.children = n.children.filter((i) => !skinned.has(i));
    if (!n.children.length) delete n.children;
  }
  const scene = g.scenes[g.scene ?? 0];
  scene.nodes = [...new Set([...scene.nodes, ...skinned])];
  const header = Buffer.from(bytes.subarray(0, 20));
  const json = Buffer.from(JSON.stringify(g));
  const padding = Buffer.alloc((4 - (json.length % 4)) % 4, 32);
  const binary = bytes.subarray(20 + bytes.readUInt32LE(12));
  header.writeUInt32LE(json.length + padding.length, 12);
  header.writeUInt32LE(20 + json.length + padding.length + binary.length, 8);
  const portable = Buffer.concat([header, json, padding, binary]);
  fs.writeFileSync(
    new URL('../../review/anya-twins/anya.glb', import.meta.url),
    portable,
  );
  console.log(
    'Styles, sway, hood and export verified',
    result.swing,
    portable.length,
  );
} finally {
  await browser.close();
}

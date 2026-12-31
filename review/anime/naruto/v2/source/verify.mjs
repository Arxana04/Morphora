import { Morphora } from "../../../../../packages/character-runtime/dist/index.js";
import validator from "../../../../../styleguard/node_modules/gltf-validator/index.js";
import fs from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const read = (name) =>
  new Uint8Array(fs.readFileSync(new URL("../" + name, import.meta.url)));
const manifest = JSON.parse(
  new TextDecoder().decode(read("Naruto.manifest.json")),
);
const glb = read("Naruto.glb");
const c = await Morphora.load({ manifest, glb });
console.log(c.validationReport);
for (const [key, value] of Object.entries(manifest.character.body.morphs)) {
  assert.equal(c.getMorph(key), value);
  c.setMorph(key, value + 0.04);
  for (const m of c.morphTargets.get(key))
    assert.equal(
      m.morphTargetInfluences[m.morphTargetDictionary[key]],
      value + 0.04,
    );
  c.resetPose();
  assert.equal(c.getMorph(key), value + 0.04);
  c.setMorph(key, value);
  assert.equal(c.getMorph(key), value);
}

const checks = {};
for (const asset of manifest.character.assets) {
  const part = read(asset.source);
  assert.equal(createHash("sha256").update(part).digest("hex"), asset.sha256);
  const instance = await Morphora.load(part);
  assert.equal(instance.meshes.length, 1);
  instance.dispose();
  checks[asset.slot] = await validator.validateBytes(part, {
    writeTimestamp: false,
  });
}
c.dispose();
checks.character = await validator.validateBytes(glb, {
  writeTimestamp: false,
});
fs.writeFileSync(process.argv[2], JSON.stringify(checks, null, 2));
for (const [name, check] of Object.entries(checks)) {
  console.log(name, check.issues.numErrors, check.issues.numWarnings);
  assert.equal(check.issues.numErrors, 0);
}

#!/usr/bin/env node
// Pins the preview channel: every in-review (temporary_dev) registry record and the Alex V2
// preview files the studio loads. The web build ships exactly these bytes, labelled as in review,
// beside the signed legacy channel. Run after changing any preview asset, then commit the result:
//   node scripts/pin-preview-assets.mjs
import { archive, animalFiles } from './cp9-preview.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const digest = (data) => createHash('sha256').update(data).digest('hex');
const read = (rel) => fs.readFileSync(path.join(root, rel));

const registry = JSON.parse(read('assets/registry.json').toString('utf8'));
const records = registry.assets.filter((a) => a.assetQuality === 'temporary_dev');

// Served URL → repository file.
const files = {};
files['/assets/wardrobe-v2/catalog.json'] = 'review/wardrobe-v2/catalog.json'
for (const item of JSON.parse(read('review/wardrobe-v2/catalog.json'))) {
  if (item.previewSource) files[item.modelUrl] = item.previewSource
  files[item.thumbnailUrl] = 'review/wardrobe-v2/' + item.id + '.png'
}
for (const record of records)
  for (const url of [record.modelUrl, record.thumbnailUrl].filter(Boolean)) files[url] = url.slice(1);

// Alex V2 preview (see withAlexPreview in apps/creator/src/runtime/runtimeBridge.ts).
for (const name of ['Alex-motion', 'male_base_v2', 'crew_tee', 'shorts', 'academy_shirt', 'charcoal', 'gakuran', 'hoodie', 'trousers'])
  files['/assets/alex-preview/' + name + '.glb'] = 'review/alex-v2/creator-dev/' + name + '.glb';
for (const name of ['crew_tee', 'charcoal', 'gakuran', 'hoodie', 'trousers'])
  files['/assets/alex-preview/upper-r1/' + name + '.glb'] = 'review/alex-v2/upper-r1/models/' + name + '.glb';
// Revised tops show their own icon; the trousers keep the registry thumbnail.
for (const name of ['crew_tee', 'charcoal', 'gakuran', 'hoodie'])
  files['/assets/alex-preview/upper-r1/' + name + '-icon.png'] = 'review/alex-v2/upper-r1/views/' + name + '-icon.png';
files['/assets/clothing/male/baseShorts.png'] = 'assets/clothing/male/baseShorts.png';

// Dressed studio previews retain the exact rig and garment revisions from review.
const cast = JSON.parse(read('review/studio-cast/validation.json'));
for (const [name, { sha256 }] of Object.entries(cast)) {
  const source = 'review/studio-cast/' + name + '.glb';
  if (digest(read(source)) !== sha256) throw Error('Cast revision mismatch: ' + name);
  files['/assets/studio-cast/' + name + '.glb'] = source;
}

// Only explicitly registered releases enter the runtime. Keep historical URLs intact.
for (const collection of ['one-piece/v2', 'naruto/v2']) {
  const dir = 'review/anime/' + collection
  for (const id of JSON.parse(read(dir + '/roster.json'))) {
    if (collection === 'naruto/v2' && ['Naruto','Sakura','Kakashi','Itachi','Hinata','Neji'].includes(id)) continue
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw Error('Invalid preview ID')
    files['/assets/anime/' + collection + '/' + id + '.glb'] = dir + '/' + id + '.glb'
  }
}

const cp9 = JSON.parse(read('submissions/cp9/validation.json'))
for (const [file, {sha256}] of Object.entries(cp9)) {
  const source = 'submissions/cp9/' + file
  if (digest(read(source)) !== sha256) throw Error('CP9 revision mismatch: ' + file)
  files['/assets/studio-cast/' + file] = source
}
const animals = animalFiles(read(archive))
const reports = JSON.parse(Buffer.from(animals['validation.json']).toString())
for (const [file, {sha256}] of Object.entries(reports)) {
  if (!animals[file] || digest(animals[file]) !== sha256) throw Error('Animal revision mismatch: ' + file)
  files['/assets/studio-cast/' + file] = archive
}
const hybrid = JSON.parse(read('review/lucci-hybrid/recipe.json'))
const model = 'review/lucci-hybrid/rob_lucci_hybrid_v2.glb'
if (digest(read(model)) !== hybrid.sha256 || digest(read('assets/bodies/beast/beast_hybrid_v1.glb')) !== hybrid.foundation.sha256)
  throw Error('Rebuild the Lucci recipe against the current Beast body')
files['/assets/studio-cast/rob_lucci_hybrid_v2.glb'] = model
const inventory = {
  channel: 'preview',
  note: 'In-review models served on the website and labelled as such. Not StyleGuard approvals; the signed channel is legacy-inventory.json.',
  records: digest(JSON.stringify(records)),
  files: Object.fromEntries(
    Object.entries(files)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([url, source]) => [url, { source, sha256: digest(source === archive ? animals[path.basename(url)] : read(source)) }]),
  ),
};
fs.writeFileSync(path.join(root, 'styleguard/standards/preview-inventory.json'), JSON.stringify(inventory, null, 2) + '\n');
console.log('Pinned', records.length, 'records and', Object.keys(files).length, 'files');

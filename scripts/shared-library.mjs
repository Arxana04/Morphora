import fs from 'node:fs';
import { createHash } from 'node:crypto';
const file = 'assets/registry.json',
  original = fs.readFileSync(file, 'utf8');
const registry = JSON.parse(original);
const source = registry.assets.filter((x) => !x.shared || x.id.startsWith('anya_'));
const previous = registry.components ?? registry.assets.map((a) => a.shared).filter(Boolean);
const names = ['Naruto', 'Sasuke', 'Kakashi', 'Sakura', 'Itachi', 'Hinata', 'Tsunade', 'Annie', 'Alex', 'Anya'];
const gender = (n) => (['Naruto', 'Sasuke', 'Kakashi', 'Itachi', 'Alex', 'Shikamaru'].includes(n) ? 'male' : 'female');
const prefix = (n) => 'cast_' + gender(n) + '_' + n.toLowerCase() + '_';
const targets = names.map((n) =>
  n === 'Alex' || n === 'Anya' ? 'body_' + gender(n) + '_' + n.toLowerCase() + '_v2' : prefix(n) + 'body',
);
const colors = [
  '268ad8',
  '403a4b',
  '383441',
  '418266',
  'c11a29',
  'd5d0ee',
  '926039',
  '74a7be',
  '355a96',
  '649467',
];
const items = [];
const src = 'apps/creator/src/animeModels/';
const digest = createHash('sha256');
for (const f of [
  'native.ts',
  'sakura.ts',
  'sakuraBob.ts',
  ...fs
    .readdirSync(src + 'source')
    .filter((x) => x.endsWith('.js'))
    .sort()
    .map((x) => 'source/' + x),
])
  digest.update(fs.readFileSync(src + f));
const hash = digest.digest('hex');
for (const [index, donor] of names.entries()) {
  const base = index >= 8;
  function add(part, label, id, source = 'builder', version = '0.1.0') {
    const category = ['hair', 'face', 'eyes', 'upperClothing', 'lowerClothing', 'footwear'].includes(part)
      ? part
      : 'accessories';
    const payload =
      part === 'eyes'
        ? {
            kind: 'eyes',
            iris: '#' + colors[index],
            width: [1, 0.94, 0.97, 1.08, 0.93, 1.09, 1, 0.99, 1, 1.04][index],
            height: [1, 0.8, 0.81, 1.08, 0.77, 1.12, 0.9, 1, 0.86, 1.08][index],
          }
        : part === 'face'
          ? { kind: 'cut' }
          : { kind: 'mesh', source };
    const builder = base
      ? 'v2 GLB'
      : donor === 'Sakura' && payload.kind === 'mesh'
        ? 'sakura.ts / sakuraBob.ts'
        : ['hair', 'ties'].includes(part) && index >= 5
          ? 'hairstyle.js'
          : ['mask', 'protector', 'eyes', 'hair', 'face'].includes(part)
            ? 'portrait.js'
            : index >= 5
              ? 'costume.js'
              : 'outfit.js';
    const key = id ?? prefix(donor) + part;
    const prior = previous.find((c) => c.id === key);
    items.push({
      id: key,
      version,
      donor,
      label,
      category,
      part,
      occupies: [part],
      requires: [],
      excludes: [],
      payload,
      targets: prior?.targets ?? targets,
      revision: createHash('sha256')
        .update(hash + key + JSON.stringify(payload))
        .digest('hex'),
      validation: 'experimental',
      reason: 'Visual fit pending review',
      builder,
      rights: base ? 'Workspace preview asset' : 'MIT source code only. Artwork distribution rights unverified.',
    });
  }
  add('face', 'Face cut');
  add('eyes', 'Eyes');
  if (base) {
    add('hair', 'Original hair', undefined, 'embedded');
    for (const part of donor === 'Alex'
      ? ['crew_tee', 'academy_shirt', 'charcoal', 'gakuran', 'hoodie', 'trousers', 'shorts']
      : ['crew_tee', 'hoodie', 'shorts', 'low_twins']) {
      const hair = part === 'low_twins';
      add(
        hair ? 'hair' : ['shorts', 'trousers'].includes(part) ? 'lowerClothing' : 'upperClothing',
        part.replaceAll('_', ' '),
        donor.toLowerCase() + '_' + part + (hair ? '' : '_v2'),
        'glb',
        hair ? '1.0.0' : '2.0.0',
      );
    }
    continue;
  }
  add('hair', donor === 'Sakura' ? 'Layered bob' : 'Hair');
  add(
    'upperClothing',
    [
      'Orange jacket',
      'Open shirt',
      'Flak jacket',
      'Crimson top',
      'Cloud cloak',
      'Hooded jacket',
      'Wrap top',
      'Jacket',
    ][index],
  );
  add('lowerClothing', donor === 'Sakura' ? 'Split skirt' : 'Lower outfit');
  add('footwear', 'Footwear');
  const extras = {
    Naruto: ['bracers', 'protector', 'wraps', 'pouch', 'beltPouch', 'outerwear', 'scroll'],
    Sasuke: ['belt', 'bracers'],
    Kakashi: ['bracers', 'shinWraps', 'protector', 'mask', 'gloves', 'wraps', 'pouch', 'beltPouch'],
    Sakura: ['protector', 'shorts', 'sleeve', 'gloves', 'wraps', 'pouch'],
    Itachi: ['protector', 'shinWraps'],
    Hinata: ['neckPlate', 'wraps'],
    Tsunade: ['outerwear', 'belt', 'ties'],
    Annie: ['belt', 'harness'],
  };
  for (const part of extras[donor] ?? [])
    add(
      part,
      {
        protector: 'Headband',
        wraps: 'Thigh wraps',
        pouch: 'Thigh pouch',
        beltPouch: 'Waist pouch',
        outerwear: donor === 'Tsunade' ? 'Green coat' : 'Sage coat',
        scroll: 'Back scroll',
        belt: donor === 'Sasuke' ? 'Rope belt' : 'Belt',
        bracers: 'Forearm guards',
        shinWraps: 'Shin wraps',
        neckPlate: 'Neck protector',
        harness: 'Thigh harness',
        ties: 'Hair ties',
      }[part] ?? part,
    );
}
const recipe = JSON.parse(fs.readFileSync(src+'shikamaru.json','utf8'));
for(const [part,label] of Object.entries(recipe.parts)){
 const id=recipe.id+'_'+part;
 const category=['face','hair','eyes','upperClothing','lowerClothing','footwear'].includes(part)?part:'accessories';
 const payload=part==='face'?{kind:'cut'}:part==='eyes'?{kind:'eyes',iris:'#302628',width:1,height:.71}:{kind:'mesh',source:'glb'};
 const bytes=payload.kind!=='mesh'?JSON.stringify(payload):fs.readFileSync('assets/'+recipe.id+'/'+part+'.glb');
 items.push({id,version:recipe.version,donor:'Shikamaru',label,category,part,occupies:[part],requires:[],excludes:[],payload,
 targets,revision:createHash('sha256').update(bytes).digest('hex'),validation:'experimental',reason:'Experimental fit. Check clearance in motion.',
 builder:'scripts/shikamaru.mjs',rights:'User supplied turnaround. Artwork distribution rights unverified.'});
}
const added = [];
for (const item of items) {
  const existing = source.find((x) => x.id === item.id);
  if (existing) {
    existing.shared = item;
    continue;
  }
  const template = source.find(
    (x) => x.id === (gender(item.donor) === 'male' ? 'body_male_alex' : 'body_female_anya_v2'),
  );
  const category = item.category;
  const alex = item.payload.source === 'glb';
  const file = item.id.slice(5, -3);
  const path = item.donor==="Shikamaru" && alex ? "/assets/shikamaru/"+item.part+".glb" : alex
    ? '/assets/alex-preview/' + (file === 'academy_shirt' || file === 'shorts' ? '' : 'upper-r1/') + file + '.glb'
    : template.modelUrl;
  added.push({
    id: item.id,
    version: item.version,
    name: item.donor + ' · ' + item.label,
    category,
    gender: [gender(item.donor)],
    modelUrl: path,
    rigVersion: 'humanoid_v1',
    attachmentType: 'skinned',
    compatibleBodyPresets: template.compatibleBodyPresets,
    supportedMorphs: template.supportedMorphs,
    defaultMorphs: {},
    assetQuality: 'temporary_dev',
    limitations: [item.reason, item.rights],
    license: { type: 'Internal preview', source: item.builder },
    status: 'available',
    shared: item,
  });
}
const core = original
  .split('\n  "components":')[0]
  .replace(/,?\n    \{"id":"cast_[\s\S]*$/, '')
  .replace(/,?\n  \][,\s}]*$/, '')
  .trimEnd();
let clean = core.replace(/,\n      "shared": \{.*\}/g, '');
for (const asset of source.filter((x) => x.shared)) {
  const pos = clean.indexOf('"id": "' + asset.id + '"');
  const end = clean.indexOf('\n    }', pos);
  clean = clean.slice(0, end) + ',\n      "shared": ' + JSON.stringify(asset.shared) + clean.slice(end);
}
const output =
  clean.replace(/,$/, '') + ',\n' + added.map((x) => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]\n}\n';
const parsed = JSON.parse(output);
const generated = new Set(items.map((x) => x.id));
const preserve = ({ assets, ...other }) => ({
  ...other,
  assets: assets
    .filter((x) => !generated.has(x.id) || x.id.startsWith('anya_'))
    .map(({ shared, ...base }) => base),
});
if (
  JSON.stringify(preserve(parsed)) !== JSON.stringify(preserve(registry)) ||
  parsed.assets.filter((x) => x.shared).length !== items.length
)
  throw Error('Conversion would change unrelated records. Check registry layout before writing.');
if (process.argv.includes('--write')) fs.writeFileSync(file, output);
else if (output !== original) throw Error('Stale shared catalog. Run node scripts/shared-library.mjs --write');
console.log(items.length + ' shared components');

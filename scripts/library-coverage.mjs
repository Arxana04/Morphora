import fs from 'node:fs';
const [, , report, out] = process.argv;
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const matrix = ['Alex', 'Anya'].map((n) => read(report + '/' + n + '.json'));
const items = read('assets/registry.json')
  .assets.filter((a) => a.shared)
  .map((a) => {
    const [Alex, Anya] = matrix.map((sets) => sets.find((r) => r.id === a.id)?.passed ?? null);
    return {
      ...a.shared,
      attachment: a.attachmentType,
      method: a.shared.payload.source ?? a.shared.payload.kind,
      Alex,
      Anya,
    };
  });
const rows = [];
for (const donor of new Set(items.map((x) => x.donor))) {
  const group = items.filter((x) => x.donor === donor);
  const counts = ['upperClothing', 'lowerClothing', 'footwear', 'hair', 'eyes', 'face', 'accessories'].map(
    (c) => group.filter((i) => i.category === c).length,
  );
  rows.push([
    donor,
    group.length,
    group.length,
    ...['Alex', 'Anya'].map((n) => group.filter((x) => x[n] !== null).length),
    group.filter((x) => x.Alex === false || x.Anya === false).length,
    ...counts,
  ]);
}
const table = [
  '| Donor | Discovered | Converted | Alex tested | Anya tested | Failed | Tops | Bottoms | Shoes | Hair | Eyes | Cuts | Extras |',
  '|---|' + '---:|'.repeat(12),
  ...rows.map((r) => '| ' + r.join(' | ') + ' |'),
].join('\n');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + '/inventory.json', JSON.stringify(items, null, 2));
fs.writeFileSync(
  out + '/coverage.md',
  '# Shared components\n\n' +
    table +
    '\n\nDiscovery counts cover named components recorded by the converter. The tests exercise editor operations and assembly on the default recipients. No visual approval is implied. Zeroes for Alex and Anya mean no standalone v2 component was converted. Gameplay effects are excluded.\n',
);
console.log(table);
if (items.some((x) => !x.Alex || !x.Anya)) process.exitCode = 1;

// Run with styleguard/node_modules/.bin/tsx from the root.
import fs from 'node:fs';
import { scene, deform } from '../../styleguard/packages/physics-validator/scene.ts';
import { metrics } from '../../styleguard/packages/physics-validator/metrics.ts';
import { jointSuite } from '../../styleguard/packages/physics-validator/jointPoses.ts';
import { duration } from '../../styleguard/packages/physics-validator/clips.ts';
import { preset } from '../../styleguard/packages/shared-types/index.ts';
import { contacts } from '../../styleguard/packages/compatibility-validator/contacts.ts';

const dir = 'review/alex-v2/articulation-r1/';
const ref = preset('male_lean');
const poses = jointSuite('male_lean', true);
const report = {};
for (const [revision, path] of [
  ['original', 'review/alex-v2/creator-dev/'],
  ['candidate', dir],
]) {
  const actor = await scene(fs.readFileSync(path + 'male_base_v2.glb'), ref);
  const surface = deform(actor.group, (n) => n === 'mat_body_skin');
  const sample = metrics(surface.items, actor.group, 'body');
  const runs = [];
  for (const { clip, samples } of poses) {
    const poses = [];
    let self;
    for (let i = 0; i < samples; i++) {
      actor.animate(clip, (duration(clip) * i) / (samples - 1));
      actor.group.updateMatrixWorld(true);
      surface.refit();
      poses.push(sample());
      if (i === Math.floor(samples / 2))
        self = contacts(surface.items, surface.items, 'male_lean', () => 'skin');
    }
    const peak = poses[Math.floor(samples / 2)];
    const worst = poses.reduce((a, b) => (a.maxStretch > b.maxStretch ? a : b));
    const low = Math.min(...poses.flatMap((p) => p.shoulderVolumeEstimate.map((v) => v.ratio)));
    runs.push({
      clip: clip.name,
      samples,
      peakStretch: worst.maxStretch,
      worst: worst.worstTriangle,
      minShoulderVolumeEstimate: low,
      minimumAreaRatio: Math.min(...poses.map((p) => p.areaRatio[0])),
      peakFrameShoulder: peak.shoulderVolumeEstimate,
      peakSelfPairs: self.pairs,
      complete: self.complete,
      endStretch: poses.at(-1).maxStretch,
    });
  }
  report[revision] = runs;
}
fs.writeFileSync(dir + 'joints.json', JSON.stringify(report, null, 2));

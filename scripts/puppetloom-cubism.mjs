// Create standard parameter curves and expressions for the actual IDs allocated by PuppetLoom.
// Its reconstructed rig has fewer axes than a Morphora take, especially for fingers, arms and vowels.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const fields = {
  headYaw: 'head-yaw', headPitch: 'head-pitch', headRoll: 'head-roll',
  bodySway: 'body-sway', bodyRoll: 'body-roll', bodyPitch: 'body-pitch', breath: 'breath',
  gazeX: 'gaze-x', gazeY: 'gaze-y', mouthOpen: 'mouth-open', blinkLeft: 'blink-left', blinkRight: 'blink-right',
  browLeft: 'brow-left', browRight: 'brow-right', smile: 'smile',
};
const presets = {
  Wink: { blinkLeft: 1, blinkRight: 0, headRoll: 0.22, smile: 0.7 },
  Laugh: { blinkRight: 1, blinkLeft: 1, mouthOpen: 0.84, headPitch: -0.14, smile: 1 },
  Curious: { headRoll: -0.36, gazeX: 0.45, gazeY: -0.23, browLeft: 0.45 },
  Rest: { blinkRight: 1, blinkLeft: 1, mouthOpen: 0, headPitch: 0.3 },
};
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });

export function cubismFiles(report, session) {
  const used = new Set(report.layers.flatMap((l) => l.axes.map((a) => a.id)));
  const scale = report.parameterScale;
  if (!Number.isFinite(scale) || scale <= 0) throw Error('Missing native parameter scale.');
  const channels = Object.entries(fields).flatMap(([key, suffix]) => {
    const id = 'param-' + suffix;
    return used.has(id) && report.parameterIds[id] ? [[key, report.parameterIds[id]]] : [];
  });
  const convert = (v) => Number((scale * Math.max(-1, Math.min(1, v))).toFixed(5));
  const expressions = [];
  for (const [Name, pose] of Object.entries(presets)) {
    const Parameters = channels.filter(([key]) => Object.hasOwn(pose, key))
      .map(([key, Id]) => ({ Id, Value: convert(pose[key]), Blend: 'Overwrite' }));
    if (Parameters.length) expressions.push({ Name, data: { Type: 'Live2D Expression', FadeInTime: 0.14, FadeOutTime: 0.22, Parameters } });
  }
  if (!session || !channels.length) return { expressions };
  const { durationMs, events } = session;
  if (!Number.isInteger(durationMs) || durationMs < 1 || durationMs > 120000 || !Array.isArray(events) ||
      events.length < 2 || events.length > 12000 || events[0]?.atMs !== 0 || events.at(-1)?.atMs !== durationMs ||
      events.some((e, i) => e.op !== 'set' || !Number.isInteger(e.atMs) || (i > 0 && e.atMs <= events[i - 1].atMs)
        || e.source?.id !== 'morphora' || !e.source.motion)) {
    throw Error('Expected one timed Morphora take from the exported kit.');
  }
  const Curves = channels.map(([key, Id]) => ({
    Target: 'Parameter', Id, Segments: events.flatMap(({ atMs, source }, i) => {
      const v = source.motion[key] ?? 0;
      if (!Number.isFinite(v)) throw Error('Invalid motion value for ' + key);
      return [...(i ? [0] : []), atMs / 1000, convert(v)];
    }),
  }));
  const Meta = { Duration: durationMs / 1000, Fps: Math.max(1, Math.min(120, Math.round(1000 * (events.length - 1) / durationMs))), Loop: false, AreBeziersRestricted: true, CurveCount: Curves.length,
    TotalSegmentCount: (events.length - 1) * Curves.length, TotalPointCount: events.length * Curves.length,
    UserDataCount: 0, TotalUserDataSize: 0 };
  return { expressions, motion: { Version: 3, Meta, Curves } };
}

export function addPerformance(dir, session, source = dir) {
  const result = cubismFiles(read(join(source, 'export-status.json')), session);
  const file = join(dir, 'model.model3.json'), model = read(file), refs = model.FileReferences;
  const folder = join(dir, 'morphora');
  mkdirSync(folder);
  for (const { Name, data } of result.expressions) {
    const File = 'morphora/' + Name + '.exp3.json';
    write(join(dir, File), data);
    (refs.Expressions ??= []).push({ Name, File });
  }
  if (result.motion) {
    const File = 'morphora/Performance.motion3.json';
    write(join(dir, File), result.motion);
    (refs.Motions ??= {}).Morphora = [{ File }];
  }
  writeFileSync(file, JSON.stringify(model, null, 2) + '\n');
}

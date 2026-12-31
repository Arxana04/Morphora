import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { CharacterConfig } from '@character-studio/shared-types';
import { fitBody, type BodyView, type View } from '../../apps/creator/src/photo/align/body';
import { bodyKnobs } from '../../apps/creator/src/photo/align/knobs';
import { project } from '../../apps/creator/src/photo/align/lens';
import { bare, COUNT, known, load, quantile, random, sheets, surfaceError, torsoDepth } from './known-shape';

const part = Number(process.env.BENCH_PART ?? 0), parts = Number(process.env.BENCH_PARTS ?? 1), out = process.env.BENCH_OUT ?? 'test-results/bench';
for (let i = part; i < COUNT; i += parts) it(`rebuilds ${known(i).id}`, async () => {
  const { id, start, truth } = known(i), height = start.body.height, model = await load(truth), trial = await load(start);
  const pictures = sheets(model, height, random(1000 + i));
  const drawings: BodyView[] = [{ drawing: pictures.front, back: false }, { drawing: pictures.back, back: true }];
  const { knobs, depth, apply, shapeOf } = bodyKnobs(trial.assembler, start, trial.instance.capabilities.supportedMorphs);
  const from = performance.now(), rest = trial.figure.stance();
  const put = (values: Record<string, number>) => {
    trial.figure.pose(null);
    apply(values);
  };
  // Clothes cut away the skin they cover, so shapes are compared on bare copies.
  const naked = await load(bare(truth)), a = torsoDepth(naked, height);
  const summary = async (config: CharacterConfig) => {
    const other = await load(bare(config)), e = surfaceError(naked, other), b = torsoDepth(other, height);
    return {
      median: quantile(e.map((v) => v.full), 0.5), p95: quantile(e.map((v) => v.full), 0.95),
      across: quantile(e.map((v) => v.across), 0.95), deep: quantile(e.map((v) => v.deep), 0.95),
      torso: a.reduce((s, v, k) => s + Math.abs(v - b[k]!), 0) / a.length,
    };
  };
  const before = await summary(start);
  const fit = await fitBody(drawings, {
    knobs, depth, rest,
    buildSide(values, stance, yaw): View {
      put(values);
      trial.figure.poseSide(stance);
      return trial.figure.view(project({ inverse: 0, pitch: 0, yaw }, height / 2));
    },
    build(values, stance, lens, back): View {
      put(values);
      trial.figure.pose(stance);
      return trial.figure.view(project(lens, height / 2, back));
    },
  }, { side: process.env.BENCH_SIDE === 'none' ? null : process.env.BENCH_SIDE === 'slanted' ? pictures.slanted : pictures.side });
  const seconds = (performance.now() - from) / 1000;
  const after = await summary({ ...start, body: { ...start.body, ...shapeOf(fit.values) } });
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/${id}.json`, JSON.stringify({ id, accepted: fit.accepted, slanted: fit.side?.slanted, used: fit.side?.used, before, after, seconds, overlap: [...fit.views.map((v) => v.outline.after.full), ...(fit.side ? [fit.side.outline.registered.full, fit.side.outline.after.full] : [])], values: fit.values, truth: { ...truth.body.proportions, ...truth.body.morphs } }));
  expect(Number.isFinite(after.median)).toBe(true);
}, 120_000);

import {
  headCuts,
  CharacterConfigSchema,
} from '@character-studio/shared-types';
import {
  exportCharacterGlb,
  validateExportedGlb,
} from '@character-studio/character-exporter';
import packs from '../../packages/character-assembler/src/heads.json';
import fs from 'node:fs';
import { it, expect } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import {
  BODY_PRESETS,
  createDefaultCharacterConfig,
  migrateFemaleBodyV1ToV2,
  migrateMaleBodyV1ToV2,
} from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
const registry = withAlexPreview(
  new AssetRegistry(
    JSON.parse(fs.readFileSync('assets/registry.json', 'utf8')),
  ),
);
for (const gender of ['male', 'female'] as const)
  it(
    'replaces and exports heads on ' + gender,
    async () => {
      const loader = new AssetLoader({
        fetchImpl: async (url) =>
          new Response(
            fs.readFileSync(
              String(url)
                .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
                .replace('creator-dev/upper-r1/', 'upper-r1/models/')
                .replace(/^\//, ''),
            ),
          ),
      });
      const preset = BODY_PRESETS.find((p) => p.gender === gender)!;
      const { config } = (
        gender === 'male' ? migrateMaleBodyV1ToV2 : migrateFemaleBodyV1ToV2
      )(createDefaultCharacterConfig(gender, preset.id));

      const pack =
        gender === 'male' ? packs.body_male_alex_v2 : packs.body_female_anya_v2;
      const source = await spawnCharacter({ config, loader, registry });
      const base = [...source.bodyReference!.sources.values()][0]!;
      const initial = base.getAttribute('position').array.slice();
      const variants = new Set<string>();
      for (const assetId of headCuts) {
        config.slots.head = { assetId, assetVersion: '1.0.0', sculpt: {} };
        const saved = CharacterConfigSchema.parse(
          JSON.parse(JSON.stringify(config)),
        );
        const actor = await spawnCharacter({ config: saved, loader, registry });
        try {
          const g = [...actor.bodyReference!.sources.values()][0]!;
          const coords = g.getAttribute('position').array;
          expect(g.index!.count).toBe(base.index!.count);
          expect(
            g
              .getAttribute('skinWeight')
              .array.every(
                (v, i) => v === base.getAttribute('skinWeight').array[i],
              ),
          ).toBe(true);
          const movable = new Set(
            pack.vertices.filter((i) => !pack.boundary.includes(i)),
          );
          expect(
            coords.every(
              (v, i) =>
                Number.isFinite(v) &&
                ((assetId !== 'original' && movable.has(Math.floor(i / 3))) ||
                  v === initial[i]),
            ),
          ).toBe(true);
          variants.add(
            JSON.stringify(pack.vertices.map((i) => coords[i * 3 + 2])),
          );
          actor.face.express('smile', 0.5);
          actor.face.blink('left');
          actor.face.update(0.08);
          if (assetId === 'square') {
            const glb = await exportCharacterGlb(actor);
            const report = await validateExportedGlb(glb.buffer);
            expect(report.valid).toBe(true);
            expect(report.morphTargetNames).toContain('jawOpen');
            expect(report.morphInfluences.smile).toBeCloseTo(0.5);
          }
        } finally {
          actor.dispose();
        }
      }
      expect(variants.size).toBe(headCuts.length);
      expect(
        base.getAttribute('position').array.every((v, i) => v === initial[i]),
      ).toBe(true);
      source.dispose();
    },
    30000,
  );

import { describe, expect, it } from 'vitest';
import { NON_HUMAN_MODELS, validateNonHumanModels, type NonHumanModel } from '../../apps/creator/src/nonHuman/library';

const good: NonHumanModel = {
  id: 'moth-sentinel',
  name: 'Moth Sentinel',
  kind: 'creature',
  model: 'non-human/moth-sentinel.glb',
  thumbnail: 'non-human/moth-sentinel.jpg',
  credit: 'Morphora',
  license: 'CC BY 4.0',
};

describe('Non-human library registry', () => {
  it('ships only valid entries', () => {
    expect(validateNonHumanModels(NON_HUMAN_MODELS)).toEqual([]);
  });

  it('accepts a well-formed entry', () => {
    expect(validateNonHumanModels([good])).toEqual([]);
  });

  it('rejects bad ids, paths, kinds, duplicates and missing credit', () => {
    const problems = validateNonHumanModels([
      good,
      { ...good },
      { ...good, id: 'Bad Id' },
      { ...good, id: 'escape', model: '../secret.glb' },
      { ...good, id: 'absolute', model: '/non-human/x.glb' },
      { ...good, id: 'not-glb', model: 'non-human/x.gltf' },
      { ...good, id: 'kind', kind: 'dragon' as NonHumanModel['kind'] },
      { ...good, id: 'thumb', thumbnail: 'https://example.com/x.jpg' },
      { ...good, id: 'credit', credit: ' ' },
    ]);
    expect(problems.join('\n')).toMatch(/duplicate id/);
    expect(problems.join('\n')).toMatch(/"Bad Id": id must be/);
    expect(problems.filter((p) => p.includes('model must be'))).toHaveLength(3);
    expect(problems.join('\n')).toMatch(/unknown kind "dragon"/);
    expect(problems.join('\n')).toMatch(/"thumb": thumbnail/);
    expect(problems.join('\n')).toMatch(/"credit": credit and license/);
  });
});

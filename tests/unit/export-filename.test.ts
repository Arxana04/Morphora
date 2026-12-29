import { describe, expect, it } from 'vitest';
import { safeFilename } from '@character-studio/shared-types';
import { fileName } from '../../apps/creator/src/runtime/capture';
import { gameCodeSnippet } from '../../apps/creator/src/runtime/exporting';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

describe('safeFilename and export code parity', () => {
  const cases: Array<[string, string]> = [
    ['Mira-Rose', 'mira-rose'],
    ['मीरा', 'मीरा'],
    ['さくら', 'さくら'],
    ['Zoë', 'zoë'],
    ['!!! @@@', 'character'],
    ['---', 'character'],
    ['Aria Vanguard', 'aria_vanguard'],
  ];

  it.each(cases)('formats %s as %s consistently across export and copied code', (input, expectedStem) => {
    const expectedFile = `${expectedStem}.glb`;
    expect(safeFilename(input)).toBe(expectedStem);

    const prev = useCreatorStore.getState().config;
    useCreatorStore.setState({ config: { ...prev, name: input } });
    try {
      const studioFile = fileName('glb');
      expect(studioFile).toBe(expectedFile);

      const snippet = gameCodeSnippet(studioFile);
      expect(snippet).toContain(`// Put ${expectedFile} in your public folder`);

      const match = snippet.match(/loadAsync\('\/([^']+)'\)/);
      expect(match?.[1]).toBe(encodeURIComponent(expectedFile));
      expect(decodeURIComponent(match![1]!)).toBe(expectedFile);
    } finally {
      useCreatorStore.setState({ config: prev });
    }
  });
});

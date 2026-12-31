import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterConfigSchema } from '@character-studio/shared-types';
import { COMMANDS, describeCommand, runCommand } from '../../apps/creator/src/agent/commands';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';
import { createToolHandlers, TOOLS } from '../../packages/morphora-mcp/lib/mcp-server.mjs';
import manifest from '../../assets/registry.json';

const initial = useCreatorStore.getState();

describe('agent studio commands', () => {
  beforeEach(() => {
    localStorage.clear();
    useCreatorStore.setState(initial, true);
    useCreatorStore.getState().createNewCharacter('male');
    useCreatorStore.setState({ hasEnteredStudio: true, isLoadingCharacter: false });
  });

  it('runs repeated MCP reads without editing the real character or history', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(manifest)));
    try {
      const tools = createToolHandlers({ client: {
        command: (command, args) => runCommand(command, args ?? {}),
        health: async () => ({ bridge: 'ready', url: null, browserConnected: true }),
        upload: async () => { throw Error('Unexpected upload'); },
      } });
      await tools.morphora_update_character({ name: 'Mira' });
      const snapshot = () => {
        const { config, undoStack, redoStack, props, hasUnsavedChanges } = useCreatorStore.getState();
        return structuredClone({ config, undoStack, redoStack, props, hasUnsavedChanges });
      };
      const before = snapshot();
      expect(before.config.name).toBe('Mira');
      for (const tool of TOOLS.filter(t => t.annotations?.readOnlyHint)) {
        const invoke = tools[tool.name as keyof typeof tools];
        expect(await invoke({})).toEqual(await invoke({}));
        expect(snapshot()).toEqual(before);
      }
      await tools.morphora_history({ action: 'undo' });
      expect(snapshot().config.name).not.toBe('Mira');
    } finally { vi.unstubAllGlobals(); }
  });

  it('applies a batch of edits as a single undo step', async () => {
    const result = (await COMMANDS.update_character!({
      name: 'Kaito',
      height: 1.84,
      skinTone: '#c68b59',
      morphs: { muscularity: 0.7 },
      proportions: { legProportion: 1.05 },
    })) as { applied: string[]; warnings: string[]; character: { name: string; skinTone: string } };

    const state = useCreatorStore.getState();
    expect(state.config.name).toBe('Kaito');
    expect(state.config.body.height).toBe(1.84);
    expect(state.config.appearance.skinTone).toBe('#C68B59');
    expect(state.config.body.morphs.muscularity).toBe(0.7);
    expect(state.undoStack).toHaveLength(1);
    expect(result.applied).toHaveLength(5);
    expect(result.character.skinTone).toBe('#C68B59');
    expect(CharacterConfigSchema.safeParse(state.config).success).toBe(true);

    await COMMANDS.history!({ action: 'undo' });
    const undone = useCreatorStore.getState().config;
    expect(undone.name).not.toBe('Kaito');
    expect(undone.body.height).not.toBe(1.84);
  });

  it('reports clamping and unknown keys as warnings instead of failing', async () => {
    const result = (await COMMANDS.update_character!({ height: 7, morphs: { wingspan: 1 } })) as { warnings: string[] };
    expect(useCreatorStore.getState().config.body.height).toBe(2.2);
    expect(result.warnings.join(' ')).toMatch(/clamped/);
    expect(result.warnings.join(' ')).toMatch(/unknown morph "wingspan"/);
  });

  it('rejects invalid input without changing anything', async () => {
    const before = structuredClone(useCreatorStore.getState().config);
    await expect(COMMANDS.update_character!({ height: 'tall' })).rejects.toThrow(/finite number/);
    await expect(COMMANDS.update_character!({ skinTone: 'red' })).rejects.toThrow(/#RRGGBB/);
    await expect(COMMANDS.update_character!({ gender: 'robot' })).rejects.toThrow(/male/);
    await expect(COMMANDS.update_character!({ morphs: { muscularity: Number.NaN } })).rejects.toThrow(/finite/);
    await expect(COMMANDS.update_character!({ eyes: 'blue' })).rejects.toThrow(/Unknown field/);
    await expect(COMMANDS.update_character!({ preset: 'female_petite' })).rejects.toThrow(/set gender first|Unknown preset/);
    expect(useCreatorStore.getState().config).toEqual(before);
    expect(useCreatorStore.getState().undoStack).toHaveLength(0);
  });

  it('leaves the character and both histories alone when a later field fails', async () => {
    // The clothing lookup loads the asset list, which has no server in tests.
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(manifest)));
    await COMMANDS.update_character!({ name: 'First' });
    await COMMANDS.update_character!({ name: 'Second' });
    await COMMANDS.history!({ action: 'undo' });
    useCreatorStore.setState({ hasUnsavedChanges: false });
    const before = useCreatorStore.getState();
    expect(before.undoStack).toHaveLength(1);
    expect(before.redoStack).toHaveLength(1);

    await expect(
      COMMANDS.update_character!({ name: 'Kaito', height: 1.84, morphs: { muscularity: 0.7 }, upperClothing: 'crew_teee' }),
    ).rejects.toThrow(/crew_teee/);

    const after = useCreatorStore.getState();
    expect(after.config).toEqual(before.config);
    expect(after.undoStack).toEqual(before.undoStack);
    expect(after.redoStack).toEqual(before.redoStack);
    expect(after.hasUnsavedChanges).toBe(false);
    vi.unstubAllGlobals();
  });

  it('reports state, history availability and reference photos', async () => {
    const empty = (await COMMANDS.history!({ action: 'redo' })) as { done: boolean };
    expect(empty.done).toBe(false);
    await expect(COMMANDS.get_reference_image!({})).rejects.toThrow(/No reference photo/);
    const revoke = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke);
    useCreatorStore.getState().setReference(new Blob([new Uint8Array([1, 2])], { type: 'image/png' }), 'cat<script>.png');
    const state = (await COMMANDS.get_state!({})) as { referenceImage: { name: string }; canUndo: boolean };
    expect(state.referenceImage.name).not.toContain('<');
    expect(state.canUndo).toBe(false);
    useCreatorStore.getState().setReference(new Blob([new Uint8Array([3])], { type: 'image/png' }), 'second.png');
    expect(revoke).toHaveBeenCalledWith('blob:test'); // old object URL released on replace
    useCreatorStore.getState().clearReference();
    expect(useCreatorStore.getState().reference).toBeNull();
    expect(revoke).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('validates prop commands and unknown commands', async () => {
    await expect(COMMANDS.update_prop!({ id: 'missing', size: 1 })).rejects.toThrow(/No imported model/);
    await expect(COMMANDS.update_prop!({ id: 'x', placement: 'tail' })).rejects.toThrow(/Unknown placement/);
    await expect(COMMANDS.import_model!({ blobId: '../etc', placement: 'ground' })).rejects.toThrow(/Invalid upload id/);
    await expect(runCommand('format_disk', {})).rejects.toThrow(/Unknown command/);
    await expect(COMMANDS.history!({ action: 'rewind' })).rejects.toThrow(/undo/);
  });

  it('exports JSON that matches the schema', async () => {
    useCreatorStore.getState().setName('Exported');
    const { json } = (await COMMANDS.export_character!({ format: 'json' })) as { json: string };
    expect(CharacterConfigSchema.safeParse(JSON.parse(json)).success).toBe(true);
  });

  it('describes commands for the activity log', () => {
    expect(describeCommand('update_character', { height: 1.8, morphs: {} })).toBe('Edited height, morphs');
    expect(describeCommand('screenshot', { view: 'front' })).toBe('Captured front view');
    expect(describeCommand('import_model', { name: 'Iron%20sword' })).toBe('Imported Iron sword');
  });
});

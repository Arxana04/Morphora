import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';
import { startBrowserDrafts } from '../../apps/creator/src/desktop/browserDrafts';
import { listSavedCharacters, saveDraftRecord } from '../../apps/creator/src/storage/characterDb';

vi.mock('../../apps/creator/src/storage/characterDb', async (importOriginal) => {
  const db = await importOriginal<typeof import('../../apps/creator/src/storage/characterDb')>();
  return { ...db, saveDraftRecord: vi.fn(db.saveDraftRecord) };
});

const initial = useCreatorStore.getState();

describe('deleting the character that is open in the studio', () => {
  beforeEach(() => {
    localStorage.clear();
    useCreatorStore.setState(initial, true);
    useCreatorStore.getState().createNewCharacter('male');
    useCreatorStore.setState({ hasEnteredStudio: true });
  });

  it('marks the open character unsaved once its only saved copy is gone', async () => {
    useCreatorStore.getState().setHeight(1.8);
    await useCreatorStore.getState().saveCurrentCharacter();
    const id = useCreatorStore.getState().config.characterId;
    expect((await listSavedCharacters()).map((r) => r.id)).toContain(id);
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(false);

    await useCreatorStore.getState().deleteSavedCharacter(id);

    expect((await listSavedCharacters()).map((r) => r.id)).not.toContain(id);
    // The studio still shows the character, but nothing holds it any more.
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(true);
  });

  it('keeps a tab draft of the open character after its saved copy is deleted', async () => {
    const stop = startBrowserDrafts();
    try {
      await useCreatorStore.getState().saveCurrentCharacter();
      vi.mocked(saveDraftRecord).mockClear();
      await useCreatorStore.getState().deleteSavedCharacter(useCreatorStore.getState().config.characterId);
      await vi.waitFor(() => expect(saveDraftRecord).toHaveBeenCalled(), { timeout: 3000 });
    } finally {
      stop?.();
    }
  });

  it('is saved again, and clear, after saving once more', async () => {
    await useCreatorStore.getState().saveCurrentCharacter();
    const id = useCreatorStore.getState().config.characterId;
    await useCreatorStore.getState().deleteSavedCharacter(id);

    await useCreatorStore.getState().saveCurrentCharacter();
    expect((await listSavedCharacters()).map((r) => r.id)).toContain(id);
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(false);
  });

  it('stays unsaved when an undo returns to the character as it was deleted', async () => {
    await useCreatorStore.getState().saveCurrentCharacter();
    await useCreatorStore.getState().deleteSavedCharacter(useCreatorStore.getState().config.characterId);

    useCreatorStore.getState().setHeight(1.8);
    useCreatorStore.getState().undo();
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(true);
  });

  it('leaves the open character alone when a different saved character is deleted', async () => {
    await useCreatorStore.getState().saveCurrentCharacter();
    const openId = useCreatorStore.getState().config.characterId;
    useCreatorStore.getState().createNewCharacter('female');
    await useCreatorStore.getState().saveCurrentCharacter();
    const otherId = useCreatorStore.getState().config.characterId;
    const open = (await listSavedCharacters()).find((r) => r.id === openId)!;
    useCreatorStore.getState().openSavedCharacter(open);

    await useCreatorStore.getState().deleteSavedCharacter(otherId);
    expect(useCreatorStore.getState().hasUnsavedChanges).toBe(false);
  });
});

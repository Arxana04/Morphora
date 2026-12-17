import { useHeadView } from './HeadView';
import { useEffect, useState } from 'react';
import { castNames, nativeId, profiles, version } from '../animeModels/nativeProfiles';
import { emptyHead, type HeadV1 } from '@character-studio/shared-types';
import { saveCharacterRecord, deleteCharacterRecord } from '../storage/characterDb';
import { studioProject, useCreatorStore } from '../store/useCreatorStore';
import { Silhouette } from './HeadPanel';
const models = [
  { name: 'Alex', id: 'body_male_alex_v2', gender: 'male' as const, version: '2.0.0' },
  { name: 'Anya', id: 'body_female_anya_v2', gender: 'female' as const, version: '2.0.0' },
  ...castNames.map((name) => ({ name, id: nativeId(name), gender: profiles[name].gender, version })),
];
export default function BatchHeadEditor() {
  const batch = useHeadView((s) => s.batch);
  useEffect(() => {
    if (batch) {
      const box = document.getElementById('batch-head') as HTMLDetailsElement | null;
      if (box) {
        box.open = true;
        box.scrollIntoView();
      }
      useHeadView.setState({ batch: false });
    }
  }, [batch]);
  const head = useCreatorStore((s) => s.config.head) ?? emptyHead();
  const [selected, select] = useState<string[]>([]);
  const [amount, set] = useState<Record<string, number>>({});
  const [saved, remember] = useState<string[]>([]);
  const [busy, lock] = useState(false);
  const [message, status] = useState('');
  function edit(id: string): HeadV1 {
    const w = amount[id] ?? 1;
    return {
      ...head,
      strength: head.strength * w,
      parameters: Object.fromEntries(Object.entries(head.parameters).map(([k, v]) => [k, v * w])),
      strokes: head.strokes.map((s) => ({ ...s, delta: [s.delta[0] * w, s.delta[1] * w, s.delta[2] * w] })),
    };
  }
  async function save() {
    lock(true);
    const created: string[] = [];
    try {
      for (const model of models.filter((m) => selected.includes(m.id))) {
        const c = studioProject(model.gender, model.id, model.version);
        c.characterId = crypto.randomUUID();
        c.name = model.name + ' · Face study';
        c.head = edit(model.id);
        const result = await saveCharacterRecord(c);
        created.push(result.id);
      }
      remember(created);
      status('Saved ' + created.length + ' new projects.');
    } catch {
      remember(created);
      status('Batch interrupted. Roll back the saved copies.');
    } finally {
      lock(false);
      await useCreatorStore.getState().refreshSavedCharacters();
    }
  }
  async function rollback() {
    lock(true);
    try {
      for (const id of saved) await deleteCharacterRecord(id);
      remember([]);
      status('Removed batch copies.');
    } catch {
      status('Rollback incomplete. Retry to finish.');
    } finally {
      lock(false);
      await useCreatorStore.getState().refreshSavedCharacters();
    }
  }
  return (
    <details id="batch-head">
      <summary>Batch Head Editor</summary>
      <p>
        Apply this edit to fresh copies. Outlines estimate the before and after shapes. Inspect each project
        for clearance.
      </p>
      {models.map(({ id, name }) => (
        <div key={id} className="flex items-center gap-1">
          <input
            type="checkbox"
            aria-label={'Include ' + name}
            checked={selected.includes(id)}
            onChange={() =>
              select(selected.includes(id) ? selected.filter((k) => k !== id) : [...selected, id])
            }
          />
          <span className="w-14">{name}</span>
          <Silhouette id={id} head={emptyHead()} />
          <Silhouette id={id} head={edit(id)} />
          <input
            aria-label={name + ' intensity'}
            className="min-w-0 w-full"
            type="range"
            min="0"
            max="1"
            step=".05"
            value={amount[id] ?? 1}
            onChange={(e) => set({ ...amount, [id]: +e.target.value })}
          />
        </div>
      ))}
      <button disabled={busy || !selected.length || !!saved.length} onClick={save}>
        Save selected copies
      </button>
      {saved.length > 0 && (
        <button disabled={busy} onClick={rollback}>
          Remove batch copies
        </button>
      )}
      <p>{message}</p>
    </details>
  );
}

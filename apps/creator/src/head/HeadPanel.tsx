import React, { useEffect, useState } from 'react';
import {
  headControls,
  headContract,
  headProfiles,
  headKeys,
  headFrame,
  headField,
} from '@character-studio/character-assembler';
import { HeadV1Schema, emptyHead, type HeadV1 } from '@character-studio/shared-types';
import { Vector3 } from 'three';
import { useCreatorStore } from '../store/useCreatorStore';
import { defaults, useHeadView } from './HeadView';

const Batch = import.meta.env.DEV ? React.lazy(() => import('./BatchHeadEditor')) : null;
const label = (k: string) => k[0]!.toUpperCase() + k.slice(1).replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase());
const key = 'morphora.head_v1.library';
type Cut = { id: string; name: string; source: string; head: HeadV1 };
function validate(raw: unknown): Cut {
  const a = raw as Cut;
  const head = HeadV1Schema.parse(a.head);
  if (
    typeof a.name !== 'string' ||
    !a.name.trim() ||
    a.name.length > 48 ||
    typeof a.source !== 'string' ||
    a.source.length > 128 ||
    (!Object.hasOwn(headProfiles, head.cut) && head.cut !== 'Original') ||
    Object.keys(head.parameters).some((k) => !headKeys.includes(k))
  )
    throw Error('Unsupported face cut');
  return { name: a.name.trim(), source: a.source, id: crypto.randomUUID(), head };
}
function readLibrary(): Cut[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]').map(validate);
  } catch {
    return [];
  }
}
export function Silhouette({ id, head }: { id: string; head: HeadV1 }) {
  const frame = headFrame(id),
    field = headField(id, head);
  const points = frame.profile.width.map((w, i) =>
    field(new Vector3(w * frame.span, frame.base + (frame.span * (i + 0.5)) / 10, 0.29 * frame.span)),
  );
  const path = [
    ...points,
    ...points
      .slice()
      .reverse()
      .map((v) => new Vector3(-v.x, v.y, v.z)),
  ]
    .map((v) => [25 + (v.x / frame.span) * 45, 50 - ((v.y - frame.base) / frame.span) * 46].join(','))
    .join(' ');
  return (
    <svg className="shrink-0" width="30" height="34" viewBox="0 0 50 54" aria-hidden>
      <polygon points={path} stroke="#cbb6ff" strokeWidth="1.6" fill="#645080" />
    </svg>
  );
}
function Slider({
  name,
  value,
  change,
  min = -1,
}: {
  name: string;
  value: number;
  change: (n: number) => void;
  min?: number;
}) {
  return (
    <label className="block my-2">
      <span className="flex justify-between">
        {name}
        <span className="text-[#c3acff]">{Math.round(value * 100)}%</span>
      </span>
      <input
        aria-label={name}
        type="range"
        className="w-full accent-[#ac8afa]"
        min={min}
        max={1}
        step=".01"
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  );
}
export function HeadPanel({ width }: { width: number }) {
  const { config, setHead, undo, redo, triggerCameraPreset } = useCreatorStore();
  const view = useHeadView(),
    set = useHeadView.setState;
  const h = config.head ?? emptyHead(),
    id = config.body.assetId;
  const [search, filter] = useState(''),
    [name, rename] = useState(''),
    [cuts, library] = useState(readLibrary),
    [message, status] = useState('');
  const [favorites, favorite] = useState(
    () => new Set((localStorage.getItem(key + '.favorites') ?? '').split('|')),
  );
  const [only, stars] = useState(false);
  const patch = (v: Partial<HeadV1>, k: string) => setHead({ ...h, ...v }, k);
  useEffect(() => {
    triggerCameraPreset('face');
    return () => {
      set(defaults);
      triggerCameraPreset('fullBody');
    };
  }, [id, triggerCameraPreset, set]);
  function save(raw: unknown) {
    try {
      const c = validate(raw),
        all = [c, ...cuts];
      localStorage.setItem(key, JSON.stringify(all));
      library(all);
      status('Saved ' + c.name);
      rename('');
    } catch {
      status('Cannot save. Check the name, preset version and local storage.');
    }
  }
  function download(c: Cut) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(c)], { type: 'application/json' }));
    a.download = c.name + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  return (
    <aside
      style={{ width }}
      className="h-full shrink-0 overflow-y-auto bg-[#171920] p-3 text-xs text-[#dedbea] space-y-3 [&_button]:cursor-pointer [&_button]:rounded-md [&_button]:p-2 [&_button]:bg-[#292835] [&_button:hover]:bg-[#433958] [&_button[aria-pressed=true]]:bg-[#604997] [&_summary]:cursor-pointer [&_summary]:font-semibold [&_summary]:py-2 [&_details]:border-t [&_details]:border-[#343340]"
    >
      <div className="flex items-center justify-between">
        <strong className="text-base">Face</strong>
        <button onClick={undo}>Undo</button>
        <button onClick={redo}>Redo</button>
        <button onClick={() => setHead(undefined, 'reset')}>Reset face</button>
      </div>
      <div className="flex flex-wrap gap-1">
        <button
          onClick={() => {
            set({ side: false });
            triggerCameraPreset('face');
          }}
        >
          Front
        </button>
        <button
          onClick={() => {
            set({ side: true });
            triggerCameraPreset('face');
          }}
        >
          Side
        </button>
        <button aria-pressed={view.hideHair} onClick={() => set({ hideHair: !view.hideHair })}>
          {view.hideHair ? 'Restore hair' : 'Hide hair'}
        </button>
        <button aria-pressed={view.clay} onClick={() => set({ clay: !view.clay })}>
          Clay
        </button>
        <button aria-pressed={view.guides} onClick={() => set({ guides: !view.guides })}>
          Landmarks
        </button>
        <button aria-pressed={view.compare} onClick={() => set({ compare: !view.compare })}>
          {view.compare ? 'Show edited' : 'Show original'}
        </button>
      </div>
      {view.guides && <p>Estimated bind-pose landmarks. Pause motion for inspection.</p>}
      {view.safety < 1 && (
        <p role="alert" className="text-amber-200">
          Reduced the head edit to {Math.round(view.safety * 100)}% to prevent folded triangles. Lower the cut
          or brush strength.
        </p>
      )}
      {view.compare && <p>Viewing the original. Return to the edit before exporting.</p>}
      <Slider
        name="Face cut strength"
        min={0}
        value={h.strength}
        change={(strength) => patch({ strength }, 'strength')}
      />
      <details open>
        <summary>Face Cut Library · {h.cut}</summary>
        <div className="flex gap-1">
          <input
            className="flex-1 min-w-0 bg-[#101116] p-2 rounded"
            placeholder="Search face cuts"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          <button aria-pressed={only} onClick={() => stars(!only)}>
            ★
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1 max-h-52 overflow-y-auto mt-2">
          {['Original', ...Object.keys(headProfiles)]
            .filter((n) => (!only || favorites.has(n)) && n.toLowerCase().includes(search.toLowerCase()))
            .map((cut) => (
              <div key={cut} className="flex gap-px">
                <button
                  className="flex items-center flex-1 text-left leading-tight"
                  aria-pressed={h.cut === cut}
                  onClick={() => patch({ cut }, cut)}
                >
                  <Silhouette id={id} head={{ ...emptyHead(), cut }} />
                  {cut}
                </button>
                <button
                  aria-label={'Favorite ' + cut}
                  onClick={() => {
                    const f = new Set(favorites);
                    if (!f.delete(cut)) f.add(cut);
                    favorite(f);
                    localStorage.setItem(key + '.favorites', [...f].join('|'));
                  }}
                >
                  {favorites.has(cut) ? '★' : '☆'}
                </button>
              </div>
            ))}
        </div>
        <label className="flex gap-2 mt-3">
          <input
            type="checkbox"
            checked={h.preserveFeatures}
            onChange={(e) => patch({ preserveFeatures: e.target.checked }, 'preserve')}
          />
          Preserve identity features
        </label>
        <p className="mt-2 text-[#a39eb6]">
          Five cast portraits share the same base cut. Hair, coloring and markings stay with the character.
        </p>
      </details>
      <details>
        <summary>Regional blending</summary>
        {headContract.regions.map((k) => (
          <Slider
            key={k}
            name={label(k)}
            min={0}
            value={h.regions[k] ?? 1}
            change={(v) => patch({ regions: { ...h.regions, [k]: v } }, k)}
          />
        ))}
      </details>
      {Object.entries(headControls).map(([group, keys]) => (
        <details key={group}>
          <summary>{group}</summary>
          {keys.map((k) => (
            <Slider
              key={k}
              name={label(k)}
              value={h.parameters[k] ?? 0}
              change={(v) => patch({ parameters: { ...h.parameters, [k]: v } }, k)}
            />
          ))}
        </details>
      ))}
      {import.meta.env.DEV && (
        <details>
          <summary>Head sculpt</summary>
          <button aria-pressed={view.brush} onClick={() => set({ brush: !view.brush })}>
            Grab
          </button>{' '}
          <button aria-pressed={view.mirror} onClick={() => set({ mirror: !view.mirror })}>
            Symmetry
          </button>
          <p className="my-2">Drag on the face and release to apply. {h.strokes.length}/64 strokes.</p>
          <Slider
            name="Radius"
            min={0}
            value={(view.radius - 0.04) / 0.28}
            change={(v) => set({ radius: 0.04 + 0.28 * v })}
          />
          <Slider name="Strength" min={0} value={view.power} change={(power) => set({ power })} />
        </details>
      )}
      <details open>
        <summary>Custom Presets</summary>
        <input
          className="w-full bg-[#101116] rounded p-2 mb-2"
          placeholder="Face cut name"
          maxLength={48}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <button onClick={() => save({ name, source: id, head: h })}>Save Face Cut</button>
        <label className="cursor-pointer ml-3">
          Import JSON
          <input
            hidden
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                if (file.size > 65536) throw Error();
                save(JSON.parse(await file.text()));
              } catch {
                status('Invalid or oversized preset');
              }
            }}
          />
        </label>
        <p role="status">{message}</p>
        {cuts.map((c) => (
          <div key={c.id} className="flex gap-1 mt-2">
            <button className="flex items-center flex-1" onClick={() => setHead(c.head, c.id)}>
              <Silhouette id={id} head={c.head} />
              {c.name}
            </button>
            <button onClick={() => download(c)}>JSON</button>
          </div>
        ))}
      </details>
      {Batch && (
        <React.Suspense fallback={null}>
          <Batch />
        </React.Suspense>
      )}
    </aside>
  );
}

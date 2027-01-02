import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { bodyPoseIds, bodyPoses, expressionIds, expressions, restPose, isRiggedBody } from '@character-studio/shared-types';
import { copyGameCode, copyRuntimeCode, downloadGlb, downloadJson } from '../runtime/exporting';
import { savePicture, saveTurntable } from '../runtime/capture';
import { COPY_ERROR_MESSAGE } from '../runtime/clipboard';
import { clearFeedbackTimer, showTransientFeedback } from '../runtime/saveFeedback';
import { libraryPose, wearExpression, playPoses, setPose } from '../runtime/posing';
import { useCreatorStore, type CameraViewPreset } from '../store/useCreatorStore';
import { formatRedoShortcut, formatShiftChord, formatShortcut } from '../runtime/shortcuts';
import { CUSTOMIZATION_CATEGORIES, TOOLS } from './CategorySidebar';

interface Command { group: string; name: string; also?: string; keys?: string; done?: string; run: () => unknown }

function shortcutList(): Array<[string, string]> {
  return [
    [formatShortcut('K'), 'Search every tool and action'],
    [`${formatShortcut('Z')} · ${formatRedoShortcut()}`, 'Undo · redo'],
    [formatShortcut('S'), 'Save the character'],
    ['1 · 3 · 7', 'Front · side · top view'], ['F', 'Fit the character in view'], ['P', 'Open Pose & rig'],
    ['R · G', 'Rotate a joint · drag it'], ['K', 'Set an animation key'], ['Space', 'Play or pause'],
    [`${formatShiftChord('←')} · ${formatShiftChord('→')}`, 'Move focused key'], ['Home · End', 'Move key to start · end'], ['Delete', 'Delete focused key'],
    ['Esc', 'Let go of the joint'], ['?', 'This list'],
  ];
}

function commands(actions: { save: () => void; openExport: () => void; openLibrary: () => void; openImport: () => void }): Command[] {
  const studio = useCreatorStore.getState(), v2 = isRiggedBody(studio.config.body.assetId);
  const view = (name: string, id: CameraViewPreset, keys?: string): Command => ({ group: 'View', name, keys, run: () => studio.triggerCameraPreset(id) });
  return [
    ...TOOLS.filter((t) => (t.id !== 'pose' && t.id !== 'puppet') || v2).map((t) => ({ group: 'Go to', name: t.label, also: t.summary + (t.id === 'imageTo3d' ? ' photo image 3d reference' : t.id === 'puppet' ? ' live 2d vtuber avatar layers psd' : ' animate keyframe rig bones'), run: () => studio.setSelectedCategory(t.id) })),
    { group: 'Go to', name: 'AI assistant', also: 'mcp claude codex antigravity opencode', run: () => studio.setSelectedCategory('assistant') },
    ...CUSTOMIZATION_CATEGORIES.filter((c) => c.implemented || (v2 && ['hair', 'eyes', 'outfits', 'presets', 'footwear', 'accessories', 'animations'].includes(c.id))).map((c) => ({ group: 'Go to', name: c.label, also: c.summary, run: () => studio.setSelectedCategory(c.id) })),
    { group: 'Character', name: 'Save', keys: formatShortcut('S'), run: actions.save },
    { group: 'Character', name: 'Undo', keys: formatShortcut('Z'), run: studio.undo },
    { group: 'Character', name: 'Redo', keys: formatRedoShortcut(), run: studio.redo },
    { group: 'Character', name: 'Open a saved character', run: actions.openLibrary },
    { group: 'Character', name: 'Import a character', run: actions.openImport },
    { group: 'Export', name: 'Export GLB', also: 'game blender unity unreal godot download', run: downloadGlb },
    { group: 'Export', name: 'Copy three.js game code', also: 'glb loader', done: 'Copied', run: copyGameCode },
    { group: 'Export', name: 'Copy Morphora runtime code', also: 'spawnCharacter', done: 'Copied', run: copyRuntimeCode },
    { group: 'Export', name: 'Download JSON', run: downloadJson },
    { group: 'Export', name: 'All export options', run: actions.openExport },
    { group: 'Export', name: 'Save picture', also: 'screenshot render png', run: () => savePicture() },
    { group: 'Export', name: 'Save picture without background', also: 'transparent png cutout', run: () => savePicture({ transparent: true }) },
    { group: 'Export', name: 'Save turntable video', also: 'spin 360 mp4', run: () => saveTurntable() },
    view('Front', 'front', '1'), view('Left side', 'left', '3'), view('Right side', 'right'), view('Back', 'back'), view('Three-quarter left', 'threeQuarterLeft'), view('Three-quarter right', 'threeQuarterRight'),
    view('Top', 'top', '7'), view('Face', 'face'), view('Upper body', 'upperBody'), view('Fit', 'fit', 'F'),
    { group: 'View', name: 'Anime look', run: () => studio.setLook('anime') },
    { group: 'View', name: 'Realistic look', run: () => studio.setLook('realistic') },
    { group: 'View', name: 'Wireframe', run: () => studio.setWireframe(!studio.wireframe) },
    { group: 'View', name: 'Skeleton', also: 'rig bones', run: () => studio.setShowSkeleton(!studio.showSkeleton) },
    { group: 'View', name: 'Ground grid', run: () => studio.setShowGrid(!studio.showGrid) },
    ...(v2||['body_male_alex','body_female_anya'].includes(studio.config.body.assetId)?expressionIds.map((id):Command=>({group:'Expression',name:expressions[id].label,run:()=>wearExpression(id)})):[]),
    ...(v2 ? [
      ...bodyPoseIds.map((id): Command => ({ group: 'Pose', name: bodyPoses[id].label, run: () => setPose(libraryPose(id), 'body:' + id) })),
      { group: 'Pose', name: 'Reset pose', run: () => setPose(restPose(), 'reset') },
      { group: 'Pose', name: 'Play or pause the animation', keys: 'Space', run: () => playPoses() },
    ] : []),
  ];
}

export const StudioSearch: React.FC<Parameters<typeof commands>[0] & { mode: 'search' | 'keys'; onClose: () => void }> = ({ mode, onClose, ...actions }) => {
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState(''), [at, setAt] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => commands(actions), []);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((c) => words.every((w) => `${c.group} ${c.name} ${c.also ?? ''}`.toLowerCase().includes(w)))
    .sort((a, b) => (words.length ? Number(b.name.toLowerCase().startsWith(words[0]!)) - Number(a.name.toLowerCase().startsWith(words[0]!)) : 0));
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const run = async (command?: Command) => {
    if (!command) return;
    onClose();
    const studio = useCreatorStore.getState();
    if (command.done && studio.errorMessage === COPY_ERROR_MESSAGE) {
      studio.setErrorMessage(null);
    }
    try {
      await command.run();
      if (command.done) {
        showTransientFeedback(useCreatorStore.getState().setSaveFeedback, command.done);
      }
    } catch (e) {
      if (command.done) {
        const current = useCreatorStore.getState();
        if (current.saveFeedback === command.done) {
          clearFeedbackTimer();
          current.setSaveFeedback(null);
        }
      }
      useCreatorStore.getState().setErrorMessage(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <dialog ref={dialog} data-testid="studio-search" aria-label={mode === 'keys' ? 'Keyboard shortcuts' : 'Search the studio'} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}
      className="mx-auto mt-[12vh] w-[min(560px,92vw)] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/50">
      {mode === 'keys' ? (
        <div className="p-4">
          <h2 className="mb-3 text-sm font-semibold">Keyboard shortcuts</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-xs">
            {shortcutList().map(([keys, what]) => <React.Fragment key={keys}><dt><kbd className="rounded border border-[var(--line)] bg-[var(--paper)] px-1.5 py-0.5 font-mono text-[11px]">{keys}</kbd></dt><dd className="text-[var(--muted)]">{what}</dd></React.Fragment>)}
          </dl>
        </div>
      ) : (
        <>
          <label className="flex items-center gap-2.5 border-b border-[var(--line)] px-4">
            <Search className="size-4 text-[var(--muted)]" />
            <input autoFocus data-testid="studio-search-input" role="combobox" aria-expanded aria-controls="studio-search-list" aria-autocomplete="list"
              aria-activedescendant={found.length ? `studio-search-option-${Math.min(at, found.length - 1)}` : undefined}
              aria-label="Search tools, poses and actions" placeholder="Search tools, poses and actions" value={query}
              onChange={(e) => { setQuery(e.target.value); setAt(0); }}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
                if (step && found.length) { e.preventDefault(); setAt((at + step + found.length) % found.length); }
                if (e.key === 'Enter') { e.preventDefault(); void run(found[at]); }
              }}
              className="w-full bg-transparent py-3.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]" />
          </label>
          {/* Polite status outside the listbox: result count, or that nothing
              matches, so a screen reader hears it without leaving the input. */}
          <p role="status" aria-live="polite" data-testid="studio-search-status" className="sr-only">
            {found.length ? `${found.length} result${found.length === 1 ? '' : 's'}` : `Nothing matches “${query}”.`}
          </p>
          <ul id="studio-search-list" ref={list} role="listbox" aria-label="Results" className="max-h-[52vh] overflow-y-auto p-1.5">
            {found.map((c, i) => (
              <li key={c.group + c.name} id={`studio-search-option-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => void run(c)}
                className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-xs aria-selected:bg-[#7C5CFF]/22">
                <span className="w-20 shrink-0 text-[10.5px] text-[var(--muted)]">{c.group}</span>{c.name}
                {c.keys && <kbd className="ml-auto font-mono text-[10.5px] text-[var(--muted)]">{c.keys}</kbd>}
              </li>
            ))}
            {!found.length && <li aria-hidden="true" className="px-3 py-6 text-center text-xs text-[var(--muted)]">Nothing matches “{query}”.</li>}
          </ul>
        </>
      )}
    </dialog>
  );
};

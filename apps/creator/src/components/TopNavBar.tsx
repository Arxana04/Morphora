import React, { useState } from 'react';
import {
  ArrowLeft,
  Download,
  FilePlus2,
  FolderOpen,
  Redo2,
  Save,
  Settings,
  Undo2,
  Upload,
} from 'lucide-react';
import { useCreatorStore } from '../store/useCreatorStore';
import { MorphoraLogo } from './MorphoraLogo';

interface TopNavBarProps {
  onNewCharacter: () => void;
  onOpenLibrary: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  devAnatomyEnabled?: boolean;
  onToggleDevAnatomy?: () => void;
  devSculptEnabled?: boolean;
  onToggleDevSculpt?: () => void;
  onOpenDevSection?: (section: 'anatomy' | 'sculpt' | 'skeleton' | 'weights' | 'measurements' | 'clothing' | 'animation') => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  onNewCharacter,
  onOpenLibrary,
  onOpenImport,
  onOpenExport,
  devAnatomyEnabled,
  onToggleDevAnatomy,
  devSculptEnabled,
  onToggleDevSculpt,
  onOpenDevSection,
}) => {
  const leave = React.useRef<HTMLDialogElement>(null);
  const config = useCreatorStore((s) => s.config);
  const hasUnsavedChanges = useCreatorStore((s) => s.hasUnsavedChanges);
  const undoCount = useCreatorStore((s) => s.undoStack.length);
  const redoCount = useCreatorStore((s) => s.redoStack.length);
  const dpr = useCreatorStore((s) => s.dpr);
  const viewportBackground = useCreatorStore((s) => s.viewportBackground);
  const showStats = useCreatorStore((s) => s.showStats);
  const gridColor = useCreatorStore((s) => s.gridColor);

  const setName = useCreatorStore((s) => s.setName);
  const returnToStartScreen = useCreatorStore((s) => s.returnToStartScreen);
  const saveCurrentCharacter = useCreatorStore((s) => s.saveCurrentCharacter);
  const undo = useCreatorStore((s) => s.undo);
  const redo = useCreatorStore((s) => s.redo);
  const setDpr = useCreatorStore((s) => s.setDpr);
  const setViewportBackground = useCreatorStore((s) => s.setViewportBackground);
  const setShowStats = useCreatorStore((s) => s.setShowStats);
  const setGridColor = useCreatorStore((s) => s.setGridColor);
  const setShowGrid = useCreatorStore((s) => s.setShowGrid);

  const [showSettings, setShowSettings] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const handleSave = async () => {
    try {
      await saveCurrentCharacter();
      setSaveFeedback('Saved');
      setTimeout(() => setSaveFeedback(null), 1600);
    } catch (err) {
      useCreatorStore
        .getState()
        .setErrorMessage(err instanceof Error ? err.message : 'Failed to save character.');
    }
  };

  return (
    <header className="h-11 shrink-0 border-b border-[#30333E] bg-[#171920] px-3 flex items-center justify-between gap-3">
      {/* Left: Logo + Character Name */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => {
            if (hasUnsavedChanges) leave.current?.showModal();
            else returnToStartScreen();
          }}
          className="shrink-0 px-2 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-xs text-[#F1F1F5] flex items-center gap-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back
        </button>
        <dialog ref={leave} aria-labelledby="leave-title"
          className="m-auto rounded-xl border border-[#494359] bg-[#1d1f29] p-5 text-[#f1f1f5] backdrop:bg-black/60">
          <h2 id="leave-title" className="font-semibold">Save changes before leaving?</h2>
          <p className="mt-2 text-sm text-[#c4bed2]">Discarding will lose your changes since the last save.</p>
          <div className="mt-5 flex justify-end gap-3 text-sm">
            <button onClick={() => leave.current?.close()}>Keep editing</button>
            <button className="text-[#ffabab]" onClick={returnToStartScreen}>Discard changes</button>
            <button className="rounded bg-[#6849aa] px-3 py-2" onClick={async () => {
              leave.current?.close();
              await handleSave();
              if (!useCreatorStore.getState().hasUnsavedChanges) returnToStartScreen();
            }}>Save and leave</button>
          </div>
        </dialog>
        <MorphoraLogo size="sm" />

        <span className="h-4 w-px bg-[#30333E]" />

        <div className="flex items-center gap-2 min-w-0">
          <label htmlFor="char-name-input" className="text-[11px] text-[#9296A5] shrink-0">
            Name
          </label>
          <input
            id="char-name-input"
            data-testid="character-name-input"
            type="text"
            value={config.name}
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
            className="min-w-0 w-44 bg-[#101116] border border-[#30333E] rounded px-2 py-1 text-xs text-[#F1F1F5] focus:outline-none focus:border-[#9275E8]"
          />
          {hasUnsavedChanges && (
            <span
              data-testid="unsaved-indicator"
              className="text-[10px] text-[#B5A2F4] shrink-0"
              title="Unsaved changes"
            >
              • Unsaved
            </span>
          )}
          {saveFeedback && (
            <span className="text-[10px] text-emerald-400 shrink-0">{saveFeedback}</span>
          )}
        </div>
      </div>

      {/* Right: Studio Actions */}
      <div className="flex items-center gap-1.5 relative">
        <button
          type="button"
          data-testid="btn-new-character"
          onClick={onNewCharacter}
          className="px-2 py-1 rounded text-xs text-[#F1F1F5] hover:bg-[#1D2029] border border-transparent hover:border-[#30333E] flex items-center gap-1.5 cursor-pointer"
          title="Select Base Archetype (Male / Female / Non-Human)"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-[#9296A5]" /> New
        </button>

        <button
          type="button"
          data-testid="btn-open-character"
          onClick={onOpenLibrary}
          className="px-2 py-1 rounded text-xs text-[#F1F1F5] hover:bg-[#1D2029] border border-transparent hover:border-[#30333E] flex items-center gap-1.5 cursor-pointer"
          title="Open Saved Character"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#9296A5]" /> Open
        </button>

        <button
          type="button"
          data-testid="btn-save-character"
          onClick={handleSave}
          className="px-2.5 py-1 rounded text-xs bg-[#1D2029] border border-[#30333E] hover:border-[#9275E8] text-[#F1F1F5] flex items-center gap-1.5 cursor-pointer"
          title="Save Character to Local Library"
        >
          <Save className="w-3.5 h-3.5 text-[#9275E8]" /> Save
        </button>

        <span className="h-4 w-px bg-[#30333E] mx-0.5" />

        <button
          type="button"
          data-testid="btn-undo"
          disabled={undoCount === 0}
          onClick={undo}
          className="p-1.5 rounded text-[#F1F1F5] hover:bg-[#1D2029] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          title={`Undo (${undoCount})`}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          data-testid="btn-redo"
          disabled={redoCount === 0}
          onClick={redo}
          className="p-1.5 rounded text-[#F1F1F5] hover:bg-[#1D2029] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          title={`Redo (${redoCount})`}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-[#30333E] mx-0.5" />

        <button
          type="button"
          data-testid="btn-import"
          onClick={onOpenImport}
          className="px-2 py-1 rounded text-xs text-[#F1F1F5] hover:bg-[#1D2029] border border-[#30333E] flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-[#9296A5]" /> Import
        </button>

        <button
          type="button"
          data-testid="btn-export"
          onClick={onOpenExport}
          className="px-2.5 py-1 rounded text-xs bg-[#9275E8] hover:bg-[#B5A2F4] text-[#101116] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5" /> Export
        </button>

        <button
          type="button"
          data-testid="btn-settings"
          onClick={() => setShowSettings((v) => !v)}
          className={`p-1.5 rounded border cursor-pointer ${
            showSettings
              ? 'border-[#9275E8] bg-[#1D2029] text-[#B5A2F4]'
              : 'border-transparent text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#1D2029]'
          }`}
          title="Viewport & Performance Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        {showSettings && (
          <div
            data-testid="settings-popover"
            className="absolute right-0 top-10 z-40 w-64 rounded border border-[#30333E] bg-[#171920] p-3 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#30333E] pb-1.5">
              <span className="text-xs font-medium text-[#F1F1F5]">Viewport Settings</span>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="text-[11px] text-[#9296A5] hover:text-[#F1F1F5] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#9296A5]">Device Pixel Ratio</span>
                <span className="font-mono text-[#F1F1F5]">{dpr.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={2}
                step={0.25}
                value={dpr}
                onChange={(e) => setDpr(Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-[#9296A5] block">Background Color</span>
              <div className="flex items-center gap-1.5">
                {['#101116', '#171920', '#232733', '#0a0b0e', '#2d313d'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setViewportBackground(hex)}
                    className={`w-5 h-5 rounded border cursor-pointer ${
                      viewportBackground === hex ? 'border-[#9275E8]' : 'border-[#30333E]'
                    }`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
                <input
                  aria-label="Custom viewport background"
                  type="color"
                  value={viewportBackground}
                  onChange={(e) => setViewportBackground(e.target.value)}
                  className="w-6 h-5 bg-transparent border border-[#30333E] rounded cursor-pointer"
                />
              </div>
            </div>

            <label className="flex items-center justify-between text-[11px] text-[#F1F1F5] cursor-pointer">
              <span>Show Render Statistics</span>
              <input
                type="checkbox"
                checked={showStats}
                onChange={(e) => setShowStats(e.target.checked)}
                className="accent-[#9275E8]"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] text-[#9296A5] block">Grid Color</span>
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                {(
                  [
                    ['default', 'Default'],
                    ['black', 'Black'],
                    ['white', 'White'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    data-testid={`settings-grid-color-${val}`}
                    onClick={() => {
                      setShowGrid(true);
                      setGridColor(val);
                    }}
                    className={`py-1 rounded border cursor-pointer ${
                      gridColor === val
                        ? 'border-[#9275E8] bg-[#9275E8]/20 text-[#F1F1F5] font-medium'
                        : 'border-[#30333E] bg-[#101116] text-[#9296A5] hover:text-[#F1F1F5]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {import.meta.env.DEV && onToggleDevAnatomy && (
              <div className="pt-2 border-t border-[#30333E] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#B5A2F4]">
                  Developer Options
                </div>
                <button className="text-xs text-[#c7adff] cursor-pointer" onClick={async()=>{
                  setShowSettings(false);
                  const {useHeadView}=await import('../head/HeadView');
                  useCreatorStore.getState().setSelectedCategory('face');
                  useHeadView.setState({batch:true});
                }}>Batch Head Editor</button>
                <label className="flex items-center justify-between text-[11px] text-[#F1F1F5] cursor-pointer">
                  <span>Anatomy View (Shift+A)</span>
                  <input
                    type="checkbox"
                    data-testid="toggle-anatomy-view"
                    checked={Boolean(devAnatomyEnabled)}
                    onChange={() => onToggleDevAnatomy()}
                    className="accent-[#9275E8]"
                  />
                </label>
                {onToggleDevSculpt && (
                  <label className="flex items-center justify-between text-[11px] text-[#F1F1F5] cursor-pointer">
                    <span>Mesh Sculpt (Shift+S)</span>
                    <input
                      type="checkbox"
                      data-testid="toggle-mesh-sculpt"
                      checked={Boolean(devSculptEnabled)}
                      onChange={() => onToggleDevSculpt()}
                      className="accent-[#9275E8]"
                    />
                  </label>
                )}
                {onOpenDevSection && (
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    {(
                      [
                        ['skeleton', 'Skeleton'],
                        ['weights', 'Skin Weights'],
                        ['measurements', 'Measurements'],
                        ['clothing', 'Clothing Diag'],
                        ['animation', 'Anim Diag'],
                      ] as const
                    ).map(([sec, lbl]) => (
                      <button
                        key={sec}
                        type="button"
                        data-testid={`dev-option-${sec}`}
                        onClick={() => {
                          onOpenDevSection(sec);
                          setShowSettings(false);
                        }}
                        className="px-1.5 py-1 rounded border border-[#30333E] bg-[#101116] hover:border-[#9275E8] text-[10px] text-left text-[#F1F1F5] cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};

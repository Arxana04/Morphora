import { Appearance, ThemeToggle } from './StudioTheme';
import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Download,
  FilePlus2,
  FolderOpen,
  Home,
  Redo2,
  Save,
  Search,
  Settings,
  Undo2,
  Upload,
} from 'lucide-react';
import { inMacApp, leaving } from '../desktop/app';
import { MorphoraWordmark } from '../brand/MorphoraLogo';
import { copyGameCode, downloadGlb } from '../runtime/exporting';
import { useCreatorStore } from '../store/useCreatorStore';
import { formatShortcut } from '../runtime/shortcuts';

interface TopNavBarProps {
  onOpenLibrary: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onSearch: () => void;
  devAnatomyEnabled?: boolean;
  onToggleDevAnatomy?: () => void;
  devSculptEnabled?: boolean;
  onToggleDevSculpt?: () => void;
  onOpenDevSection?: (section: 'anatomy' | 'sculpt' | 'skeleton' | 'weights' | 'measurements' | 'clothing' | 'animation') => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  onOpenLibrary,
  onOpenImport,
  onOpenExport,
  onSearch,
  devAnatomyEnabled,
  onToggleDevAnatomy,
  devSculptEnabled,
  onToggleDevSculpt,
  onOpenDevSection,
}) => {
  const config = useCreatorStore((s) => s.config);
  const hasUnsavedChanges = useCreatorStore((s) => s.hasUnsavedChanges);
  const undoCount = useCreatorStore((s) => s.undoStack.length);
  const redoCount = useCreatorStore((s) => s.redoStack.length);
  const dpr = useCreatorStore((s) => s.dpr);
  const { light } = React.useContext(Appearance);
  const background = useCreatorStore((s) => s.viewportBackground);
  const viewportBackground = light && background === '#0A0910' ? '#eeebf7' : background;
  const showStats = useCreatorStore((s) => s.showStats);
  const gridColor = useCreatorStore((s) => s.gridColor);

  const setName = useCreatorStore((s) => s.setName);
  const returnToStartScreen = useCreatorStore((s) => s.returnToStartScreen);
  const saveCharacterWithFeedback = useCreatorStore((s) => s.saveCharacterWithFeedback);
  const saveFeedback = useCreatorStore((s) => s.saveFeedback);
  const undo = useCreatorStore((s) => s.undo);
  const redo = useCreatorStore((s) => s.redo);
  const setDpr = useCreatorStore((s) => s.setDpr);
  const setViewportBackground = useCreatorStore((s) => s.setViewportBackground);
  const setShowStats = useCreatorStore((s) => s.setShowStats);
  const setGridColor = useCreatorStore((s) => s.setGridColor);
  const setShowGrid = useCreatorStore((s) => s.setShowGrid);
  const resetStudioPreferences = useCreatorStore((s) => s.resetStudioPreferences);

  // The name being typed stays here until it is kept, so the store's cleanup does not remove a
  // space before the next letter arrives. null means the box shows the saved name.
  const [draftName, setDraftName] = useState<string | null>(null);
  const keepName = (value: string | null) => {
    setDraftName(null);
    // An empty box keeps the last name, and an unchanged one adds no undo step.
    const typed = value?.trim();
    if (typed && typed !== config.name) setName(value!);
  };
  const onNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      keepName(draftName);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setDraftName(null);
    } else if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
      // The save shortcut runs after this, so it saves what is in the box.
      keepName(draftName);
    }
  };

  const [showSettings, setShowSettings] = useState(false);
  const settingsBtnRef = useRef<HTMLButtonElement>(null);
  const settingsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowSettings(false);
        settingsBtnRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !settingsMenuRef.current?.contains(target) &&
        !settingsBtnRef.current?.contains(target)
      ) {
        setShowSettings(false);
        // Wait for browser default focus handling so clicking another control keeps its focus.
        requestAnimationFrame(() => {
          if (!document.activeElement || document.activeElement === document.body) {
            settingsBtnRef.current?.focus();
          }
        });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [showSettings]);

  const ready = useCreatorStore((s) => Boolean(s.capabilities) && !s.isLoadingCharacter);
  const [busy, setBusy] = useState<'copy' | 'export' | null>(null);
  const [copied, setCopied] = useState(false);
  const run = async (what: 'copy' | 'export', job: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await job();
      if (what === 'copy') {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch (err) {
      useCreatorStore.getState().setErrorMessage(err instanceof Error ? err.message : 'That did not work.');
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    if (inMacApp()) return (await import('../desktop/desktop')).run('save');
    await saveCharacterWithFeedback();
  };

  return (
    <header className="editor-bar h-14 shrink-0 bg-[#07060b] px-4 flex items-center justify-between gap-3">
      {/* Left: Logo + Character Name */}
      <div className="flex items-center gap-3 min-w-0">
        <a
          href="#/"
          data-testid="studio-home-link"
          title="Morphora home"
          aria-label="Morphora home"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#A19CB5] hover:bg-white/[0.05] hover:text-[#F5F3FB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
        >
          <Home className="h-4 w-4" />
        </a>
        <button
          type="button"
          onClick={() => leaving(returnToStartScreen)}
          title="Back to start"
          className="rounded-md cursor-pointer hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
        >
          <MorphoraWordmark size={26} />
        </button>

        <span className="h-4 w-px bg-[#2A2638]" />

        <div className="flex items-center gap-2 min-w-0">
          <label htmlFor="char-name-input" className="text-[11px] text-[#A19CB5] shrink-0">
            Name
          </label>
          <input
            id="char-name-input"
            data-testid="character-name-input"
            type="text"
            value={draftName ?? config.name}
            maxLength={64}
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={onNameKeyDown}
            onBlur={() => keepName(draftName)}
            className="w-48 min-w-0 max-w-full bg-[#0F0D16] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-[#F5F3FB] focus:outline-none focus:border-[#7C5CFF] focus:ring-2 focus:ring-[#7C5CFF]/25"
          />
          {hasUnsavedChanges && (
            <span
              data-testid="unsaved-indicator"
              className="text-[10px] text-[#B4A2FF] shrink-0"
              title="Unsaved changes"
            >
              • Unsaved
            </span>
          )}
          <span role="status" aria-live="polite" data-testid="save-feedback" className="text-[10px] text-emerald-400 shrink-0">
            {saveFeedback ?? ''}
          </span>
        </div>
      </div>

      {/* Right: Studio Actions */}
      <div className="flex items-center gap-1.5 relative">
        <button
          type="button"
          data-testid="btn-new-character"
          onClick={() => leaving(returnToStartScreen)}
          className="h-8 px-2.5 rounded-lg text-xs text-[#F5F3FB] hover:bg-white/[0.05] flex items-center gap-1.5 cursor-pointer transition-colors"
          title="Select Base Archetype (Male / Female / Non-Human)"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-[#A19CB5]" /> New
        </button>

        <button
          type="button"
          data-testid="btn-open-character"
          onClick={onOpenLibrary}
          className="h-8 px-2.5 rounded-lg text-xs text-[#F5F3FB] hover:bg-white/[0.05] flex items-center gap-1.5 cursor-pointer transition-colors"
          title="Open Saved Character"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#A19CB5]" /> Open
        </button>

        <button
          type="button"
          data-testid="btn-save-character"
          onClick={handleSave}
          className="h-8 px-3 rounded-lg text-xs bg-white/[0.04] border border-white/[0.08] hover:border-[#7C5CFF]/60 text-[#F5F3FB] flex items-center gap-1.5 cursor-pointer transition-colors"
          title="Save Character to Local Library"
        >
          <Save className="w-3.5 h-3.5 text-[#7C5CFF]" /> Save
        </button>

        <span className="h-4 w-px bg-[#2A2638] mx-0.5" />

        <button
          type="button"
          data-testid="btn-undo"
          disabled={undoCount === 0}
          onClick={undo}
          className="grid h-8 w-8 place-items-center rounded-lg text-[#F5F3FB] hover:bg-white/[0.05] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          title={`Undo (${undoCount})`}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          data-testid="btn-redo"
          disabled={redoCount === 0}
          onClick={redo}
          className="grid h-8 w-8 place-items-center rounded-lg text-[#F5F3FB] hover:bg-white/[0.05] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          title={`Redo (${redoCount})`}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-[#2A2638] mx-0.5" />

        <button
          type="button"
          data-testid="btn-import" title="Import character"
          onClick={onOpenImport}
          className="h-8 px-3 rounded-lg text-xs text-[#F5F3FB] hover:bg-white/[0.05] border border-white/[0.08] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-[#A19CB5]" /> Import
        </button>

        <button
          type="button"
          data-testid="copy-code-btn"
          disabled={!!busy}
          onClick={() => void run('copy', copyGameCode)}
          title="Copy three.js code that loads this character's GLB and plays its animations"
          className="h-8 px-3 rounded-lg text-xs text-[#F5F3FB] hover:bg-white/[0.05] border border-white/[0.08] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Code2 className="w-3.5 h-3.5 text-[#A19CB5]" />} {copied ? 'Copied' : 'Copy code'}
        </button>

        <div className="flex">
          <button
            type="button"
            data-testid="export-glb-btn"
            disabled={!!busy || !ready}
            onClick={() => void run('export', downloadGlb)}
            title="Download a rigged, animated GLB for games and Blender"
            className="btn-primary h-8 pl-3 pr-2.5 rounded-l-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" /> {busy === 'export' ? 'Exporting…' : ready ? 'Export GLB' : 'Loading…'}
          </button>
          <button
            type="button"
            data-testid="btn-export"
            title="All export options"
            aria-label="All export options"
            onClick={onOpenExport}
            className="btn-primary h-8 px-1.5 rounded-r-lg border-l border-white/30 cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          data-testid="btn-search"
          onClick={onSearch}
          title={`Search tools and actions (${formatShortcut('K')})`}
          aria-label="Search tools and actions"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#1A1724] cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
        <ThemeToggle />
        <button
          ref={settingsBtnRef}
          type="button"
          data-testid="btn-settings"
          aria-expanded={showSettings}
          aria-controls="viewport-settings-menu"
          onClick={() => setShowSettings((v) => !v)}
          className={`grid h-8 w-8 place-items-center rounded-lg border cursor-pointer transition-colors ${
            showSettings
              ? 'border-[#7C5CFF] bg-[#1A1724] text-[#B4A2FF]'
              : 'border-transparent text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#1A1724]'
          }`}
          title="Viewport & Performance Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        {showSettings && (
          <div
            ref={settingsMenuRef}
            id="viewport-settings-menu"
            role="dialog"
            aria-label="Viewport settings"
            data-testid="settings-popover"
            className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-white/[0.08] bg-[#110F18]/95 backdrop-blur-xl p-3.5 shadow-2xl shadow-black/50 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#2A2638] pb-1.5">
              <span className="text-xs font-medium text-[#F5F3FB]">Viewport Settings</span>
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  settingsBtnRef.current?.focus();
                }}
                className="text-[11px] text-[#A19CB5] hover:text-[#F5F3FB] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <label htmlFor="settings-dpr-slider" className="text-[#A19CB5]">
                  Device Pixel Ratio
                </label>
                <span className="font-mono text-[#F5F3FB]">{dpr.toFixed(2)}x</span>
              </div>
              <input
                id="settings-dpr-slider"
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
              <span className="text-[11px] text-[#A19CB5] block">Background Color</span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['#0A0910', 'Dark obsidian'],
                    ['#232733', 'Dark slate'],
                    ['#746e89', 'Muted violet'],
                    ['#eeebf7', 'Soft lavender'],
                    ['#ffffff', 'White'],
                  ] as const
                ).map(([hex, label]) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Background color: ${label}`}
                    aria-pressed={viewportBackground === hex}
                    onClick={() => setViewportBackground(hex)}
                    className={`w-5 h-5 rounded border cursor-pointer ${
                      viewportBackground === hex ? 'border-[#7C5CFF]' : 'border-[#2A2638]'
                    }`}
                    style={{ backgroundColor: hex }}
                    title={label}
                  />
                ))}
                <input
                  aria-label="Custom viewport background"
                  type="color"
                  value={viewportBackground}
                  onChange={(e) => setViewportBackground(e.target.value)}
                  className="w-6 h-5 bg-transparent border border-[#2A2638] rounded cursor-pointer"
                />
              </div>
            </div>

            <label className="flex items-center justify-between text-[11px] text-[#F5F3FB] cursor-pointer">
              <span>Show Render Statistics</span>
              <input
                type="checkbox"
                checked={showStats}
                onChange={(e) => setShowStats(e.target.checked)}
                className="accent-[#7C5CFF]"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] text-[#A19CB5] block">Grid Color</span>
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
                    aria-label={`Grid color: ${lbl}`}
                    aria-pressed={gridColor === val}
                    onClick={() => {
                      setShowGrid(true);
                      setGridColor(val);
                    }}
                    className={`py-1 rounded border cursor-pointer ${
                      gridColor === val
                        ? 'border-[#7C5CFF] bg-[#7C5CFF]/20 text-[#F5F3FB] font-medium'
                        : 'border-[#2A2638] bg-[#07060b] text-[#A19CB5] hover:text-[#F5F3FB]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#2A2638]">
              <button
                type="button"
                data-testid="settings-reset"
                onClick={resetStudioPreferences}
                className="w-full py-1.5 rounded-lg border border-[#2A2638] bg-[#07060b] text-[11px] font-medium text-[#F5F3FB] hover:border-[#7C5CFF] hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF] cursor-pointer transition-colors"
              >
                Reset
              </button>
            </div>

            {import.meta.env.DEV && onToggleDevAnatomy && (
              <div className="pt-2 border-t border-[#2A2638] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#B4A2FF]">
                  Developer Options
                </div>
                <label className="flex items-center justify-between text-[11px] text-[#F5F3FB] cursor-pointer">
                  <span>Anatomy View (Shift+A)</span>
                  <input
                    type="checkbox"
                    data-testid="toggle-anatomy-view"
                    checked={Boolean(devAnatomyEnabled)}
                    onChange={() => onToggleDevAnatomy()}
                    className="accent-[#7C5CFF]"
                  />
                </label>
                {onToggleDevSculpt && (
                  <label className="flex items-center justify-between text-[11px] text-[#F5F3FB] cursor-pointer">
                    <span>Mesh Sculpt (Shift+S)</span>
                    <input
                      type="checkbox"
                      data-testid="toggle-mesh-sculpt"
                      checked={Boolean(devSculptEnabled)}
                      onChange={() => onToggleDevSculpt()}
                      className="accent-[#7C5CFF]"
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
                        className="px-1.5 py-1 rounded border border-[#2A2638] bg-[#07060b] hover:border-[#7C5CFF] text-[10px] text-left text-[#F5F3FB] cursor-pointer"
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

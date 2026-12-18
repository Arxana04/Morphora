import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Columns2,
  Eye,
  FlipHorizontal2,
  Grid,
  History,
  Redo2,
  RotateCcw,
  Save,
  ShieldCheck,
  Shirt,
  Undo2,
  X,
} from 'lucide-react';
import { useCreatorStore } from '../store/useCreatorStore';
import { saveSculptPreset } from './SculptPersistence';
import type { SessionResetOptions } from './SculptSession';
import { useSculptStore } from './useSculptStore';
import type { BeforeAfterCompareMode, SculptViewportMode } from './types';

interface SculptTopBarProps {
  onExitSculpt: () => void;
}

export const SculptTopBar: React.FC<SculptTopBarProps> = ({ onExitSculpt }) => {
  const session = useSculptStore((s) => s.session);
  const canUndo = useSculptStore((s) => s.canUndo);
  const canRedo = useSculptStore((s) => s.canRedo);
  const viewportMode = useSculptStore((s) => s.viewportMode);
  const keepOriginalSkin = useSculptStore((s) => s.keepOriginalSkin);
  const wireframeOverlay = useSculptStore((s) => s.wireframeOverlay);
  const symmetry = useSculptStore((s) => s.symmetry);
  const beforeAfterMode = useSculptStore((s) => s.beforeAfterMode);
  const showHistoryPanel = useSculptStore((s) => s.showHistoryPanel);
  const selectedVertexCount = useSculptStore((s) => s.selectedVertexCount);
  const hasUnsavedChanges = useSculptStore((s) => s.hasUnsavedChanges);
  const validationReport = useSculptStore((s) => s.validationReport);

  const set = useSculptStore((s) => s.set);
  const setSymmetry = useSculptStore((s) => s.setSymmetry);
  const syncFromSession = useSculptStore((s) => s.syncFromSession);
  const setAppliedForCharacter = useSculptStore((s) => s.setAppliedForCharacter);
  const setApprovedBaseForAsset = useSculptStore((s) => s.setApprovedBaseForAsset);

  const [resetMenuOpen, setResetMenuOpen] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [pendingFullReset, setPendingFullReset] = useState<SessionResetOptions['scope'] | null>(null);

  const handleUndo = () => {
    if (!session) return;
    if (session.undo()) syncFromSession(session);
  };

  const handleRedo = () => {
    if (!session) return;
    if (session.redo()) syncFromSession(session);
  };

  const runReset = (scope: SessionResetOptions['scope'], skipConfirm = false) => {
    if (!session) return;
    if (
      !skipConfirm &&
      (scope === 'allSculptLayers' || scope === 'sessionStart' || scope === 'originalCharacter')
    ) {
      setPendingFullReset(scope);
      setResetMenuOpen(false);
      return;
    }
    try {
      session.performReset({ scope });
      syncFromSession(session);
      set({ statusBanner: `Reset completed (${scope}). Undoable via Ctrl/Cmd+Z.` });
    } catch (err) {
      set({ statusBanner: err instanceof Error ? err.message : 'Reset failed.' });
    }
    setResetMenuOpen(false);
  };

  const handleValidate = async () => {
    if (!session) return;
    const report = await session.runFullValidation();
    syncFromSession(session);
    set({
      activeTab: 'validation',
      statusBanner: `Validation ${report.status.toUpperCase()}: ${report.issues.length} issue(s) (${report.checkedAtMs} ms).`,
    });
  };

  const handleSave = async (kind: 'draft' | 'preset' | 'approved_base') => {
    if (!session) return;
    const report = await session.runFullValidation();
    if (kind === 'approved_base' && (!report.canApprove || !session.provenance.editableApproved)) {
      set({
        activeTab: 'validation',
        statusBanner: 'Approval requires verified body provenance and passing validation.',
      });
      setSaveMenuOpen(false);
      return;
    }
    const defaultLabel =
      kind === 'draft'
        ? `${session.instance.config.name} Draft`
        : kind === 'approved_base'
          ? `${session.instance.config.name} Approved Base`
          : presetName.trim() || `${session.instance.config.name} Refined`;
    const record = session.buildPresetRecord(defaultLabel, kind);
    await saveSculptPreset(record);
    session.markSaved(record);
    if (kind === 'approved_base') {
      setApprovedBaseForAsset(session.instance.config.body.assetId, record);
    }
    setPresetName('');
    setSaveMenuOpen(false);
    syncFromSession(session);
    set({ statusBanner: `Saved "${record.name}" (${kind}).` });
  };

  const handleApply = async () => {
    if (!session) return;
    const report = await session.runFullValidation();
    if (!report.canApprove) {
      set({
        activeTab: 'validation',
        statusBanner: 'Cannot apply invalid (Red) geometry to character creator.',
      });
      return;
    }
    const snap = session.buildAppliedSnapshot();
    setAppliedForCharacter(session.instance.config.characterId, snap);
    session.markSaved();
    useCreatorStore.setState({ hasUnsavedChanges: true });
    syncFromSession(session);
    set({ statusBanner: 'Validated sculpt applied to active character instance.' });
  };

  const handleRequestExit = () => {
    if (hasUnsavedChanges) {
      set({ unsavedExitModalOpen: true });
    } else {
      onExitSculpt();
    }
  };

  const modeButtons: Array<{ id: SculptViewportMode; label: string; icon?: React.ComponentType<{ className?: string }> }> = [
    { id: 'solid', label: 'Solid' },
    { id: 'clay', label: 'Clay' },
    { id: 'textured', label: 'Textured' },
    { id: 'wireframe', label: 'Wireframe', icon: Grid },
    { id: 'clothing', label: 'Clothing', icon: Shirt },
    { id: 'xray', label: 'X-Ray', icon: Eye },
  ];

  return (
    <div
      data-testid="sculpt-top-toolbar"
      className="shrink-0 h-10 border-b border-[#30333E] bg-[#14131D] px-2.5 flex items-center justify-between gap-2 text-[11px] select-none relative z-30"
    >
      {/* Left: Undo / Redo / Reset / Before-After / Symmetry */}
      <div className="flex items-center gap-1">
        <span className="px-1.5 py-0.5 rounded bg-[#9275E8]/20 text-[#B5A2F4] text-[10px] font-semibold uppercase tracking-wider mr-1">
          Mesh Sculpt
        </span>

        <button
          type="button"
          data-testid="sculpt-undo-btn"
          disabled={!canUndo}
          onClick={handleUndo}
          title="Undo (Cmd/Ctrl+Z)"
          className="px-2 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" /> Undo
        </button>

        <button
          type="button"
          data-testid="sculpt-redo-btn"
          disabled={!canRedo}
          onClick={handleRedo}
          title="Redo (Cmd/Ctrl+Shift+Z)"
          className="px-2 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" /> Redo
        </button>

        <button
          type="button"
          data-testid="sculpt-history-toggle"
          onClick={() => set({ showHistoryPanel: !showHistoryPanel })}
          title="History Panel"
          className={`p-1.5 rounded border cursor-pointer ${
            showHistoryPanel ? 'border-[#9275E8] bg-[#9275E8]/20 text-[#B5A2F4]' : 'border-[#30333E] bg-[#1D2029] text-[#9296A5]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
        </button>

        {/* Reset Menu */}
        <div className="relative">
          <button
            type="button"
            data-testid="sculpt-reset-btn"
            onClick={() => setResetMenuOpen((v) => !v)}
            className="px-2 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-[#B5A2F4]" />
            <span>Reset</span>
            <ChevronDown className="w-3 h-3" />
          </button>
          {resetMenuOpen && (
            <div
              data-testid="sculpt-reset-menu"
              className="absolute left-0 top-8 w-56 rounded border border-[#30333E] bg-[#171920] shadow-xl py-1 z-50"
            >
              <button
                type="button"
                disabled={selectedVertexCount === 0}
                onClick={() => runReset('selectedVertices')}
                className="w-full px-3 py-1.5 text-left text-[11px] hover:bg-[#30333E]/60 disabled:opacity-40 cursor-pointer"
              >
                Reset Selected Vertices ({selectedVertexCount})
              </button>
              <button
                type="button"
                disabled={selectedVertexCount === 0}
                onClick={() => runReset('selectedRegion')}
                className="w-full px-3 py-1.5 text-left text-[11px] hover:bg-[#30333E]/60 disabled:opacity-40 cursor-pointer"
              >
                Reset Selected Region (Smooth Blend)
              </button>
              <button
                type="button"
                onClick={() => runReset('currentLayer')}
                className="w-full px-3 py-1.5 text-left text-[11px] hover:bg-[#30333E]/60 cursor-pointer"
              >
                Reset Current Layer
              </button>
              <div className="my-1 border-t border-[#30333E]" />
              <button
                type="button"
                onClick={() => runReset('allSculptLayers')}
                className="w-full px-3 py-1.5 text-left text-[11px] text-amber-200 hover:bg-[#30333E]/60 cursor-pointer"
              >
                Reset All Sculpt Layers
              </button>
              <button
                type="button"
                onClick={() => runReset('sessionStart')}
                className="w-full px-3 py-1.5 text-left text-[11px] text-amber-200 hover:bg-[#30333E]/60 cursor-pointer"
              >
                Reset to Session Start
              </button>
              <button
                type="button"
                data-testid="sculpt-reset-original"
                onClick={() => runReset('originalCharacter')}
                className="w-full px-3 py-1.5 text-left text-[11px] text-red-300 hover:bg-[#30333E]/60 cursor-pointer"
              >
                Reset to Original Character
              </button>
              {session?.getLastSavedPreset() && (
                <button
                  type="button"
                  onClick={() => runReset('savedPreset')}
                  className="w-full px-3 py-1.5 text-left text-[11px] text-[#B5A2F4] hover:bg-[#30333E]/60 cursor-pointer"
                >
                  Reset to Saved Preset
                </button>
              )}
            </div>
          )}
        </div>

        <span className="h-4 w-px bg-[#30333E] mx-0.5" />

        {/* Symmetry */}
        <button
          type="button"
          data-testid="sculpt-symmetry-toggle"
          onClick={() => setSymmetry({ enabled: !symmetry.enabled })}
          title="Toggle Bilateral Symmetry (X-Mirror)"
          className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer ${
            symmetry.enabled
              ? 'border-[#9275E8] bg-[#9275E8]/25 text-[#F1F1F5]'
              : 'border-[#30333E] bg-[#1D2029] text-[#9296A5]'
          }`}
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" /> Sym
        </button>

        {/* Before / After */}
        <div className="flex items-center gap-1 bg-[#1D2029] border border-[#30333E] rounded px-1.5 py-0.5">
          <Columns2 className="w-3 h-3 text-[#B5A2F4]" />
          <select
            aria-label="Before and After comparison"
            data-testid="sculpt-before-after"
            value={beforeAfterMode}
            onChange={(e) => set({ beforeAfterMode: e.target.value as BeforeAfterCompareMode })}
            className="bg-transparent text-[11px] text-[#F1F1F5] focus:outline-none cursor-pointer"
          >
            <option value="off" className="bg-[#171920]">Compare: Off</option>
            <option value="original" className="bg-[#171920]">Before: Original</option>
            <option value="sessionStart" className="bg-[#171920]">Before: Session Start</option>
            <option value="split" className="bg-[#171920]">Split Screen</option>
          </select>
        </div>
      </div>

      {/* Center: Synchronized Viewport Modes */}
      <div className="flex items-center gap-1 bg-[#101116] border border-[#30333E] rounded p-0.5">
        {modeButtons.map((m) => {
          const active = viewportMode === m.id && !(keepOriginalSkin && (m.id === 'clay' || m.id === 'solid'));
          return (
            <button
              key={m.id}
              type="button"
              data-testid={`sculpt-mode-${m.id}`}
              onClick={() =>
                set({
                  viewportMode: m.id,
                  keepOriginalSkin: m.id === 'clay' || m.id === 'solid' || m.id === 'wireframe' || m.id === 'xray' ? false : keepOriginalSkin,
                })
              }
              className={`px-2 py-0.5 rounded text-[11px] cursor-pointer transition-colors ${
                active
                  ? 'bg-[#9275E8] text-[#101116] font-semibold'
                  : 'text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#1D2029]'
              }`}
            >
              {m.label}
            </button>
          );
        })}
        <button
          type="button"
          data-testid="sculpt-keep-original-skin"
          title="Keep character original skin color and textures shown instead of Clay"
          onClick={() => set({ keepOriginalSkin: !keepOriginalSkin })}
          className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer transition-colors ${
            keepOriginalSkin
              ? 'border-[#B5A2F4] bg-[#9275E8]/25 text-[#F1F1F5] font-medium'
              : 'border-transparent text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#1D2029]'
          }`}
        >
          Original Skin
        </button>
        <button
          type="button"
          title="Toggle Wireframe Overlay"
          onClick={() => set({ wireframeOverlay: !wireframeOverlay })}
          className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
            wireframeOverlay
              ? 'border-[#B5A2F4] bg-[#9275E8]/20 text-[#B5A2F4]'
              : 'border-transparent text-[#9296A5] hover:text-[#F1F1F5]'
          }`}
        >
          +Wire
        </button>
      </div>

      {/* Right: Validate / Save / Apply / Exit */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-testid="sculpt-validate-btn"
          onClick={() => void handleValidate()}
          className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer ${
            validationReport?.status === 'red'
              ? 'border-red-500/60 bg-red-500/15 text-red-200'
              : validationReport?.status === 'yellow'
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                : 'border-[#30333E] bg-[#1D2029] text-emerald-300 hover:border-[#9275E8]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" /> Validate
        </button>

        {/* Save dropdown */}
        <div className="relative">
          <button
            type="button"
            data-testid="sculpt-save-btn"
            onClick={() => setSaveMenuOpen((v) => !v)}
            className="px-2 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#B5A2F4]" />
            <span>Save</span>
            <ChevronDown className="w-3 h-3" />
          </button>
          {saveMenuOpen && (
            <div className="absolute right-0 top-8 w-64 rounded border border-[#30333E] bg-[#171920] p-2.5 shadow-xl space-y-2 z-50">
              <input
                type="text"
                placeholder="Preset name (e.g. Alex Refined)"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                className="w-full bg-[#101116] border border-[#30333E] rounded px-2 py-1 text-[11px] text-[#F1F1F5]"
              />
              <button
                type="button"
                onClick={() => void handleSave('draft')}
                className="w-full px-2.5 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-left text-[11px] cursor-pointer"
              >
                Save Draft
              </button>
              <button
                type="button"
                data-testid="sculpt-save-preset-confirm"
                onClick={() => void handleSave('preset')}
                className="w-full px-2.5 py-1 rounded bg-[#9275E8]/25 border border-[#9275E8] hover:bg-[#9275E8]/35 text-left text-[11px] text-[#F1F1F5] cursor-pointer"
              >
                Save as New Preset
              </button>
              <button
                type="button"
                onClick={() => void handleSave('approved_base')}
                className="w-full px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-left text-[11px] text-emerald-200 cursor-pointer"
              >
                Set as Approved Base (DEV)
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="sculpt-apply-btn"
          onClick={() => void handleApply()}
          className="px-2.5 py-1 rounded bg-[#9275E8] hover:bg-[#B5A2F4] text-[#101116] font-semibold flex items-center gap-1 cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" /> Apply
        </button>

        <button
          type="button"
          data-testid="sculpt-exit-btn"
          onClick={handleRequestExit}
          title="Exit Mesh Sculpt"
          className="p-1 rounded border border-[#30333E] bg-[#1D2029] text-[#9296A5] hover:text-[#F1F1F5] hover:border-[#9275E8] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Full Reset Confirmation Dialog */}
      {pendingFullReset && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-80 rounded-lg border border-[#30333E] bg-[#171920] p-4 space-y-3 shadow-2xl">
            <h3 className="text-xs font-semibold text-[#F1F1F5]">Confirm Reset ({pendingFullReset})</h3>
            <p className="text-[11px] text-[#9296A5] leading-relaxed">
              This will revert sculpted geometry for the selected scope. The original GLB asset remains untouched,
              saved presets are preserved, and this reset can be undone with Cmd/Ctrl+Z.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingFullReset(null)}
                className="px-3 py-1 rounded border border-[#30333E] text-[11px] text-[#9296A5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="sculpt-confirm-reset-btn"
                onClick={() => {
                  const sc = pendingFullReset;
                  setPendingFullReset(null);
                  runReset(sc, true);
                }}
                className="px-3 py-1 rounded bg-[#9275E8] text-[#101116] font-semibold text-[11px] cursor-pointer flex items-center gap-1"
              >
                <Check className="w-3 h-3" /> Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

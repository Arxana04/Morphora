import React, { useEffect } from 'react';
import { saveSculptPreset } from './SculptPersistence';
import { SculptHistoryPanel } from './SculptHistoryPanel';
import { SculptInspector } from './SculptInspector';
import { SculptStatusBar } from './SculptStatusBar';
import { SculptToolbar } from './SculptToolbar';
import { SculptTopBar } from './SculptTopBar';
import { useSculptStore } from './useSculptStore';

interface MeshSculptWorkspaceProps {
  children: React.ReactNode; // Viewport3D mounted in center
  onExitSculpt: () => void;
}

/**
 * Full Developer Mesh Sculpt Workspace wrapping the 3D viewport with:
 * - SculptTopBar (Undo, Redo, Reset, Before/After, Symmetry, Viewport Modes, Validate, Save, Apply, Exit)
 * - SculptToolbar (Left tool palette)
 * - SculptHistoryPanel (optional left history drawer)
 * - Viewport3D (center focus)
 * - SculptInspector (Right context-sensitive inspector)
 * - SculptStatusBar (Bottom telemetry bar)
 * - Unsaved changes modal & Sculpt keyboard shortcuts (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y, Esc, [ / ])
 */
export const MeshSculptWorkspace: React.FC<MeshSculptWorkspaceProps> = ({
  children,
  onExitSculpt,
}) => {
  const session = useSculptStore((s) => s.session);
  const unsavedExitModalOpen = useSculptStore((s) => s.unsavedExitModalOpen);
  const set = useSculptStore((s) => s.set);
  const syncFromSession = useSculptStore((s) => s.syncFromSession);
  const setAppliedForCharacter = useSculptStore((s) => s.setAppliedForCharacter);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (!session) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          if (session.redo()) syncFromSession(session);
        } else {
          if (session.undo()) syncFromSession(session);
        }
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        if (session.redo()) syncFromSession(session);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        session.cancelBrushStroke();
        syncFromSession(session);
        return;
      }
      if (e.key === '[') {
        const cur = useSculptStore.getState().brush.radius;
        useSculptStore.getState().setBrush({ radius: Math.max(0.005, cur * 0.85) });
        return;
      }
      if (e.key === ']') {
        const cur = useSculptStore.getState().brush.radius;
        useSculptStore.getState().setBrush({ radius: Math.min(0.3, cur * 1.15) });
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [session, syncFromSession]);

  const handleModalApply = async () => {
    if (!session) return;
    const report = await session.runFullValidation();
    if (!report.canApprove) {
      set({
        unsavedExitModalOpen: false,
        activeTab: 'validation',
        statusBanner: 'Cannot apply invalid (Red) geometry. Resolve errors or discard changes.',
      });
      return;
    }
    setAppliedForCharacter(session.instance.config.characterId, session.buildAppliedSnapshot());
    session.markSaved();
    set({ unsavedExitModalOpen: false });
    onExitSculpt();
  };

  const handleModalSavePreset = async () => {
    if (!session) return;
    if (!(await session.runFullValidation()).canApprove) {
      set({ unsavedExitModalOpen: false, statusBanner: 'Resolve validation errors before applying.' });
      return;
    }
    const record = session.buildPresetRecord(`${session.instance.config.name} Refined`, 'preset');
    await saveSculptPreset(record);
    setAppliedForCharacter(session.instance.config.characterId, session.buildAppliedSnapshot());
    session.markSaved(record);
    set({ unsavedExitModalOpen: false });
    onExitSculpt();
  };

  const handleModalDiscard = () => {

    set({ unsavedExitModalOpen: false });
    onExitSculpt();
  };

  return (
    <div data-testid="mesh-sculpt-workspace" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <SculptTopBar onExitSculpt={onExitSculpt} />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <SculptToolbar />
        <SculptHistoryPanel />
        <div className="flex-1 min-w-0 h-full flex flex-col relative">{children}</div>
        <SculptInspector />
      </div>

      <SculptStatusBar />

      {unsavedExitModalOpen && (
        <div
          data-testid="sculpt-unsaved-exit-modal"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="w-96 rounded-lg border border-[#2A2638] bg-[#0F0D16] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-semibold text-[#F5F3FB]">Unsaved Sculpt Changes</h3>
            <p className="text-xs text-[#A19CB5] leading-relaxed">
              You have unsaved geometry or rigging changes in this Mesh Sculpt session.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="sculpt-exit-apply"
                onClick={() => void handleModalApply()}
                className="py-1.5 px-3 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-xs cursor-pointer"
              >
                Apply Changes
              </button>
              <button
                type="button"
                data-testid="sculpt-exit-save-preset"
                onClick={() => void handleModalSavePreset()}
                className="py-1.5 px-3 rounded border border-[#7C5CFF] bg-[#7C5CFF]/20 text-[#F5F3FB] text-xs cursor-pointer"
              >
                Save as Preset
              </button>
              <button
                type="button"
                data-testid="sculpt-exit-discard"
                onClick={handleModalDiscard}
                className="py-1.5 px-3 rounded border border-red-500/40 bg-red-500/15 text-red-200 text-xs cursor-pointer"
              >
                Discard Changes
              </button>
              <button
                type="button"
                data-testid="sculpt-exit-continue"
                onClick={() => set({ unsavedExitModalOpen: false })}
                className="py-1.5 px-3 rounded border border-[#2A2638] bg-[#17141F] text-[#F5F3FB] text-xs cursor-pointer"
              >
                Continue Editing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

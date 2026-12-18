import React, { useEffect, useRef, useState } from 'react';
import { BottomToolbar } from './components/BottomToolbar';
import { CategorySidebar } from './components/CategorySidebar';
import { ExportModal, ImportModal, SavedLibraryModal } from './components/Modals';
import { PropertiesInspector } from './components/PropertiesInspector';
import { StartScreen } from './components/StartScreen';
import { TopNavBar } from './components/TopNavBar';
import { Viewport3D } from './components/Viewport3D';
import { useCreatorStore } from './store/useCreatorStore';

/** The character studio (route `#/studio`). Loaded on demand. */
const Studio: React.FC = () => {
  const [leftWidth, setLeftWidth] = useState(210);
  const [rightWidth, setRightWidth] = useState(320);
  const [modal, setModal] = useState<'library' | 'import' | 'export' | null>(null);

  const draggingRef = useRef<'left' | 'right' | null>(null);

  const hasEnteredStudio = useCreatorStore((s) => s.hasEnteredStudio);
  const refreshSavedCharacters = useCreatorStore((s) => s.refreshSavedCharacters);
  const saveCurrentCharacter = useCreatorStore((s) => s.saveCurrentCharacter);
  const undo = useCreatorStore((s) => s.undo);
  const redo = useCreatorStore((s) => s.redo);

  useEffect(() => {
    void refreshSavedCharacters();
  }, [refreshSavedCharacters]);

  // Global keyboard shortcuts for Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!hasEnteredStudio) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasEnteredStudio, undo, redo]);

  // Resizable panel drag handlers
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (draggingRef.current === 'left') {
        setLeftWidth(Math.min(320, Math.max(170, e.clientX)));
      } else if (draggingRef.current === 'right') {
        setRightWidth(Math.min(440, Math.max(270, window.innerWidth - e.clientX)));
      }
    };
    const onMouseUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  return (
    <>
      {!hasEnteredStudio ? (
        <StartScreen
          onOpenLibrary={() => setModal('library')}
          onOpenImport={() => setModal('import')}
        />
      ) : (
        <div className="h-screen w-screen flex flex-col bg-[#07060b] text-[#F5F3FB] overflow-hidden">
          <TopNavBar
            onOpenLibrary={() => setModal('library')}
            onOpenImport={() => setModal('import')}
            onOpenExport={() => setModal('export')}
          />

          <main className="flex-1 min-h-0 flex overflow-hidden px-2 pb-2">
            <CategorySidebar width={leftWidth} />

            {/* Left Resize Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={() => {
                draggingRef.current = 'left';
              }}
              className="group w-2 shrink-0 flex justify-center cursor-col-resize"
            >
              <span className="my-6 w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-[#7C5CFF]/70" />
            </div>

            <Viewport3D
              onQuickSave={() => void saveCurrentCharacter()}
              onQuickExport={() => setModal('export')}
            />

            {/* Right Resize Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={() => {
                draggingRef.current = 'right';
              }}
              className="group w-2 shrink-0 flex justify-center cursor-col-resize"
            >
              <span className="my-6 w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-[#7C5CFF]/70" />
            </div>

            <PropertiesInspector width={rightWidth} />
          </main>

          <BottomToolbar />
        </div>
      )}

      {modal === 'library' && <SavedLibraryModal onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportModal onClose={() => setModal(null)} />}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
    </>
  );
};

export default Studio;

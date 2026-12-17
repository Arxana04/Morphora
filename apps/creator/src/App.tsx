import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { BottomToolbar } from './components/BottomToolbar';
import { CategorySidebar } from './components/CategorySidebar';
import { ExportModal, ImportModal, SavedLibraryModal } from './components/Modals';
import { MorphoraIntroSplash } from './components/MorphoraIntroSplash';
import { PropertiesInspector } from './components/PropertiesInspector';
import { HomeScreen } from './components/HomeScreen';
import { StartScreen } from './components/StartScreen';
import { TopNavBar } from './components/TopNavBar';
import { Viewport3D } from './components/Viewport3D';
import { useMotion } from './runtime/alexMotion';
import { useCreatorStore } from './store/useCreatorStore';

export const App: React.FC = () => {
  const [leftWidth, setLeftWidth] = useState(210);
  const [rightWidth, setRightWidth] = useState(320);
  const [modal, setModal] = useState<'library' | 'import' | 'export' | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [preStudioView, setPreStudioView] = useState<'home' | 'create'>('home');
  const [devInstance, setDevInstance] = useState<CharacterInstance | null>(null);
  const [devAnatomyOpen, setDevAnatomyOpen] = useState(false);
  const [devAnatomyClay, setDevAnatomyClay] = useState(false);
  const [devAnatomyMod, setDevAnatomyMod] = useState<null | {
    AnatomyInspector: React.ComponentType<{
      instance: CharacterInstance | null;
      cameraProjection: 'perspective' | 'orthographic';
      setCameraProjection: (p: 'perspective' | 'orthographic') => void;
    }>;
    useAnatomyStore: typeof import('./anatomy/useAnatomyStore').useAnatomyStore;
  }>(null);

  const cameraProjection = useCreatorStore((s) => s.cameraProjection);
  const setCameraProjection = useCreatorStore((s) => s.setCameraProjection);

  const draggingRef = useRef<'left' | 'right' | null>(null);

  const hasEnteredStudio = useCreatorStore((s) => s.hasEnteredStudio);
  const wasInStudioRef = useRef(hasEnteredStudio);
  useEffect(() => {
    if (wasInStudioRef.current && !hasEnteredStudio) {
      setPreStudioView('create');
      useMotion.setState({ clip: '', playing: false, fraction: 0, seek: null });
      if (import.meta.env.DEV && devAnatomyMod) {
        devAnatomyMod.useAnatomyStore.getState().setEnabled(false);
      }
    }
    wasInStudioRef.current = hasEnteredStudio;
  }, [hasEnteredStudio, devAnatomyMod]);

  // Developer-only Anatomy View bootstrap (completely dead-code eliminated in production builds)
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    void Promise.all([
      import('./anatomy/useAnatomyStore'),
      import('./anatomy/AnatomyInspector'),
    ]).then(([storeMod, inspMod]) => {
      if (cancelled) return;
      setDevAnatomyMod({
        useAnatomyStore: storeMod.useAnatomyStore,
        AnatomyInspector: inspMod.AnatomyInspector,
      });
      unsub = storeMod.useAnatomyStore.subscribe((st) => {
        setDevAnatomyOpen(st.enabled);
        setDevAnatomyClay(st.enabled && st.mode === 'clay');
      });
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  const toggleDevAnatomy = useCallback(() => {
    if (import.meta.env.DEV && devAnatomyMod) {
      devAnatomyMod.useAnatomyStore.getState().toggleEnabled();
    }
  }, [devAnatomyMod]);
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
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (import.meta.env.DEV && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        toggleDevAnatomy();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasEnteredStudio, undo, redo, toggleDevAnatomy]);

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
        preStudioView === 'home' ? (
          <HomeScreen
            onCreateNew={() => setPreStudioView('create')}
            onOpenSaved={() => setModal('library')}
          />
        ) : (
          <StartScreen
            onOpenLibrary={() => setModal('library')}
            onOpenImport={() => setModal('import')}
            onBackToHome={() => setPreStudioView('home')}
          />
        )
      ) : (
        <div className="h-screen w-screen flex flex-col bg-[#101116] text-[#F1F1F5] overflow-hidden">
          <TopNavBar
            onOpenLibrary={() => setModal('library')}
            onOpenImport={() => setModal('import')}
            onOpenExport={() => setModal('export')}
            devAnatomyEnabled={import.meta.env.DEV ? devAnatomyOpen : undefined}
            onToggleDevAnatomy={import.meta.env.DEV ? toggleDevAnatomy : undefined}
          />

          <main className="flex-1 min-h-0 flex overflow-hidden">
            <CategorySidebar width={leftWidth} />

            {/* Left Resize Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={() => {
                draggingRef.current = 'left';
              }}
              className="w-1 shrink-0 bg-transparent hover:bg-[#9275E8]/60 cursor-col-resize transition-colors"
            />

            <Viewport3D
              onQuickSave={() => void saveCurrentCharacter()}
              onQuickExport={() => setModal('export')}
              devAnatomyEnabled={import.meta.env.DEV && devAnatomyOpen}
              devAnatomyClay={import.meta.env.DEV && devAnatomyClay}
              onToggleDevAnatomy={import.meta.env.DEV ? toggleDevAnatomy : undefined}
              onDevInstanceChange={import.meta.env.DEV ? setDevInstance : undefined}
            />

            {/* Right Resize Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={() => {
                draggingRef.current = 'right';
              }}
              className="w-1 shrink-0 bg-transparent hover:bg-[#9275E8]/60 cursor-col-resize transition-colors"
            />

            {import.meta.env.DEV && devAnatomyOpen && devAnatomyMod ? (
              <devAnatomyMod.AnatomyInspector
                instance={devInstance}
                cameraProjection={cameraProjection}
                setCameraProjection={setCameraProjection}
              />
            ) : (
              <PropertiesInspector width={rightWidth} />
            )}
          </main>

          <BottomToolbar />
        </div>
      )}

      {modal === 'library' && <SavedLibraryModal onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportModal onClose={() => setModal(null)} />}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
      {showIntro && <MorphoraIntroSplash onComplete={() => setShowIntro(false)} />}
    </>
  );
};

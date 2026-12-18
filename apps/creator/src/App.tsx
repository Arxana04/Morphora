import type { CastProject } from './animeModels/projects';
import type { CastName } from './animeModels/catalog';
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

const SharedLibrary=React.lazy(()=>import('./components/SharedLibrary').then(m=>({default:m.SharedLibrary})));
const CastTools = React.lazy(() => import('./animeModels/CastTools'));

export const App: React.FC = () => {
  const libraryOpen=useCreatorStore(s=>s.libraryOpen);
  const [cast, setCast] = useState<{ name: CastName; project?: CastProject } | null>(null);
  const [leftWidth, setLeftWidth] = useState(210);
  const [rightWidth, setRightWidth] = useState(320);
  const [modal, setModal] = useState<'library' | 'import' | 'export' | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [preStudioView, setPreStudioView] = useState<'home' | 'create' | 'anime'>('home');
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
  const [devSculptOpen, setDevSculptOpen] = useState(false);
  const [devSculptClay, setDevSculptClay] = useState(false);
  const [devSculptMod, setDevSculptMod] = useState<null | {
    MeshSculptWorkspace: React.ComponentType<{
      children: React.ReactNode;
      onExitSculpt: () => void;
    }>;
    useSculptStore: typeof import('./mesh-sculpt/useSculptStore').useSculptStore;
  }>(null);

  const cameraProjection = useCreatorStore((s) => s.cameraProjection);
  const setCameraProjection = useCreatorStore((s) => s.setCameraProjection);

  const draggingRef = useRef<'left' | 'right' | null>(null);

  const hasEnteredStudio = useCreatorStore((s) => s.hasEnteredStudio);
  const wasInStudioRef = useRef(hasEnteredStudio);
  useEffect(() => {
    if (wasInStudioRef.current && !hasEnteredStudio) {
      useMotion.setState({ clip: '', playing: false, fraction: 0, seek: null });
      if (import.meta.env.DEV && devAnatomyMod) {
        devAnatomyMod.useAnatomyStore.getState().setEnabled(false);
      }
      if (import.meta.env.DEV && devSculptMod) {
        devSculptMod.useSculptStore.getState().set({ enabled: false });
      }
    }
    wasInStudioRef.current = hasEnteredStudio;
  }, [hasEnteredStudio, devAnatomyMod, devSculptMod]);

  // Developer-only Anatomy View & Mesh Sculpt bootstrap (completely dead-code eliminated in production builds)
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let unsubAnat: (() => void) | undefined;
    let unsubSculpt: (() => void) | undefined;
    let cancelled = false;
    void Promise.all([
      import('./anatomy/useAnatomyStore'),
      import('./anatomy/AnatomyInspector'),
      import('./mesh-sculpt/useSculptStore'),
      import('./mesh-sculpt/MeshSculptWorkspace'),
    ]).then(([storeMod, inspMod, sculptStoreMod, sculptWsMod]) => {
      if (cancelled) return;
      setDevAnatomyMod({
        useAnatomyStore: storeMod.useAnatomyStore,
        AnatomyInspector: inspMod.AnatomyInspector,
      });
      setDevSculptMod({
        useSculptStore: sculptStoreMod.useSculptStore,
        MeshSculptWorkspace: sculptWsMod.MeshSculptWorkspace,
      });
      unsubAnat = storeMod.useAnatomyStore.subscribe((st) => {
        setDevAnatomyOpen(st.enabled);
        setDevAnatomyClay(st.enabled && st.mode === 'clay');
      });
      unsubSculpt = sculptStoreMod.useSculptStore.subscribe((st) => {
        setDevSculptOpen(st.enabled);
        setDevSculptClay(st.enabled && !st.keepOriginalSkin && (st.viewportMode === 'clay' || st.viewportMode === 'solid'));
      });
    });
    return () => {
      cancelled = true;
      unsubAnat?.();
      unsubSculpt?.();
    };
  }, []);

  const toggleDevAnatomy = useCallback(() => {
    if (import.meta.env.DEV && devAnatomyMod) {
      const next = !devAnatomyMod.useAnatomyStore.getState().enabled;
      if (next && devSculptMod?.useSculptStore.getState().enabled) {
        devSculptMod.useSculptStore.getState().set({ enabled: false });
      }
      devAnatomyMod.useAnatomyStore.getState().setEnabled(next);
    }
  }, [devAnatomyMod, devSculptMod]);

  const toggleDevSculpt = useCallback(() => {
    if (import.meta.env.DEV && devSculptMod) {
      const st = devSculptMod.useSculptStore.getState();
      if (st.enabled && st.hasUnsavedChanges) {
        st.set({ unsavedExitModalOpen: true });
        return;
      }
      const next = !st.enabled;
      if (next && devAnatomyMod?.useAnatomyStore.getState().enabled) {
        devAnatomyMod.useAnatomyStore.getState().setEnabled(false);
      }
      st.set({ enabled: next });
    }
  }, [devSculptMod, devAnatomyMod]);

  const openDevSection = useCallback(
    (section: 'anatomy' | 'sculpt' | 'skeleton' | 'weights' | 'measurements' | 'clothing' | 'animation') => {
      if (!import.meta.env.DEV) return;
      if (section === 'sculpt') {
        toggleDevSculpt();
        return;
      }
      if (devSculptMod?.useSculptStore.getState().enabled) {
        devSculptMod.useSculptStore.getState().set({ enabled: false });
      }
      if (devAnatomyMod) {
        const tabMap = {
          anatomy: 'display',
          skeleton: 'skeleton',
          weights: 'weights',
          measurements: 'measurements',
          clothing: 'clothing',
          animation: 'animation',
        } as const;
        devAnatomyMod.useAnatomyStore.getState().set({ enabled: true, inspectorOpen: true, activeTab: tabMap[section] });
      }
    },
    [devAnatomyMod, devSculptMod, toggleDevSculpt],
  );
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
        return;
      }
      if (import.meta.env.DEV && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        toggleDevSculpt();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasEnteredStudio, undo, redo, toggleDevAnatomy, toggleDevSculpt]);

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
      {cast ? (
        <React.Suspense fallback={<p role="status">Loading {cast.name}…</p>}>
          <CastTools name={cast.name} project={cast.project} close={() => { setPreStudioView('anime'); setCast(null); }} />
        </React.Suspense>
      ) : !hasEnteredStudio ? (
        preStudioView === 'home' ? (
          <HomeScreen
            onAnimeModels={() => setPreStudioView('anime')}
            onCreateNew={() => setPreStudioView('create')}
            onOpenSaved={() => setModal('library')}
          />
        ) : (
          <StartScreen
            onOpenCast={preStudioView === 'anime' ? (name) => setCast({ name }) : undefined}
            onOpenLibrary={() => setModal('library')}
            onOpenImport={() => setModal('import')}
            onBackToHome={() => setPreStudioView('home')}
          />
        )
      ) : (
        <div className="h-screen w-screen flex flex-col bg-[#101116] text-[#F1F1F5] overflow-hidden">
          <TopNavBar
            onNewCharacter={() => {
              setPreStudioView('create');
              useCreatorStore.getState().returnToStartScreen();
            }}
            onOpenLibrary={() => setModal('library')}
            onOpenImport={() => setModal('import')}
            onOpenExport={() => setModal('export')}
            devAnatomyEnabled={import.meta.env.DEV ? devAnatomyOpen : undefined}
            onToggleDevAnatomy={import.meta.env.DEV ? toggleDevAnatomy : undefined}
            devSculptEnabled={import.meta.env.DEV ? devSculptOpen : undefined}
            onToggleDevSculpt={import.meta.env.DEV ? toggleDevSculpt : undefined}
            onOpenDevSection={import.meta.env.DEV ? openDevSection : undefined}
          />

          {import.meta.env.DEV && devSculptOpen && devSculptMod ? (
            <devSculptMod.MeshSculptWorkspace
              onExitSculpt={() => devSculptMod.useSculptStore.getState().set({ enabled: false })}
            >
              <Viewport3D
                onQuickSave={() => void saveCurrentCharacter()}
                onQuickExport={() => setModal('export')}
                devAnatomyEnabled={false}
                devAnatomyClay={false}
                onToggleDevAnatomy={import.meta.env.DEV ? toggleDevAnatomy : undefined}
                devSculptEnabled
                devSculptClay={devSculptClay}
                onToggleDevSculpt={import.meta.env.DEV ? toggleDevSculpt : undefined}
                onDevInstanceChange={import.meta.env.DEV ? setDevInstance : undefined}
              />
            </devSculptMod.MeshSculptWorkspace>
          ) : (
            <>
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
                  devSculptEnabled={false}
                  devSculptClay={false}
                  onToggleDevSculpt={import.meta.env.DEV ? toggleDevSculpt : undefined}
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
                  import.meta.env.DEV&&libraryOpen?<React.Suspense fallback={<p>Loading library…</p>}><SharedLibrary width={rightWidth}/></React.Suspense>:<PropertiesInspector width={rightWidth} />
                )}
              </main>

              <BottomToolbar />
            </>
          )}
        </div>
      )}

      {modal === 'library' && <SavedLibraryModal onOpenCast={(project) => {
        useCreatorStore.getState().returnToStartScreen();
        setCast({ name: project.character, project });
        setModal(null);
      }} onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportModal onClose={() => setModal(null)} />}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
      {showIntro && <MorphoraIntroSplash onComplete={() => setShowIntro(false)} />}
    </>
  );
};

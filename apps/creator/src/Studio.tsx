import { createPortal } from 'react-dom';
import { useLiveCard } from './presence/useLiveCard';
import {usePresence} from './presence/CharacterDialogue';
import {director} from './presence/director';
import {idleLabel,idles} from './aniguard/idle';
import { ATTACK } from './aniguard/attack';
import { NINJA_SPRINT, NINJA_JUMP, NINJA_IDLE } from './aniguard/ninja';
import { getCreatorRuntime } from './runtime/runtimeBridge';
import { StudioTheme } from './components/StudioTheme';
import { ErrorBoundary } from './components/ErrorBoundary';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { BottomToolbar } from './components/BottomToolbar';
import { CategorySidebar } from './components/CategorySidebar';
import { ExportModal, ImportModal, SavedLibraryModal } from './components/Modals';
import { PropertiesInspector } from './components/PropertiesInspector';
import { StartScreen } from './components/StartScreen';
import { HomeScreen } from './components/HomeScreen';
import { MorphoraIntroSplash } from './components/MorphoraIntroSplash';

const Workshop = React.lazy(() => import('./avatars/Workshop'));
const INTRO_KEY = 'morphora.intro.seen';
/** The brand intro plays once per browser session. */
function introSeen(): boolean {
  try {
    return sessionStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return true;
  }
}
import { inMacApp, leaving } from './desktop/app';
import { startBrowserDrafts, useUnsavedPromptStore } from './desktop/browserDrafts';
import { StudioSearch } from './components/StudioSearch';
import { playPoses, savedPose, setPose, usePosing } from './runtime/posing';
import { TopNavBar } from './components/TopNavBar';
import { Viewport3D } from './components/Viewport3D';
import { useCreatorStore } from './store/useCreatorStore';
import {
  LEFT_PANEL_MAX as LEFT_MAX,
  LEFT_PANEL_MIN as LEFT_MIN,
  RIGHT_PANEL_MAX as RIGHT_MAX,
  RIGHT_PANEL_MIN as RIGHT_MIN,
} from './storage/studioPreferences';
import { isRedoShortcut } from './runtime/shortcuts';
import { useMotion } from './runtime/alexMotion';

const RESIZE_STEP = 10;

type DevSection = 'anatomy' | 'sculpt' | 'skeleton' | 'weights' | 'measurements' | 'clothing' | 'animation';

/** The character studio (route `#/studio`). Loaded on demand. */
const Studio: React.FC = () => {
  const phase=usePresence();
  const holding=phase==='CHARACTER_SELECTED'||phase==='STUDIO_TRANSITION';
  const leftWidth = useCreatorStore((s) => s.leftWidth);
  const rightWidth = useCreatorStore((s) => s.rightWidth);
  const setLeftWidth = useCreatorStore((s) => s.setLeftWidth);
  const setRightWidth = useCreatorStore((s) => s.setRightWidth);
  const [modal, setModal] = useState<'library' | 'import' | 'export' | 'workshop' | 'live' | null>(() => location.hash === '#/studio/live' ? 'live' : null);
  const replaceFrom = (from: 'library' | 'import') => leaving(() => setModal(from));
  const [search, setSearch] = useState<'search' | 'keys' | null>(null);
  const [directLucci] = useState(() => new URLSearchParams(location.search).get('character') === 'rob_lucci_hybrid_v2');
  const [entryView, setEntryView] = useState<'home' | 'create' | 'anime' | 'motion'>(() =>
    directLucci || import.meta.env.DEV && new URLSearchParams(location.search).get('model') === 'naruto-v2' ? 'anime' : 'home',
  );
  const [directNinja] = useState(() => {
    if (useCreatorStore.getState().hasEnteredStudio) return '';
    const id = new URLSearchParams(location.search).get('motion');
    const idle=idles.find(name=>id==='ninja-idle-'+idleLabel(name).toLowerCase());
    if(idle)return idle;
    return id === 'ninja-attack-1'  ? ATTACK : id === 'ninja-idle' ? NINJA_IDLE : id === 'ninja-jump' ? NINJA_JUMP : id === 'ninja-sprint' ? NINJA_SPRINT : '';
  });
  useEffect(() => {
    if (!directNinja) return;
    let cancelled = false;
    void getCreatorRuntime().then(({registry}) => {
      if (cancelled) return;
      const alex = registry.listAvailableByCategory('body', 'male').find(b => b.id === 'body_male_alex_v2');
      if (!alex) throw Error('Alex V2 unavailable');
      const studio = useCreatorStore.getState();
      studio.enterStudioWithGender('male', alex.id, alex.version);
      studio.setSelectedCategory('animations');
      studio.triggerCameraPreset(directNinja === ATTACK ? 'threeQuarterRight' : 'threeQuarterLeft');
      useMotion.setState({clip:directNinja,playing:true,fraction:0,seek:0});
    }).catch(error => useCreatorStore.getState().setErrorMessage(String(error)));
    return () => { cancelled = true; };
  }, [directNinja]);
  const [directBeast] = useState(() => new URLSearchParams(location.search).get('body') === 'beast_hybrid_v1' && !useCreatorStore.getState().hasEnteredStudio);
  const [beastAttempt, setBeastAttempt] = useState(0);
  const [beastError, setBeastError] = useState('');
  useEffect(() => {
    if (!directBeast) return;
    const controller = new AbortController();
    setBeastError('');
    void import('./nonHuman/beast').then(({ enterBeastStudio }) => enterBeastStudio(controller.signal))
      .catch((error) => { if (!controller.signal.aborted) setBeastError(error instanceof Error ? error.message : String(error)); });
    return () => controller.abort();
  }, [directBeast, beastAttempt]);
  const [showIntro, setShowIntro] = useState(() => !directNinja && !directLucci && !directBeast && !introSeen());

  const draggingRef = useRef<{ side: 'left' | 'right'; pointerId: number } | null>(null);

  // Developer-only Anatomy View and Mesh Sculpt (dead-code eliminated in production builds).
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
    MeshSculptWorkspace: React.ComponentType<{ children: React.ReactNode; onExitSculpt: () => void }>;
    useSculptStore: typeof import('./mesh-sculpt/useSculptStore').useSculptStore;
  }>(null);
  const cameraProjection = useCreatorStore((s) => s.cameraProjection);
  const setCameraProjection = useCreatorStore((s) => s.setCameraProjection);

  const hasEnteredStudio = useCreatorStore((s) => s.hasEnteredStudio);
  const [selectedCard, selectCard] = useState<'male' | 'female'>('male');
  const sculpting = !!(import.meta.env.DEV && devSculptOpen && devSculptMod);
  const cards = {
    male: useLiveCard(hasEnteredStudio && selectedCard === 'male', sculpting),
    female: useLiveCard(hasEnteredStudio && selectedCard === 'female', sculpting),
  };
  const live = cards[selectedCard];
  // "New character" from inside the studio returns to the archetype picker, not the menu.
  useEffect(() => {
    if (hasEnteredStudio) setEntryView('create');
  }, [hasEnteredStudio]);
  const refreshSavedCharacters = useCreatorStore((s) => s.refreshSavedCharacters);
  const saveCharacterWithFeedback = useCreatorStore((s) => s.saveCharacterWithFeedback);
  const undo = useCreatorStore((s) => s.undo);
  const redo = useCreatorStore((s) => s.redo);

  useEffect(() => {
    void refreshSavedCharacters();
  }, [refreshSavedCharacters]);

  useEffect(() => startBrowserDrafts(), []);

  const pendingLeave = useUnsavedPromptStore((s) => s.pending);
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = leaveDialog.current;
    if (!pendingLeave || !dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    saveButtonRef.current?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [pendingLeave]);

  // Leaving the studio stops playback and closes the developer tools.
  const wasInStudioRef = useRef(hasEnteredStudio);
  useEffect(() => {
    if (wasInStudioRef.current && !hasEnteredStudio) {
      useMotion.setState({ clip: '', playing: false, fraction: 0, seek: null, frames: null, review: '' });
      if (import.meta.env.DEV && devAnatomyMod) devAnatomyMod.useAnatomyStore.getState().setEnabled(false);
      if (import.meta.env.DEV && devSculptMod) devSculptMod.useSculptStore.getState().set({ enabled: false });
    }
    wasInStudioRef.current = hasEnteredStudio;
  }, [hasEnteredStudio, devAnatomyMod, devSculptMod]);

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
      setDevAnatomyMod({ useAnatomyStore: storeMod.useAnatomyStore, AnatomyInspector: inspMod.AnatomyInspector });
      setDevSculptMod({ useSculptStore: sculptStoreMod.useSculptStore, MeshSculptWorkspace: sculptWsMod.MeshSculptWorkspace });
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
    if (!import.meta.env.DEV || !devAnatomyMod) return;
    const next = !devAnatomyMod.useAnatomyStore.getState().enabled;
    if (next && devSculptMod?.useSculptStore.getState().enabled) {
      const sculpt = devSculptMod.useSculptStore.getState();
      if (sculpt.hasUnsavedChanges) {
        sculpt.set({ unsavedExitModalOpen: true });
        return;
      }
      sculpt.set({ enabled: false });
    }
    devAnatomyMod.useAnatomyStore.getState().setEnabled(next);
  }, [devAnatomyMod, devSculptMod]);

  const toggleDevSculpt = useCallback(() => {
    if (!import.meta.env.DEV || !devSculptMod) return;
    const st = devSculptMod.useSculptStore.getState();
    if (st.enabled && st.hasUnsavedChanges) {
      st.set({ unsavedExitModalOpen: true });
      return;
    }
    const next = !st.enabled;
    if (next && devAnatomyMod?.useAnatomyStore.getState().enabled) devAnatomyMod.useAnatomyStore.getState().setEnabled(false);
    st.set({ enabled: next });
  }, [devSculptMod, devAnatomyMod]);

  const openDevSection = useCallback(
    (section: DevSection) => {
      if (!import.meta.env.DEV) return;
      if (section === 'sculpt') {
        toggleDevSculpt();
        return;
      }
      if (devSculptMod?.useSculptStore.getState().enabled) {
        const sculpt = devSculptMod.useSculptStore.getState();
        if (sculpt.hasUnsavedChanges) {
          sculpt.set({ unsavedExitModalOpen: true });
          return;
        }
        sculpt.set({ enabled: false });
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

  // Global keyboard shortcuts for Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!hasEnteredStudio || modal === 'workshop' || modal === 'live') return;
      if (director.phase === 'AWAITING_NAME' && e.key === 'Escape' && !modal && !search) {
        director.skip();
        return;
      }
      const target = e.target as HTMLElement | null;
      const command = (e.metaKey || e.ctrlKey) && !e.altKey;
      if (command && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch('search');
        return;
      }
      // The Mac app has its own Save, which writes to a file.
      if (command && e.key.toLowerCase() === 's' && inMacApp()) return;
      if (command && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveCharacterWithFeedback();
        return;
      }
      if (useUnsavedPromptStore.getState().pending || document.querySelector('dialog[open]')) return;
      const isTextInput =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLInputElement &&
          !['range', 'checkbox', 'radio', 'color', 'button', 'submit', 'reset'].includes(target.type)) ||
        Boolean(target?.isContentEditable);
      if (isTextInput) return;
      // Mesh Sculpt keeps its own undo history, so its sliders must not undo a character edit.
      if (devSculptOpen && target instanceof HTMLInputElement) return;
      if (isRedoShortcut(e)) {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if (target instanceof HTMLInputElement) return;
      // Developer shortcuts: Shift+A Anatomy View, Shift+S Mesh Sculpt.
      const plainShift = e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (import.meta.env.DEV && plainShift && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        toggleDevAnatomy();
      } else if (import.meta.env.DEV && plainShift && e.key.toLowerCase() === 's') {
        e.preventDefault();
        toggleDevSculpt();
        return;
      }
      if (command || e.altKey || modal || devSculptOpen || devAnatomyOpen) return;
      const studio = useCreatorStore.getState(), posing = usePosing.getState();
      const keys: Record<string, (() => unknown) | false> = {
        '?': () => setSearch('keys'),
        1: () => studio.triggerCameraPreset('front'),
        3: () => studio.triggerCameraPreset('left'),
        7: () => studio.triggerCameraPreset('top'),
        f: () => studio.triggerCameraPreset('fit'),
        p: () => studio.setSelectedCategory('pose'),
        r: posing.open && (() => usePosing.setState({ tool: 'rotate' })),
        g: posing.open && (() => usePosing.setState({ tool: 'move' })),
        k: posing.open && !!studio.config.poseClip && (() => setPose(savedPose(), 'key:add' + Date.now())),
        escape: posing.open && !!posing.joint && (() => usePosing.setState({ joint: null })),
        ' ': !target?.closest('button,a,summary,[role="button"],[role="slider"]') && (() => {
          const motion = useMotion.getState();
          if (motion.clip) useMotion.setState({ playing: !motion.playing });
          else playPoses();
        }),
      };
      const run = keys[e.key.toLowerCase()];
      if (!run || (e.shiftKey && e.key !== '?')) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasEnteredStudio, undo, redo, toggleDevAnatomy, toggleDevSculpt, modal, devSculptOpen, devAnatomyOpen, saveCharacterWithFeedback]);

  const startResize = (side: 'left' | 'right') => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = { side, pointerId: e.pointerId };
  };

  const moveResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.side === 'left') {
      setLeftWidth(Math.min(LEFT_MAX, Math.max(LEFT_MIN, Math.round(e.clientX))));
    } else {
      setRightWidth(Math.min(RIGHT_MAX, Math.max(RIGHT_MIN, Math.round(window.innerWidth - e.clientX))));
    }
  };

  const endResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current?.pointerId === e.pointerId) {
      draggingRef.current = null;
    }
  };

  const resizeByKey = (side: 'left' | 'right') => (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isLeft = side === 'left';
    const min = isLeft ? LEFT_MIN : RIGHT_MIN;
    const max = isLeft ? LEFT_MAX : RIGHT_MAX;
    const setter = isLeft ? setLeftWidth : setRightWidth;
    const current = isLeft ? useCreatorStore.getState().leftWidth : useCreatorStore.getState().rightWidth;
    const delta =
      e.key === 'ArrowRight'
        ? isLeft ? RESIZE_STEP : -RESIZE_STEP
        : e.key === 'ArrowLeft'
          ? isLeft ? -RESIZE_STEP : RESIZE_STEP
          : 0;
    if (delta) {
      e.preventDefault();
      setter(Math.min(max, Math.max(min, current + delta)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setter(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      setter(max);
    }
  };

  return (
    <StudioTheme>
      {beastError && !hasEnteredStudio && (
        <div role="alert" className="fixed inset-x-0 top-3 z-50 mx-auto flex w-fit max-w-[90vw] items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-2 text-sm text-[var(--ink)] shadow-xl">
          <span>Beast Hybrid V1 could not open. {beastError}</span>
          <button type="button" className="rounded-lg border border-[var(--line)] px-2.5 py-1 cursor-pointer" onClick={() => setBeastAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}
      {(!hasEnteredStudio||holding)&&<div inert={holding} className={holding?'picker-out'+(phase==='STUDIO_TRANSITION'?' ready':''):''}>
      {
        entryView === 'home' ? (
          <HomeScreen
            onLive={() => setModal('live')}
            onWorkshop={() => setModal('workshop')}
            onImport={() => setModal('import')}
            onCreateNew={() => setEntryView('create')}
            onAnimations={() => setEntryView('motion')}
            onAnimeModels={() => setEntryView('anime')}
            onOpenSaved={() => setModal('library')}
          />
        ) : (
          <StartScreen
            key={entryView}
            cardRefs={{male: cards.male.setCard, female: cards.female.setCard}}
            selectCard={selectCard}
            initialLibrary={entryView === 'create' ? null : 'anime'}
            motion={entryView === 'motion'}
            onBackToHome={() => setEntryView('home')}
            onOpenLibrary={() => replaceFrom('library')}
            onOpenImport={() => replaceFrom('import')}
          />
        )
      }</div>}
      {hasEnteredStudio && (
        <div className="human-editor h-screen w-screen flex flex-col bg-[#07060b] text-[#F5F3FB] overflow-hidden">
          <TopNavBar
            onOpenLibrary={() => replaceFrom('library')}
            onOpenImport={() => replaceFrom('import')}
            onOpenExport={() => setModal('export')}
            onSearch={() => setSearch('search')}
            devAnatomyEnabled={import.meta.env.DEV ? devAnatomyOpen : undefined}
            onToggleDevAnatomy={import.meta.env.DEV ? toggleDevAnatomy : undefined}
            devSculptEnabled={import.meta.env.DEV ? devSculptOpen : undefined}
            onToggleDevSculpt={import.meta.env.DEV ? toggleDevSculpt : undefined}
            onOpenDevSection={import.meta.env.DEV ? openDevSection : undefined}
          />

          {import.meta.env.DEV && devSculptOpen && devSculptMod ? (
            <devSculptMod.MeshSculptWorkspace onExitSculpt={() => devSculptMod.useSculptStore.getState().set({ enabled: false })}>
              <Viewport3D
                covered={modal === 'workshop' || modal === 'live'}
                devAnatomyEnabled={false}
                devAnatomyClay={false}
                onToggleDevAnatomy={toggleDevAnatomy}
                devSculptEnabled
                devSculptClay={devSculptClay}
                onToggleDevSculpt={toggleDevSculpt}
                onDevInstanceChange={setDevInstance}
              />
            </devSculptMod.MeshSculptWorkspace>
          ) : (
            <>
            <main className="flex-1 min-h-0 flex overflow-hidden px-2 pb-2">
              <CategorySidebar width={leftWidth} />

              {/* Left Resize Handle */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize left panel"
                aria-valuemin={LEFT_MIN}
                aria-valuemax={LEFT_MAX}
                aria-valuenow={leftWidth}
                tabIndex={0}
                onPointerDown={startResize('left')}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                onLostPointerCapture={endResize}
                onKeyDown={resizeByKey('left')}
                className="group w-2 shrink-0 flex justify-center cursor-col-resize touch-none select-none rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
              >
                <span className="my-6 w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-[#7C5CFF]/70 group-focus-visible:bg-[#7C5CFF]" />
              </div>

              <div className="studio-viewport-slot flex-1 min-w-0 h-full" ref={live.studio} />

              {/* Right Resize Handle */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize right panel"
                aria-valuemin={RIGHT_MIN}
                aria-valuemax={RIGHT_MAX}
                aria-valuenow={rightWidth}
                tabIndex={0}
                onPointerDown={startResize('right')}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                onLostPointerCapture={endResize}
                onKeyDown={resizeByKey('right')}
                className="group w-2 shrink-0 flex justify-center cursor-col-resize touch-none select-none rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF]"
              >
                <span className="my-6 w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-[#7C5CFF]/70 group-focus-visible:bg-[#7C5CFF]" />
              </div>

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
            </>
          )}
        </div>
      )}

      {(['male','female'] as const).map(gender => {
        const card = cards[gender];
        if (!card.mounted || (hasEnteredStudio && card !== live)) return null;
        return createPortal(
              <Viewport3D
                covered={modal === 'workshop' || modal === 'live'}
                cardPreview={hasEnteredStudio ? undefined : gender}
                devAnatomyEnabled={import.meta.env.DEV && devAnatomyOpen}
                devAnatomyClay={import.meta.env.DEV && devAnatomyClay}
                onToggleDevAnatomy={import.meta.env.DEV ? toggleDevAnatomy : undefined}
                devSculptEnabled={false}
                devSculptClay={false}
                onToggleDevSculpt={import.meta.env.DEV ? toggleDevSculpt : undefined}
                onDevInstanceChange={import.meta.env.DEV ? setDevInstance : undefined}
              />, card.host, gender);
      })}
      <ErrorBoundary
        variant="dialog"
        onClose={() => {
          setModal(null);
          if (location.hash === '#/studio/live') history.replaceState(null, '', '#/studio');
          pendingLeave?.onCancel();
        }}
      >
      {modal === 'library'  && <SavedLibraryModal onClose={() => setModal(null)} />}
      {(modal === 'workshop' || modal === 'live') && <React.Suspense fallback={<div role="status" className="fixed inset-0 z-50 grid place-items-center bg-black/70 text-white">Opening avatar workshop…</div>}>
        <Workshop startLive={modal === 'live'} close={() => {
          setModal(null);
          if (location.hash === '#/studio/live') history.replaceState(null, '', '#/studio');
        }} />
      </React.Suspense>}
      {modal === 'import' && <ImportModal onWorkshop={() => setModal('workshop')} onClose={() => setModal(null)} />}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
      {pendingLeave && (
        <dialog
            ref={leaveDialog}
            onCancel={event => { event.preventDefault(); pendingLeave.onCancel(); }}
            aria-modal="true"
            aria-labelledby="unsaved-changes-title"
            data-testid="unsaved-changes-dialog"
            className="m-auto backdrop:bg-black/65 backdrop:backdrop-blur-xs w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#110F18] p-5 shadow-2xl shadow-black/60 text-[#F5F3FB] space-y-4"
          >
            <div className="space-y-1.5">
              <h2 id="unsaved-changes-title" className="text-sm font-semibold">
                Save changes to &ldquo;{pendingLeave.characterName}&rdquo;?
              </h2>
              <p className="text-xs text-[#A19CB5]">
                Your unsaved changes will be lost if you don&apos;t save them.
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                data-testid="btn-unsaved-cancel"
                onClick={pendingLeave.onCancel}
                className="h-9 px-3 rounded-lg border border-white/[0.12] text-xs text-[#F5F3FB] hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="btn-unsaved-dont-save"
                onClick={() => void pendingLeave.onDontSave()}
                className="h-9 px-3 rounded-lg border border-white/[0.12] text-xs text-[#F5F3FB] hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7C5CFF] cursor-pointer"
              >
                Don&apos;t save
              </button>
              <button
                ref={saveButtonRef}
                type="button"
                data-testid="btn-unsaved-save"
                onClick={() => void pendingLeave.onSave()}
                className="h-9 px-3.5 rounded-lg bg-[#7C5CFF] text-xs font-medium text-white hover:bg-[#6D4AFF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#B4A2FF] cursor-pointer"
              >
                Save
              </button>
            </div>
        </dialog>
      )}
      </ErrorBoundary>
      <ErrorBoundary variant="dialog" onClose={() => setSearch(null)}>
      {search && hasEnteredStudio && (
        <StudioSearch
          key={search}
          mode={search}
          onClose={() => setSearch(null)}
          save={() => {
            if (inMacApp()) {
              void import('./desktop/desktop').then((desktop) => desktop.run('save'));
            } else {
              void saveCharacterWithFeedback();
            }
          }}
          openExport={() => setModal('export')}
          openLibrary={() => replaceFrom('library')}
          openImport={() => replaceFrom('import')}
        />
      )}
      </ErrorBoundary>
      {showIntro && (
        <MorphoraIntroSplash
          onComplete={() => {
            try {
              sessionStorage.setItem(INTRO_KEY, '1');
            } catch {
              // Private mode: the intro just plays again next time.
            }
            setShowIntro(false);
          }}
        />
      )}
    </StudioTheme>
  );
};

export default Studio;

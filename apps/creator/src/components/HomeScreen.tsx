import { inMacApp } from '../desktop/app';
import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Plus, Upload, FolderOpen, Play, Library, Box, ScanFace, RotateCcw, Trash2 } from 'lucide-react';
import { MorphoraLineMark } from '../brand/MorphoraLogo';
import { ThemeToggle } from './StudioTheme';
import { useCreatorStore } from '../store/useCreatorStore';
import { TerrainBackground } from './home/TerrainBackground';
import { adoptSections } from '../document/documentStore';
import {
  consumeDraft,
  loadLatestDraftForHome,
  savedSections,
  type DraftRecord,
  type StudioRecord,
} from '../storage/characterDb';

interface HomeScreenProps {
  onCreateNew: () => void;
  onAnimations: () => void;
  onAnimeModels: () => void;
  onImport: () => void;
  onLive: () => void;
  onWorkshop: () => void;
  onOpenSaved: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onCreateNew, onAnimations, onAnimeModels, onOpenSaved, onImport, onWorkshop, onLive }) => {
  const saved = useCreatorStore((s) => s.savedCharacters);
  const open = useCreatorStore((s) => s.openSavedCharacter);
  const loadNewConfig = useCreatorStore((s) => s.loadNewConfig);
  const [draft, setDraft] = useState<DraftRecord | null>(null);

  const [looking, setLooking] = useState(!inMacApp());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const mounted = React.useRef(false);
  const afterDiscard = React.useRef(false);
  const restoreButton = React.useRef<HTMLButtonElement>(null);
  const createButton = React.useRef<HTMLButtonElement>(null);

  React.useLayoutEffect(() => {
    if (busy || !afterDiscard.current) return;
    afterDiscard.current = false;
    (restoreButton.current ?? createButton.current)?.focus();
  }, [busy, draft]);

  React.useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (inMacApp()) return;
    let active = true;
    void loadLatestDraftForHome().then((found) => {
      if (active) { setDraft(found); setLooking(false); }
    });
    return () => { active = false; };
  }, []);

  const handleDraft = async (restore: boolean) => {
    if (!draft || busy) return;
    afterDiscard.current = !restore;
    setBusy(true);
    setNotice('');
    try {
      const consumed = await consumeDraft(draft, restore);
      if (!mounted.current || useCreatorStore.getState().hasEnteredStudio) return;
      if (!consumed) {
        setNotice('Recovery could not finish. Reload to check the drafts available on this device.');
      } else if (restore) {
        adoptSections(draft.config.characterId, savedSections(draft));
        loadNewConfig(draft.config, { clearHistory: true, markSaved: false });
        return;
      }
      const remaining = await loadLatestDraftForHome();
      if (mounted.current) setDraft(remaining);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const actions = [
    { id: 'anime-models', name: 'Anime models', note: 'Browse the character library', icon: Library, run: onAnimeModels, image: 'studio/models.webp' },
    { id: 'saved-projects', name: 'Saved projects', note: saved.length ? `${saved.length} saved on this device` : 'Open your local library', icon: FolderOpen, run: onOpenSaved, image: 'studio/projects.webp' },
    { id: 'animations', name: 'Animations', note: 'Preview motion on a rig', icon: Play, run: onAnimations, image: 'studio/motion.webp' },
  ];

  return (
    <div data-testid="home-screen" aria-busy={looking || busy} inert={busy} className="studio-home">
      <header>
        <a href="#/" data-testid="home-back-to-site" aria-label="Morphora website">
          <MorphoraLineMark className="vt-brand" /> Morphora
        </a>
        <span className="studio-label">Studio</span>
        <button className="studio-import" onClick={onWorkshop} data-testid="home-workshop" title="Charakuru VRM and PuppetLoom artwork"><Box size={15} /> Avatars</button>
        <button className="studio-import" aria-label="Import JSON" onClick={onImport}><Upload size={15} /> <span>Import JSON</span></button>
        <ThemeToggle />
      </header>
      <main>
        <nav aria-label="Studio menu">
          <div className="studio-feature">
            <TerrainBackground />
            <div className="studio-cover" aria-hidden="true" />
            <div className="studio-copy">
              <h1>Character studio</h1>
              <p>Design a 3D character or animate a drawing from a description or reference.</p>
              <div className="studio-launch">
              <button ref={createButton} data-testid="home-create-character" onClick={onCreateNew}>
                <Plus size={18} /> Create new character
              </button>
              <button data-testid="home-live" onClick={onLive} title="Describe a character or add a reference">
                <ScanFace size={18}/> 2D Live
              </button>
              </div>
            </div>
          </div>
          <div className="studio-actions">
            {actions.map(({ id, name, note, icon: Icon, run, image }) => (
              <button key={id} data-testid={`home-${id}`} onClick={run}>
                <img src={`${import.meta.env.BASE_URL}site/${image}`} alt="" />
                <span><Icon size={18} />{name}<ArrowUpRight size={17} /></span>
                <small>{note}</small>
              </button>
            ))}
          </div>
        </nav>
        {notice && <p role="alert">{notice}</p>}
        {draft && (
          <section aria-label="Restore unsaved work" data-testid="restore-draft-card" className="studio-restore">
            <div>
              <h2>Restore unsaved work</h2>
              <p>
                <span>{draft.config.name.trim() || 'Untitled character'}</span>
                <time dateTime={draft.updatedAt}>{new Date(draft.updatedAt).toLocaleString()}</time>
              </p>
            </div>
            <div className="studio-restore-actions">
              <button ref={restoreButton} type="button" data-testid="btn-restore-draft" onClick={() => void handleDraft(true)}>
                <RotateCcw size={15} /> Restore
              </button>
              <button type="button" data-testid="btn-discard-draft" className="discard" onClick={() => void handleDraft(false)}>
                <Trash2 size={15} /> Discard
              </button>
            </div>
          </section>
        )}
        <section className="studio-recent">
          <h2>Recent projects</h2>
          {saved.length === 0 ? (
            <p>Characters you save {inMacApp() ? 'on this Mac' : 'in this browser'} will appear here.</p>
          ) : [...saved].sort((a,b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 4).map(rec => {
            const thumbnail = (rec as StudioRecord).thumbnail;
            return (
              <button key={rec.id} onClick={() => open(rec)}>
                {thumbnail ? (
                  <img src={thumbnail} alt="" className="w-6 h-6 rounded object-cover shrink-0" />
                ) : (
                  <FolderOpen size={17} />
                )}
                {rec.config.name}
                <time>{new Date(rec.updatedAt).toLocaleDateString()}</time>
                <ArrowUpRight size={16} />
              </button>
            );
          })}
        </section>
      </main>
    </div>
  );
};

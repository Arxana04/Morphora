import { inMacApp } from '../desktop/app';
import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Plus, Upload, FolderOpen, Play, Library, RotateCcw, Trash2 } from 'lucide-react';
import { MorphoraLineMark } from '../brand/MorphoraLogo';
import { ThemeToggle } from './StudioTheme';
import { useCreatorStore } from '../store/useCreatorStore';
import { TerrainBackground } from './home/TerrainBackground';
import { adoptSections } from '../document/documentStore';
import {
  deleteDraftRecord,
  loadLatestDraftForHome,
  savedSections,
  type DraftRecord,
} from '../storage/characterDb';

interface HomeScreenProps {
  onCreateNew: () => void;
  onAnimations: () => void;
  onAnimeModels: () => void;
  onImport: () => void;
  onOpenSaved: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onCreateNew, onAnimations, onAnimeModels, onOpenSaved, onImport }) => {
  const saved = useCreatorStore((s) => s.savedCharacters);
  const open = useCreatorStore((s) => s.openSavedCharacter);
  const loadNewConfig = useCreatorStore((s) => s.loadNewConfig);
  const [draft, setDraft] = useState<DraftRecord | null>(null);

  useEffect(() => {
    if (inMacApp()) return;
    let active = true;
    void loadLatestDraftForHome().then((found) => {
      if (active) setDraft(found);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRestoreDraft = async () => {
    if (!draft) return;
    adoptSections(draft.config.characterId, savedSections(draft));
    // Another open tab may still own this draft. Copy it into the
    // current editor without deleting its original recovery record.
    loadNewConfig(draft.config, { clearHistory: true, markSaved: false });
  };

  const handleDiscardDraft = async () => {
    if (!draft) return;
    await deleteDraftRecord(draft.tabId);
    setDraft(null);
  };
  const actions = [
    { id: 'anime-models', name: 'Anime models', note: 'Browse the character library', icon: Library, run: onAnimeModels, image: 'studio/models.webp' },
    { id: 'saved-projects', name: 'Saved projects', note: saved.length ? `${saved.length} saved on this device` : 'Open your local library', icon: FolderOpen, run: onOpenSaved, image: 'studio/projects.webp' },
    { id: 'animations', name: 'Animations', note: 'Preview motion on a rig', icon: Play, run: onAnimations, image: 'studio/motion.webp' },
  ];

  return (
    <div data-testid="home-screen" className="studio-home">
      <header>
        <a href="#/" data-testid="home-back-to-site" aria-label="Morphora website">
          <MorphoraLineMark className="vt-brand" /> Morphora
        </a>
        <span className="studio-label">Studio</span>
        <button className="studio-import" onClick={onImport}><Upload size={15} /> Import JSON</button>
        <ThemeToggle />
      </header>
      <main>
        <nav aria-label="Studio menu">
          <div className="studio-feature">
            <TerrainBackground />
            <div className="studio-cover" aria-hidden="true" />
            <div className="studio-copy">
              <h1>Character studio</h1>
              <p>Shape a silhouette, style your character and bring it to life in 3D.</p>
              <button data-testid="home-create-character" onClick={onCreateNew}>
                <Plus size={18} /> Create new character
              </button>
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
              <button type="button" data-testid="btn-restore-draft" onClick={() => void handleRestoreDraft()}>
                <RotateCcw size={15} /> Restore
              </button>
              <button type="button" data-testid="btn-discard-draft" className="discard" onClick={() => void handleDiscardDraft()}>
                <Trash2 size={15} /> Discard
              </button>
            </div>
          </section>
        )}
        <section className="studio-recent">
          <h2>Recent projects</h2>
          {saved.length === 0 ? (
            <p>Characters you save {inMacApp() ? 'on this Mac' : 'in this browser'} will appear here.</p>
          ) : [...saved].sort((a,b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 4).map(rec => (
            <button key={rec.id} onClick={() => open(rec)}>
              <FolderOpen size={17} /> {rec.config.name}
              <time>{new Date(rec.updatedAt).toLocaleDateString()}</time>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </section>
      </main>
    </div>
  );
};

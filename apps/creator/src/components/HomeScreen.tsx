import { inMacApp } from '../desktop/app';
import React from 'react';
import { ArrowUpRight, Plus, Upload, FolderOpen, Play, Library } from 'lucide-react';
import { MorphoraLineMark } from '../brand/MorphoraLogo';
import { ThemeToggle } from './StudioTheme';
import { useCreatorStore } from '../store/useCreatorStore';
import { TerrainBackground } from './home/TerrainBackground';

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

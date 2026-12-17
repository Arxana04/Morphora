import { nativeId, profiles, version } from '../animeModels/nativeProfiles';
import { characters, universes, type CastName } from '../animeModels/catalog';
import React from 'react';
import { ArrowLeft, ArrowRight, FolderOpen, Lock, Upload, User, Users } from 'lucide-react';
import { MorphoraLogo } from './MorphoraLogo';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

interface StartScreenProps {
  onOpenCast?: (name: CastName) => void;
  onOpenLibrary: () => void;
  onOpenImport: () => void;
  onBackToHome?: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  onOpenCast,
  onOpenLibrary,
  onOpenImport,
  onBackToHome,
}) => {
  const enterStudioWithGender = useCreatorStore((s) => s.enterStudioWithGender);
  const savedCount = useCreatorStore((s) => s.savedCharacters.length);

  const handleSelectHuman = async (gender: 'male' | 'female') => {
    try {
      const runtime = await getCreatorRuntime();
      const bodies = runtime.registry.listAvailableByCategory('body', gender);
      const preferred =
        gender === 'female'
          ? bodies.find((b) => b.id === 'body_female_anya_v2') ?? bodies[0]
          : bodies[0];
      enterStudioWithGender(gender, preferred?.id, preferred?.version);
    } catch {
      enterStudioWithGender(gender);
    }
  };

  return (
    <div
      data-testid="start-screen"
      className="h-screen w-screen bg-[#101116] text-[#F1F1F5] flex flex-col overflow-auto"
    >
      {/* Minimal Header */}
      <header className="h-12 shrink-0 border-b border-[#30333E] bg-[#171920] px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBackToHome && (
            <button
              type="button"
              data-testid="start-back-home-btn"
              onClick={onBackToHome}
              className="px-2 py-1 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-xs text-[#9296A5] hover:text-[#F1F1F5] flex items-center gap-1 cursor-pointer"
              title="Back to Home"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Home
            </button>
          )}
          <MorphoraLogo size="md" />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="start-open-library-btn"
            onClick={onOpenLibrary}
            className="px-3 py-1.5 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-xs text-[#F1F1F5] flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#9296A5]" />
            Open Saved {savedCount > 0 ? `(${savedCount})` : ''}
          </button>
          <button
            type="button"
            data-testid="start-import-btn"
            onClick={onOpenImport}
            className="px-3 py-1.5 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-xs text-[#F1F1F5] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#9296A5]" />
            Import JSON
          </button>
        </div>
      </header>

      {/* Main Selection Canvas */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10 shrink-0">
        {onOpenCast ? <AnimeModels openCast={onOpenCast} /> : (
        <div className="w-full max-w-4xl space-y-8">
          <div className="space-y-2 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B5A2F4]">
              New Character Archetype
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-[#F1F1F5]">
              Select Base Character Category
            </h1>
            <p className="text-xs text-[#9296A5] max-w-xl mx-auto">
              Choose a base anatomical category to open the 3D character studio and customize
              proportions, morphs, and skeletal configuration.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Male */}
            <button
              type="button"
              data-testid="choose-archetype-male"
              onClick={() => void handleSelectHuman('male')}
              className="group text-left rounded border border-[#30333E] bg-[#171920] hover:border-[#9275E8] hover:bg-[#1D2029] p-5 transition-colors flex flex-col justify-between gap-6 cursor-pointer"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded bg-[#9275E8]/15 border border-[#9275E8]/40 flex items-center justify-center">
                    <User className="w-5 h-5 text-[#B5A2F4]" />
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#9275E8]/20 text-[#B5A2F4]">
                    Available
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-semibold text-[#F1F1F5]">Male</h2>
                  <p className="text-xs text-[#9296A5] mt-1 leading-relaxed">
                    Semi-realistic anime male humanoid base (<code className="text-[#B5A2F4]">humanoid_v1</code>). Includes Slim, Lean,
                    Athletic, Muscular, and Heavy presets.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#30333E] flex items-center justify-between text-xs font-medium text-[#B5A2F4] group-hover:text-[#F1F1F5]">
                <span>Open Base Body Studio</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            {/* Female */}
            <button
              type="button"
              data-testid="choose-archetype-female"
              onClick={() => void handleSelectHuman('female')}
              className="group text-left rounded border border-[#30333E] bg-[#171920] hover:border-[#9275E8] hover:bg-[#1D2029] p-5 transition-colors flex flex-col justify-between gap-6 cursor-pointer"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded bg-[#9275E8]/15 border border-[#9275E8]/40 flex items-center justify-center">
                    <User className="w-5 h-5 text-[#B5A2F4]" />
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#9275E8]/20 text-[#B5A2F4]">
                    Available
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-semibold text-[#F1F1F5]">Female</h2>
                  <p className="text-xs text-[#9296A5] mt-1 leading-relaxed">
                    Semi-realistic anime female humanoid base (<code className="text-[#B5A2F4]">humanoid_v1</code>). Includes Petite,
                    Slim, Athletic, Strong, and Full-bodied presets.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#30333E] flex items-center justify-between text-xs font-medium text-[#B5A2F4] group-hover:text-[#F1F1F5]">
                <span>Open Base Body Studio</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            {/* Non-Human (Unavailable until non-human rigs/GLBs exist) */}
            <button
              type="button"
              disabled
              data-testid="choose-archetype-nonhuman"
              title="Non-human base meshes and rigs are not registered yet."
              className="text-left rounded border border-[#30333E] bg-[#171920]/60 p-5 flex flex-col justify-between gap-6 opacity-65 cursor-not-allowed"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded bg-[#101116] border border-[#30333E] flex items-center justify-center">
                    <Users className="w-5 h-5 text-[#9296A5]" />
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[#101116] border border-[#30333E] text-[#9296A5] flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> Unavailable
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-semibold text-[#F1F1F5]">Non-Human</h2>
                  <p className="text-xs text-[#9296A5] mt-1 leading-relaxed">
                    Demi-human, mecha, and creature archetypes. No non-human GLB base assets or
                    custom rigs are registered in Phase 1.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#30333E] flex items-center justify-between text-xs text-[#9296A5]">
                <span>Requires non-human asset pack</span>
                <Lock className="w-3.5 h-3.5" />
              </div>
            </button>
          </div>
        </div>
        )}
      </main>
    </div>
  );
};

async function listAnimeModels() {
  const { registry } = await getCreatorRuntime();
  return (['male', 'female'] as const).flatMap((gender) =>
    registry.listAvailableByCategory('body', gender).filter(body => !body.id.startsWith('cast_')).map((body) => ({ body, gender })),
  );
}

function AnimeModels({ openCast }: { openCast: (name: CastName) => void }) {
  const [models, setModels] = React.useState<Awaited<ReturnType<typeof listAnimeModels>>>();
  const [failed, setFailed] = React.useState(false);
  const saved = useCreatorStore((s) => s.savedCharacters);
  const open = useCreatorStore((s) => s.openSavedCharacter);
  const start = useCreatorStore((s) => s.enterStudioWithGender);

  React.useEffect(() => {
    void listAnimeModels().then(setModels, () => setFailed(true));
  }, []);

  const grid = 'grid grid-cols-1 sm:grid-cols-2 gap-4';
  const card = 'rounded border border-[#30333E] bg-[#171920] p-5 text-left hover:border-[#9275E8] cursor-pointer';
  return (
    <div className="w-full max-w-4xl space-y-6">
      <h1 className="text-2xl text-center font-semibold">Anime models</h1>
      {saved.length > 0 && (
        <>
          <h2 className="text-[#B5A2F4]">Saved characters</h2>
          <div className={grid}>
            {saved.map((record) => (
              <button key={record.id} className={card} onClick={() => open(record)}>
                <strong className="block truncate">{record.config.name}</strong>
                <span className="text-xs text-[#9296A5]">
                  {record.config.body.preset} · {new Date(record.updatedAt).toLocaleString()}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <h2 className="text-[#B5A2F4]">Base Models</h2>
      {failed ? <p role="alert">Could not load base models.</p> : !models && <p>Loading…</p>}
      <div className={grid}>
        {import.meta.env.DEV && <button className={card} data-testid="cast-Shikamaru" onClick={()=>start('male','shikamaru')}>
          <strong className="block">Shikamaru</strong>
          <span className="text-xs text-[#B5A2F4]">Experimental · Alex v2 · Editable outfit</span>
        </button>}
        {models?.map(({ body, gender }) => (
          <button
            key={body.id + body.version}
            data-testid={'anime-' + body.id}
            className={card}
            onClick={() => start(gender, body.id, body.version)}
          >
            <ArrowRight className="float-right w-4 h-4 text-[#B5A2F4]" />
            <strong className="block">{body.name}</strong>
            <span className="text-xs text-[#9296A5]">{gender} · v{body.version}</span>
          </button>
        ))}
      </div>
      {Object.entries(universes).map(([universe, names]) => (
        <section key={universe} className="space-y-3">
          <h2 className="text-[#B5A2F4]">{universe}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {names.map((name) => (
              <div key={name} className="flex flex-col gap-1">
              <button data-testid={'cast-'+name} onClick={()=>openCast(name)}
                className="group rounded-xl overflow-hidden text-left bg-[#191921] border border-[#34323F] hover:border-[#B5A2F4] cursor-pointer">
                <img loading="lazy" alt="" width="400" height="400"
                  className="w-full bg-gradient-to-b from-[#39324D] to-[#211F30]"
                  src={import.meta.env.DEV && name === 'Sakura'
                    ? new URL('../animeModels/previews/SakuraStudio.webp', import.meta.url).href
                    : new URL(`../animeModels/previews/${name}.webp`, import.meta.url).href} />
                <span className="block p-3 space-y-1">
                  <small className="block text-[#B5A2F4]">{universe}</small>
                  <strong className="block">{characters[name]}</strong>
                  <small className="block text-[#BEBBCC]">{import.meta.env.DEV ? 'Experimental · Morphs, sculpt & outfit' : 'Experimental · Pose, tint, push & pull'}</small>
                  <span className="flex items-center gap-2 pt-2 text-sm text-[#C7ADFF]">Source preview <ArrowRight size={14}/></span>
                </span>
              </button>
              {import.meta.env.DEV && (
                <button data-testid={'native-'+name}
                  onClick={() => start(profiles[name].gender, nativeId(name), version)}
                  className="rounded-lg bg-[#9170dc] text-white py-2 text-sm font-medium cursor-pointer hover:bg-[#a482ef]">
                  Open in Studio
                </button>
              )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

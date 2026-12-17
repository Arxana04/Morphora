import React from 'react';
import { ArrowRight, FolderOpen, Lock, Sparkles, Upload, User, Users } from 'lucide-react';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

const AnimeModels = React.lazy(() => import('../animeModels/AnimeModels'));

interface StartScreenProps {
  onOpenLibrary: () => void;
  onOpenImport: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  onOpenLibrary,
  onOpenImport,
}) => {
  const enterStudioWithGender = useCreatorStore((s) => s.enterStudioWithGender);
  const savedCount = useCreatorStore((s) => s.savedCharacters.length);

  const [anime, setAnime] = React.useState(false);
  if (anime) return <React.Suspense fallback={<div>Loading Anime Models…</div>}>
    <AnimeModels close={() => setAnime(false)} />
  </React.Suspense>;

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
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded bg-[#9275E8]/20 border border-[#9275E8]/50 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-[#B5A2F4]" />
          </div>
          <span className="text-xs font-semibold tracking-wider uppercase text-[#F1F1F5]">
            Character Studio
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1D2029] border border-[#30333E] text-[#9296A5]">
            Phase 1
          </span>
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
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10">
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

            <button type="button" data-testid="choose-anime-models" onClick={() => setAnime(true)}
              className="md:col-span-3 md:row-start-2 flex items-center justify-between text-left rounded-xl border border-[#60478e] bg-[#211c32] hover:bg-[#302543] p-5">
              <span><strong>Anime Models</strong><span className="block text-xs text-[#c1b8d5] mt-1">8 editable characters · Sculpt, pose and export GLB</span></span>
              <ArrowRight size={18} />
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
      </main>
    </div>
  );
};

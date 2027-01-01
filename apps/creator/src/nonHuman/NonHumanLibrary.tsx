import { StudioLights } from '../components/StudioLights'
import { StudioEffects } from '../components/StudioEffects'
import { OrbitEditor } from './OrbitEditor';
import { enterBeastStudio } from './beast';
import React from 'react';
import { ThemeToggle } from '../components/StudioTheme';
import { MorphoraWordmark } from '../brand/MorphoraLogo';
import { Canvas } from '@react-three/fiber';
import { Bounds, OrbitControls, useGLTF } from '@react-three/drei';
import { ArrowLeft, Box, Download, FolderPlus, PawPrint } from 'lucide-react';
import { NON_HUMAN_KINDS, NON_HUMAN_MODELS, type NonHumanModel } from './library';

const REPO_DOCS = 'https://github.com/Arxana04/Morphora/blob/main/apps/creator/src/nonHuman/README.md';

/** Library paths are relative to public/, so they also work when the site is served from a sub-path. */
const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path}`;

const kindLabel = (kind: NonHumanModel['kind']) => NON_HUMAN_KINDS.find((k) => k.id === kind)?.label ?? kind;

const Model: React.FC<{ url: string }> = ({ url }) => {
  const { scene } = useGLTF(url);
  return <><primitive object={scene} /><StudioEffects root={scene}/></>;
};

class ViewerBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="grid h-full place-items-center px-6 text-center text-[13px] text-[#F2A4FA]">
          This model could not be loaded. Check that its .glb file exists and is self-contained.
        </p>
      );
    }
    return this.props.children;
  }
}

const Viewer: React.FC<{ model: NonHumanModel }> = ({ model }) => (
  <ViewerBoundary key={model.id}>
    <Canvas camera={{ position: [0, 1.2, 3.6], fov: 35 }} dpr={[1, 1.6]} data-testid="non-human-viewer">
      <StudioLights />
      <React.Suspense fallback={null}>
        <Bounds fit clip observe margin={1.4}>
          <Model url={assetUrl(model.model)} />
        </Bounds>
      </React.Suspense>
      <OrbitControls makeDefault enableDamping />
    </Canvas>
  </ViewerBoundary>
);

const EmptyState: React.FC = () => (
  <div data-testid="non-human-empty" className="mx-auto mt-10 max-w-xl rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
    <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#7C5CFF]/15">
      <FolderPlus className="h-6 w-6 text-[#C9B8FF]" />
    </span>
    <h2 className="font-display mt-5 text-xl font-semibold">No models yet</h2>
    <p className="mt-2 text-[13.5px] leading-relaxed text-[#A19CB5]">
      Put a self-contained <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px]">.glb</code> in{' '}
      <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px]">public/non-human/</code> and add an entry to{' '}
      <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px]">src/nonHuman/library.ts</code>. It shows up here with a 3D preview.
    </p>
    <a
      href={REPO_DOCS}
      target="_blank"
      rel="noreferrer"
      className="mt-6 inline-flex h-10 items-center rounded-full border border-white/10 bg-white/[0.04] px-4 text-[13px] text-[#DCD3FF] transition-colors hover:border-[#7C5CFF]/60"
    >
      How to add a model
    </a>
  </div>
);

export default function NonHumanLibrary({ close }: { close: () => void }) {
  const [selected, select] = React.useState<NonHumanModel | null>(NON_HUMAN_MODELS[0] ?? null);
  const count = NON_HUMAN_MODELS.length;
  const [editing, setEditing] = React.useState(false);
  // Leaving this page cancels a Beast that is still opening.
  const controller = React.useRef(new AbortController());
  React.useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current.abort();
  }, []);
  const [opening, setOpening] = React.useState(false);
  const [openError, setOpenError] = React.useState('');
  async function openBeast() {
    setOpening(true);
    setOpenError('');
    try {
      await enterBeastStudio(controller.current.signal);
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : String(error));
      setOpening(false);
    }
  }
  if (editing && selected?.id === 'orbit') {
    return <ViewerBoundary><OrbitEditor model={selected} close={() => setEditing(false)} /></ViewerBoundary>;
  }

  return (
    <main data-testid="non-human-library" className="h-[100dvh] overflow-auto bg-[#07060b] text-[#F5F3FB]">
      <header className="flex items-center gap-3 border-b border-white/[0.06] px-5 py-3">
        <button
          type="button"
          onClick={close}
          data-testid="non-human-back"
          className="flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 text-[13px] transition-colors hover:border-[#7C5CFF]/60 hover:bg-[#7C5CFF]/20 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div className="hidden sm:block"><MorphoraWordmark /></div>
        <PawPrint className="ml-2 h-4 w-4 text-[#C9B8FF]" aria-hidden="true" />
        <h1 className="text-[18px] font-semibold">Non-human</h1>
        <span className="text-[12px] text-[#A19CB5]">
          {count} {count === 1 ? 'model' : 'models'}
        </span>
        <div className="ml-auto flex items-center gap-3">
          {openError && <span role="alert" className="text-[12px]">{openError}</span>}
          <button
            type="button"
            disabled={opening}
            data-testid="choose-beast-hybrid"
            onClick={() => void openBeast()}
            className="btn-primary inline-flex h-9 items-center rounded-full px-4 text-[13px] font-medium text-white disabled:opacity-60 cursor-pointer"
          >
            {opening ? 'Opening…' : 'Beast Hybrid V1'} →
          </button>
          <ThemeToggle />
        </div>
      </header>

      {count === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_300px]">
          <section className="relative min-h-[60vh] overflow-hidden rounded-2xl border border-white/[0.06] bg-[radial-gradient(70%_70%_at_50%_40%,#2a2140_0%,#0b0912_75%)]">
            {selected && <Viewer model={selected} />}
          </section>
          <aside className="flex flex-col gap-3">
            <ul className="grid grid-cols-2 gap-3" aria-label="Models">
              {NON_HUMAN_MODELS.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    aria-pressed={selected?.id === m.id}
                    onClick={() => select(m)}
                    className="group relative block aspect-[3/4] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F0D16] text-left transition-colors hover:border-[#7C5CFF]/60 aria-pressed:border-[#B4A2FF] cursor-pointer"
                  >
                    {m.thumbnail ? (
                      <img src={assetUrl(m.thumbnail)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain pt-2 pb-16" />
                    ) : (
                      <Box className="absolute left-1/2 top-1/3 h-8 w-8 -translate-x-1/2 text-[#7E7994]" aria-hidden="true" />
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-[#1A1724] text-[#F5F3FB] p-2.5">
                      <span className="block text-[13px] font-medium">{m.name}</span>
                      <span className="block text-[11px] text-[#BDB4DC]">{kindLabel(m.kind)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {selected && (
              <div className="rounded-2xl border border-white/[0.06] bg-[#0F0D16] p-4 text-[13px]">
                <p className="font-semibold">{selected.name}</p>
                {selected.id === 'orbit' && (
                  <button type="button" disabled={opening} className="mt-3 rounded-xl border px-3 py-2 disabled:opacity-60" onClick={() => setEditing(true)}>
                    Edit Orbit
                  </button>
                )}
                {selected.description && <p className="mt-1 text-[#A19CB5]">{selected.description}</p>}
                <p className="mt-3 text-[11.5px] text-[#7E7994]">
                  {selected.credit} · {selected.license}
                </p>
                <a
                  href={assetUrl(selected.model)}
                  download
                  className="btn-primary mt-4 inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-white"
                >
                  <Download className="h-4 w-4" /> Download GLB
                </a>
              </div>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}

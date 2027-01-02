import { HeadSheet } from './HeadSheet';
import { Turnaround } from './Turnaround';
import React, { useState } from 'react';
import { BotMessageSquare, Box, Cpu, ExternalLink, Image as ImageIcon, Loader2, Pause, Play, Trash2, ScanLine, X } from 'lucide-react';
import { MAX_PROP_SIZE, MIN_PROP_SIZE, PROP_PLACEMENTS, propManager } from '../../runtime/props';
import { useCreatorStore, type PropPlacement } from '../../store/useCreatorStore';
import { PICTURE_VIEWS, type PictureView } from '../../photo/pictures';
import { PhotoToCharacter } from './PhotoToCharacter';
import { usePictureModel } from '../../pictureModel/session';
import { PictureModelCard } from './PictureModelCard';
import { SheetsPanel } from './SheetsPanel';
import { VideoTo4D } from './VideoTo4D';
import { AssistantPanel } from './AssistantPanel';
import { Card, CopyBlock, DropZone, Folding, PanelHeader, StatusDot } from './ui';
import { useTabList } from '../tabControls';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_GLB_BYTES = 50 * 1024 * 1024;

export function img2threejsPrompt(placement: PropPlacement): string {
  const where = PROP_PLACEMENTS.find((p) => p.id === placement)?.label.toLowerCase() ?? 'beside the character';
  return [
    'Use the Morphora MCP tools.',
    '1. Call morphora_get_reference_image to see my reference photo (it is saved to a local file for you).',
    '2. Reconstruct the main object in it as a self-contained .glb using the img2threejs skill (https://github.com/img2threejs/img2threejs).',
    `3. Import it with morphora_import_model, placement "${placement}" (${where}).`,
    '4. Compare morphora_screenshot with the photo and fix size or placement with morphora_update_prop.',
  ].join('\n');
}

/** Pictures in, character or prop out: on this computer, or with an AI assistant. */
export const CreatePanel: React.FC = () => {
  const reference = useCreatorStore((s) => s.reference);
  const pictures = useCreatorStore((s) => s.pictures);
  const addPictures = useCreatorStore((s) => s.addPictures);
  const removePicture = useCreatorStore((s) => s.removePicture);
  const showPicture = useCreatorStore((s) => s.showPicture);
  const setPictureView = useCreatorStore((s) => s.setPictureView);
  const updateReference = useCreatorStore((s) => s.updateReference);
  const clearReference = useCreatorStore((s) => s.clearReference);
  const props = useCreatorStore((s) => s.props);
  const agentBridge = useCreatorStore((s) => s.agentBridge);
  const setSelectedCategory = useCreatorStore((s) => s.setSelectedCategory);

  const [placement, setPlacement] = useState<PropPlacement>('hand_r');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPictures = (files: File[]) => {
    const problems: string[] = [];
    const good = files.filter((file) => {
      const problem = !IMAGE_TYPES.includes(file.type) ? 'is not a PNG, JPEG or WebP picture' : file.size > MAX_IMAGE_BYTES ? 'is larger than 15 MB' : null;
      if (problem) problems.push(`${file.name} ${problem}.`);
      return !problem;
    });
    setError(problems.join(' ') || null);
    if (good.length) addPictures(good.map((file) => ({ blob: file, name: file.name })));
  };

  const onModel = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.glb')) return setError('Choose a .glb file (binary glTF).');
    if (file.size > MAX_GLB_BYTES) return setError('That model is larger than 50 MB.');
    setImporting(true);
    try {
      await propManager.add(await file.arrayBuffer(), {
        name: file.name.replace(/\.glb$/i, ''),
        placement,
        source: 'upload',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const assistantReady = agentBridge === 'connected';
  const editable = usePictureModel((s) => s.mode === 'editable');
  const building = usePictureModel((s) => !!s.busy);
  const assisted = useCreatorStore((s) => s.selectedCategory === 'assistant');
  const createTabs = useTabList(
    ['here', 'assistant'] as const,
    assisted ? 'assistant' : 'here',
    (id) => setSelectedCategory(id === 'assistant' ? 'assistant' : 'imageTo3d'),
  );

  return (
    <div data-testid="image-to-3d-panel" className="pb-4">
      <PanelHeader
        icon={<ScanLine className="w-3.5 h-3.5" />}
        title="Image to 3D"
        subtitle="Choose an output. Your reference pictures stay available in both modes."
      />

      <div className="p-3 space-y-3">
        <div role="group" aria-label="3D output" className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--line)] p-1">
          {(['model', 'editable'] as const).map((mode) => (
            <button key={mode} type="button" data-testid={'image-mode-' + mode} disabled={building}
              aria-pressed={editable === (mode === 'editable')}
              onClick={() => {
                if (editable !== (mode === 'editable')) usePictureModel.setState({ mode, open: false });
                if (assisted) setSelectedCategory('imageTo3d');
              }}
              className="rounded-md py-2 text-xs font-medium text-[var(--muted)] aria-pressed:bg-[#6433b7] aria-pressed:text-white disabled:opacity-60">
              {mode === 'model' ? 'Non-editable' : 'Editable'}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--muted)]">
          {editable ? 'Review the match and apply selected parts to your Studio character.'
            : 'Build a textured GLB for preview and download. Its parts stay fixed.'}
        </p>
        {error && (
          <div role="alert" data-testid="image-to-3d-error" className="rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-200">
            {error}
          </div>
        )}

        <Card step={1} title="Reference pictures" aside={pictures.length > 0 && <span className="text-[10px] text-[#7E7994]">{pictures.length}</span>}>
          {pictures.length === 1 && <Turnaround key={pictures[0]!.id} source={pictures[0]!} />}
          {editable && pictures.length === 1 && <HeadSheet key={'hair-' + pictures[0]!.id} source={pictures[0]!} />}
          {pictures.length > 0 && (
            <ul data-testid="reference-pictures" className="grid grid-cols-2 gap-2">
              {pictures.map((picture) => {
                const shown = reference?.url === picture.url, found = picture.found;
                return (
                  <li key={picture.id} data-testid="reference-picture" className="min-w-0 space-y-1">
                    <div className="relative">
                      <button
                        type="button"
                        aria-pressed={shown}
                        aria-label={`Show ${picture.name} in the viewport`}
                        title={picture.name}
                        onClick={() => showPicture(picture.id)}
                        className="block w-full rounded-md border border-[#2A2638] aria-pressed:border-[#7C5CFF] overflow-hidden cursor-pointer"
                      >
                        <img src={picture.url} alt="" className="w-full h-24 object-contain bg-[var(--paper)]" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${picture.name}`}
                        onClick={() => removePicture(picture.id)}
                        className="absolute top-1 right-1 p-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <select
                      aria-label={`What ${picture.name} shows`}
                      value={picture.view ?? 'auto'}
                      onChange={(e) => setPictureView(picture.id, e.target.value === 'auto' ? undefined : (e.target.value as PictureView))}
                      className="w-full bg-[#0A0910] text-[10.5px] text-[#F5F3FB] border border-[#2A2638] rounded px-1 py-0.5"
                    >
                      <option value="auto">{found && !picture.view ? (found.view === 'skip' ? 'Not usable' : `Found: ${PICTURE_VIEWS[found.view]}`) : 'Detect for me'}</option>
                      {(Object.keys(PICTURE_VIEWS) as PictureView[]).map((view) => <option key={view} value={view}>{PICTURE_VIEWS[view]}</option>)}
                    </select>
                  </li>
                );
              })}
            </ul>
          )}
          <DropZone
            compact={pictures.length > 0}
            testId="reference-dropzone"
            accept={IMAGE_TYPES.join(',')}
            title={pictures.length ? 'Add more pictures' : 'Drop pictures or click to browse'}
            hint="Any number, any order · PNG, JPEG or WebP · stays on this device"
            onFiles={onPictures}
          />
          {reference && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => updateReference({ mode: reference.mode === 'card' ? 'overlay' : 'card', visible: true })}
                className="px-2 py-0.5 rounded border border-[#2A2638] text-[10.5px] text-[var(--ink)] hover:border-[#7C5CFF] cursor-pointer"
              >
                {reference.mode === 'card' ? 'Overlay on viewport' : 'Show as card'}
              </button>
              <button
                type="button"
                onClick={clearReference}
                className="px-2 py-0.5 rounded border border-[#2A2638] text-[10.5px] text-[#A19CB5] hover:text-red-300 hover:border-red-400/50 cursor-pointer"
              >
                Remove all
              </button>
            </div>
          )}
        </Card>

        {!editable && <PictureModelCard />}

        <SheetsPanel editable={editable} />

        <div role="tablist" aria-label="Who builds the character" className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-1">
          {([['here', 'On this computer', Cpu], ['assistant', 'AI assistant', BotMessageSquare]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" {...createTabs.tabProps(id)} data-testid={'create-with-' + id}
              onClick={() => setSelectedCategory(id === 'assistant' ? 'assistant' : 'imageTo3d')}
              className="flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-[11px] text-[var(--muted)] hover:text-[var(--ink)] aria-selected:bg-[#7C5CFF]/25 aria-selected:text-[var(--ink)] cursor-pointer">
              <Icon className="size-3.5 shrink-0" /> {label}{id === 'assistant' && assistantReady && <StatusDot tone="ok" />}
            </button>
          ))}
        </div>
        {/* Stays mounted, so a review in progress survives a look at the assistant. */}
        <div {...(!assisted ? createTabs.panelProps('here') : {})} hidden={assisted || !editable}><PhotoToCharacter /></div>
        {assisted && <div {...createTabs.panelProps('assistant')}><AssistantPanel /></div>}

        <Folding step={4} title="Props and video" open={props.length > 0}>
        <Card title="Turn an object into a 3D prop">
          <label className="flex items-center justify-between gap-2 text-[11px] text-[#A19CB5]">
            Attach to
            <select
              value={placement}
              data-testid="prop-placement-select"
              onChange={(e) => setPlacement(e.target.value as PropPlacement)}
              className="bg-[#0A0910] text-[11px] text-[#F5F3FB] border border-[#2A2638] rounded px-1.5 py-1 focus:outline-none focus:border-[#7C5CFF]"
            >
              {PROP_PLACEMENTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <div className="rounded-md border border-[#7C5CFF]/35 bg-[#7C5CFF]/[0.06] p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink)]">
              <BotMessageSquare className="w-3.5 h-3.5 text-[#B4A2FF]" /> With your AI assistant
              <span className="ml-auto flex items-center gap-1 text-[10px] font-normal text-[#A19CB5]">
                {assistantReady && <><StatusDot tone="ok" /> MCP connected</>}
              </span>
            </div>
            <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
              Your assistant reads your photo, builds the model with{' '}
              <a
                href="https://github.com/img2threejs/img2threejs"
                target="_blank"
                rel="noreferrer"
                className="text-[#B4A2FF] hover:underline inline-flex items-center gap-0.5"
              >
                img2threejs <ExternalLink className="w-2.5 h-2.5" />
              </a>{' '}
              and drops it in here. Paste this into your assistant:
            </p>
            <CopyBlock id="img2threejs-prompt" testId="img2threejs-prompt" text={img2threejsPrompt(placement)} wrap />
            {!reference && <p className="text-[10px] text-amber-300/90">Add a reference photo first so the assistant can see it.</p>}
            <button
              type="button"
              onClick={() => setSelectedCategory('assistant')}
              className="text-[10.5px] text-[#B4A2FF] hover:underline cursor-pointer"
            >
              Set up an assistant →
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink)]">
              <Box className="w-3.5 h-3.5 text-[#A19CB5]" /> Or import a GLB you already have
            </div>
            {importing ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#3A3550] py-4 text-[11px] text-[#A19CB5]">
                <Loader2 className="w-4 h-4 animate-spin text-[#B4A2FF]" /> Checking and loading model…
              </div>
            ) : (
              <DropZone
                compact
                testId="glb-dropzone"
                accept=".glb,model/gltf-binary"
                title="Drop a .glb or click to browse"
                hint="img2threejs, TRELLIS, Tripo, Hyper3D, Blender · self-contained · ≤ 50 MB"
                onFile={(file) => void onModel(file)}
              />
            )}
          </div>
        </Card>

        <VideoTo4D placement={placement} />

        <Card title="Models in scene" aside={<span className="text-[10px] text-[#7E7994]">{props.length} / 8</span>}>
          {props.length === 0 ? (
            <p className="text-[11px] text-[#7E7994] flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" /> Nothing imported yet.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="prop-list">
              {props.map((prop) => (
                <li key={prop.id} className="rounded-md border border-[#2A2638] bg-[var(--paper)] p-2 space-y-1.5" data-testid={`prop-${prop.id}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#F5F3FB] truncate flex-1" title={prop.name}>
                      {prop.name}
                    </span>
                    {prop.source === 'agent' && (
                      <span className="text-[9px] px-1 rounded bg-[#7C5CFF]/20 text-[var(--accent)]">AI</span>
                    )}
                    <span className="text-[10px] text-[#7E7994]">{prop.triangles.toLocaleString()} tris</span>
                    {prop.animated && (
                      <button
                        type="button"
                        aria-label={`${prop.playing ? 'Pause' : 'Play'} ${prop.name}`}
                        onClick={() => propManager.update(prop.id, { playing: !prop.playing })}
                        className="p-0.5 rounded text-[#B4A2FF] hover:text-white cursor-pointer"
                      >
                        {prop.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${prop.name}`}
                      onClick={() => propManager.remove(prop.id)}
                      className="p-0.5 rounded text-[#A19CB5] hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Placement of ${prop.name}`}
                      value={prop.placement}
                      onChange={(e) => propManager.update(prop.id, { placement: e.target.value as PropPlacement })}
                      className="bg-[#0A0910] text-[10.5px] text-[#F5F3FB] border border-[#2A2638] rounded px-1 py-0.5"
                    >
                      {PROP_PLACEMENTS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="range"
                      aria-label={`Size of ${prop.name}`}
                      min={MIN_PROP_SIZE}
                      max={MAX_PROP_SIZE}
                      step={0.01}
                      value={prop.size}
                      onChange={(e) => propManager.update(prop.id, { size: Number(e.target.value) })}
                      className="flex-1 accent-[#7C5CFF]"
                    />
                    <span className="w-11 text-right text-[10px] tabular-nums text-[#A19CB5]">{prop.size.toFixed(2)} m</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10px] leading-relaxed text-[#6C6782]">
            Imported models live in this session only and are not stored in saved characters. Models attached to the body are included in GLB export.
          </p>
        </Card>
        </Folding>
      </div>
    </div>
  );
};

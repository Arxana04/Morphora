import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { propManager } from '../../runtime/props';
import { generate, generatorStatus, type GeneratorStatus } from '../../runtime/generators';
import type { PropPlacement } from '../../store/useCreatorStore';
import { Card } from './ui';

const REPO = 'https://github.com/facebookresearch/actionmeshv2';
const file = 'block w-full text-[10.5px] text-[#A19CB5] file:mr-2 file:rounded file:border file:border-[#2A2638] file:bg-[#17141F] file:px-2 file:py-1 file:text-[10.5px] file:text-[#F5F3FB]';

/** Video → animated 3D model through an ActionMeshV2 checkout the user installs. */
export const VideoTo4D: React.FC<{ placement: PropPlacement }> = ({ placement }) => {
  const [status, setStatus] = useState<GeneratorStatus | null | undefined>();
  const [video, setVideo] = useState<File | null>(null);
  const [asset, setAsset] = useState<File | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void generatorStatus(controller.signal).then((s) => !controller.signal.aborted && setStatus(s));
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, []);

  const run = async () => {
    if (!video) return;
    const controller = new AbortController();
    request.current = controller;
    setNote('');
    setBusy('Starting');
    try {
      const glb = await generate('video4d', { noncommercial: accepted }, {
        files: asset ? { video, asset } : { video }, signal: controller.signal, onProgress: (_, message) => setBusy(message),
      });
      controller.signal.throwIfAborted();
      await propManager.add(glb, { name: video.name.replace(/\.[^.]+$/, ''), placement, source: 'upload' });
      setNote('Added to the scene.');
    } catch (e) {
      if (!controller.signal.aborted) setNote(e instanceof Error ? e.message : 'Generation failed.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy('');
      }
    }
  };
  const ready = status?.video4d.ready;

  return (
    <Card title="Video → animated model" aside={<span className="text-[10px] text-amber-300/90">Noncommercial</span>}>
      <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
        <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-[#B4A2FF] hover:underline">
          ActionMeshV2 <ExternalLink className="w-2.5 h-2.5" />
        </a>{' '}
        turns a video into a moving 3D model. Meta licenses the tool and everything made with it for noncommercial research only, so results cannot go into a commercial game.
      </p>
      {ready ? (
        <div className="space-y-2 text-[11px] text-[#F5F3FB]">
          <label className="block space-y-1">Video, 16 frames or more
            <input type="file" accept="video/mp4,video/webm,video/quicktime" data-testid="video4d-video" className={file} disabled={!!busy} onChange={(e) => setVideo(e.target.files?.[0] ?? null)} />
          </label>
          <label className="block space-y-1">Your own model to animate (optional .glb, posed like the first frame)
            <input type="file" accept=".glb" className={file} disabled={!!busy} onChange={(e) => setAsset(e.target.files?.[0] ?? null)} />
          </label>
          <label className="flex items-start gap-1.5 text-[10.5px]">
            <input type="checkbox" data-testid="video4d-accept" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            I will use the result for noncommercial research only.
          </label>
          {busy ? (
            <div className="flex justify-between gap-2"><span>{busy}</span>
              <button type="button" className="underline cursor-pointer" onClick={() => request.current?.abort()}>Cancel</button>
            </div>
          ) : (
            <button type="button" data-testid="video4d-generate" disabled={!video || !accepted} onClick={() => void run()}
              className="w-full rounded border border-[#7C5CFF]/60 py-1.5 cursor-pointer hover:bg-[#7C5CFF]/20 disabled:cursor-default disabled:opacity-40">
              Create animated model
            </button>
          )}
        </div>
      ) : (
        <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
          {status === undefined ? 'Checking this computer…' : 'Needs an NVIDIA GPU and your own ActionMeshV2 install; docs/GENERATORS.md has the steps. An animated .glb made elsewhere can be imported above and plays here.'}
        </p>
      )}
      <p role="status" className="text-[10.5px] text-[#F5F3FB]">{note}</p>
    </Card>
  );
};

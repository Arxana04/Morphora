import { isAdultTemplate, isRiggedBody } from '@character-studio/shared-types';
import React from 'react';
import { Bone, Box, Camera, Download, Eye, Film, Grid3X3, Image as ImageIcon, ImageOff, Loader2, Maximize2, Minimize2, RotateCcw, Sun, ZoomIn, ZoomOut } from 'lucide-react';
import { savePicture, saveTurntable, stopTurntable, useCapture } from '../runtime/capture';
import { inspectionModes, type FaceMode } from '../runtime/anime';
import { useCreatorStore, type CameraViewPreset, type LightingPreset } from '../store/useCreatorStore';
import { LIGHTING_PRESETS } from './StudioLights';

export const isIllustratedBody = isRiggedBody;

const VIEWS: Array<[CameraViewPreset, string, string]> = [
  ['front', 'Front', '1'], ['left', 'Left', '3'], ['right', 'Right', ''], ['back', 'Back', ''], ['threeQuarterLeft', '3/4 L', ''], ['threeQuarterRight', '3/4 R', ''], ['top', 'Top', '7'],
];
const FOCUS: Array<[CameraViewPreset, string, string]> = [['fullBody', 'Full', ''], ['upperBody', 'Upper', ''], ['face', 'Face', ''], ['fit', 'Fit', 'F']];
const text = 'rounded px-1.5 py-1 text-[11px] leading-none text-[var(--ink)] hover:bg-[#7C5CFF]/20 aria-pressed:bg-[#7C5CFF] aria-pressed:text-white cursor-pointer whitespace-nowrap';
const icon = 'grid size-6 place-items-center rounded text-[var(--muted)] hover:bg-[#7C5CFF]/20 hover:text-[var(--ink)] aria-pressed:bg-[#7C5CFF]/25 aria-pressed:text-[var(--accent)] cursor-pointer';
const Rule = () => <span aria-hidden className="mx-0.5 h-4 w-px bg-[var(--line)]" />;

function PictureMenu() {
  const busy = useCapture((s) => s.busy), progress = useCapture((s) => s.progress), menu = React.useRef<HTMLDivElement>(null);
  const setError = useCreatorStore((s) => s.setErrorMessage);
  const run = async (job: () => Promise<void>) => {
    menu.current?.hidePopover();
    try { await job(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const item = 'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink)] hover:bg-[#7C5CFF]/20 cursor-pointer';
  if (busy === 'Filming…') {
    const pct = Math.round((progress ?? 0) * 100);
    return (
      <button type="button" data-testid="stop-turntable" title="Stop turntable video (Esc)" aria-label={`Stop turntable video (${pct}%)`} className={text + ' flex items-center gap-1'} onClick={stopTurntable}>
        <Loader2 className="size-3.5 animate-spin" /> Stop ({pct}%)
      </button>
    );
  }
  return (
    <>
      <button type="button" data-testid="picture-menu" popoverTarget="picture-menu" disabled={!!busy} title="Save a picture or video" aria-label="Save a picture or video" className={busy ? text + ' flex items-center gap-1' : icon}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          if (menu.current) { menu.current.style.left = Math.max(8, Math.min(box.left, innerWidth - 208)) + 'px'; menu.current.style.top = box.bottom + 6 + 'px'; }
        }}>
        {busy ? <><Loader2 className="size-3.5 animate-spin" /> {busy}</> : <Camera className="size-3.5" />}
      </button>
      <div id="picture-menu" ref={menu} popover="auto" className="fixed m-0 w-50 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-1.5 shadow-xl">
        <button type="button" data-testid="save-picture" className={item} onClick={() => void run(() => savePicture())}><ImageIcon className="size-3.5" /> Save picture</button>
        <button type="button" data-testid="save-cutout" className={item} onClick={() => void run(() => savePicture({ transparent: true }))}><ImageOff className="size-3.5" /> Without background</button>
        <button type="button" data-testid="save-turntable" className={item} onClick={() => void run(() => saveTurntable())}><Film className="size-3.5" /> Turntable video</button>
      </div>
    </>
  );
}

interface Props {
  cast?: boolean;
  onExport?: () => void;
  zoom: (factor: number) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  faceMode: FaceMode;
  onFaceMode: (mode: FaceMode) => void;
  /** Developer buttons. */
  children?: React.ReactNode;
}

/** Everything about how the character is shown, docked above the picture so it never covers it. */
export const ViewportBar: React.FC<Props> = ({ cast, onExport, zoom, fullscreen, onFullscreen, faceMode, onFaceMode, children }) => {
  const s = useCreatorStore(), look = s.config.appearance.look ?? 'anime', bodyId = s.config.body.assetId;
  const label = bodyId === 'body_female_anya_v2' ? 'Anya shading inspection' : 'Alex shading inspection';
  const toggle = (id: string, on: boolean, set: (v: boolean) => void, title: string, Icon: typeof Box) => (
    <button type="button" data-testid={'toggle-' + id} aria-pressed={on} title={title} aria-label={title} className={icon} onClick={() => set(!on)}><Icon className="size-3.5" /></button>
  );
  return (
    <div role="toolbar" aria-label="Viewport" className="viewport-bar flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--line)] bg-[var(--panel)] px-2 py-1">
      <div className="flex items-center gap-0.5">
        {VIEWS.map(([id, name, key]) => <button key={id} type="button" data-testid={'cam-preset-' + id} title={key && `Key ${key}`} className={text} onClick={() => s.triggerCameraPreset(id)}>{name}</button>)}
        <Rule />
        {FOCUS.map(([id, name, key]) => <button key={id} type="button" data-testid={'cam-focus-' + id} title={key && `Key ${key}`} className={text + ' text-[var(--accent)]'} onClick={() => s.triggerCameraPreset(id)}>{name}</button>)}
        <Rule />
        <button type="button" data-testid="cam-zoom-in" title="Zoom in" aria-label="Zoom in" className={icon} onClick={() => zoom(0.78)}><ZoomIn className="size-3.5" /></button>
        <button type="button" data-testid="cam-zoom-out" title="Zoom out" aria-label="Zoom out" className={icon} onClick={() => zoom(1.28)}><ZoomOut className="size-3.5" /></button>
        <button type="button" data-testid="cam-reset" title="Reset camera" aria-label="Reset camera" className={icon} onClick={() => s.triggerCameraPreset('reset')}><RotateCcw className="size-3.5" /></button>
      </div>
      <div className="flex items-center gap-0.5">
        <div role="group" aria-label="Character look" className="flex rounded-md border border-[var(--line)] p-px">
          {([['anime', 'Anime', 'Cel shading with outlines'], ['realistic', 'Realistic', 'Physically based skin, hair, eyes and cloth']] as const).map(([id, name, title]) => (
            <button key={id} type="button" data-testid={'look-' + id} aria-pressed={look === id} title={title} className={text} onClick={() => s.setLook(id)}>{name}</button>
          ))}
        </div>
        <label className="ml-1 flex items-center gap-1 text-[var(--muted)]" title="Lighting">
          <Sun className="size-3.5" />
          <select aria-label="Lighting preset" data-testid="lighting-preset-select" value={s.lightingPreset} onChange={(e) => s.setLightingPreset(e.target.value as LightingPreset)}
            className="max-w-28 rounded border border-[var(--line)] bg-[var(--paper)] px-1 py-0.5 text-[11px] text-[var(--ink)]">
            {Object.entries(LIGHTING_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        {!cast && import.meta.env.DEV && look === 'anime' && !isAdultTemplate(bodyId) && isIllustratedBody(bodyId) && (
          <select aria-label={label} title={label} value={faceMode} onChange={(e) => onFaceMode(e.target.value as FaceMode)}
            className="max-w-24 rounded border border-[var(--line)] bg-[var(--paper)] px-1 py-0.5 text-[11px] text-[var(--ink)]">
            {inspectionModes.map((mode) => <option key={mode}>{mode}</option>)}
          </select>
        )}
        <Rule />
        <button type="button" data-testid="toggle-projection" title="Perspective or flat camera" className={text} onClick={() => s.setCameraProjection(s.cameraProjection === 'perspective' ? 'orthographic' : 'perspective')}>{s.cameraProjection === 'perspective' ? 'Persp' : 'Ortho'}</button>
        {toggle('wireframe', s.wireframe, s.setWireframe, 'Wireframe', Box)}
        {toggle('skeleton', s.showSkeleton, s.setShowSkeleton, 'Skeleton', Bone)}
        {toggle('grid', s.showGrid, s.setShowGrid, 'Ground grid', Grid3X3)}
        {toggle('shadows', s.showShadows, s.setShowShadows, 'Shadows', Eye)}
        <Rule />
        <PictureMenu />
        {onExport && <button type="button" title="Export character" aria-label="Export character" className={icon} onClick={onExport}><Download className="size-3.5" /></button>}
        <button type="button" data-testid="toggle-fullscreen" title="Fullscreen" aria-label="Fullscreen" aria-pressed={fullscreen} className={icon} onClick={onFullscreen}>{fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button>
        {children}
      </div>
    </div>
  );
};

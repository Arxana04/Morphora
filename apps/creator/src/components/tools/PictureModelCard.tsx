import React from 'react';
import { Box, Download, Loader2 } from 'lucide-react';
import { closePictureModel, FACE_MOVES, findKeptModel, makePictureModel, openPictureModel, savePictureModel, usePictureModel, type FaceMove } from '../../pictureModel/session';
import { useCreatorStore } from '../../store/useCreatorStore';
import { Card } from './ui';

const small = 'cursor-pointer rounded border border-[#2A2638] bg-[#1A1724] px-2 py-1.5 text-[11px] text-[#F5F3FB] hover:border-[#7C5CFF]/50 aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/22 disabled:cursor-not-allowed disabled:opacity-50';
const SIDES: [string, number][] = [['Front', 0], ['Left', 90], ['Back', 180], ['Right', -90]];

/** A solid model with the drawing of the pictures on it. */
export const PictureModelCard: React.FC = () => {
  const pictures = useCreatorStore((s) => s.pictures), s = usePictureModel();
  React.useEffect(() => { void findKeptModel(); }, []);
  return (
    <Card step={2} title="Make a 3D model that looks like the pictures">
      <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">Builds the shape from the outlines and paints it with your own pictures. It needs the whole character from the front. Back and side pictures make those sides match too. Everything stays on this device.</p>
      <button type="button" data-testid="picture-model-make" disabled={!pictures.length || !!s.busy} onClick={() => void makePictureModel(pictures)}
        className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#6433b7] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#7440cc] disabled:cursor-default disabled:opacity-50">
        {s.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Box className="h-3.5 w-3.5" />}
        {s.busy ? `${s.busy}…` : s.bytes ? 'Make it again' : 'Make the 3D model'}
      </button>
      {s.error && <p role="alert" data-testid="picture-model-error" className="text-[11px] text-red-200">{s.error}</p>}
      {s.bytes && (
        <div data-testid="picture-model-tools" className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" data-testid="picture-model-show" className={small} onClick={s.open ? closePictureModel : openPictureModel}>{s.open ? 'Back to the studio' : 'Show the model'}</button>
            <button type="button" data-testid="picture-model-save" className={small + ' flex items-center justify-center gap-1'} onClick={savePictureModel}><Download className="h-3 w-3" />Download GLB</button>
          </div>
          {s.open && (
            <>
              <div className="grid grid-cols-4 gap-1.5">{SIDES.map(([label, turn]) => <button key={label} type="button" data-testid={`picture-model-side-${label.toLowerCase()}`} className={small} onClick={() => usePictureModel.setState({ view: { turn, count: s.view.count + 1 } })}>{label}</button>)}</div>
              <h4 className="text-[11px] font-semibold text-[#F5F3FB]">Movement</h4>
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">{['', ...s.motions].map((m) => <button key={m} type="button" data-testid={`picture-model-motion-${m || 'pose'}`} aria-pressed={s.motion === m} className={small} onClick={() => usePictureModel.setState({ motion: m })}>{m.replace(/_/g, ' ').replace(' Forward', '') || 'Picture pose'}</button>)}</div>
              <h4 className="text-[11px] font-semibold text-[#F5F3FB]">Face</h4>
              <div className="space-y-1.5">{(Object.keys(FACE_MOVES) as FaceMove[]).map((id) => (
                <label key={id} className="flex items-center gap-2 text-[11px] text-[#BDB9CC]"><span className="w-24 shrink-0">{FACE_MOVES[id]}</span>
                  <input type="range" min={0} max={1} step={0.01} value={s.face[id] ?? 0} data-testid={`picture-model-face-${id}`} className="min-w-0 flex-1 accent-[#7C5CFF]" onChange={(e) => usePictureModel.setState({ face: { ...s.face, [id]: Number(e.target.value) } })} /></label>
              ))}</div>
            </>
          )}
          {s.notes.length > 0 && <ul data-testid="picture-model-notes" className="list-disc space-y-0.5 pl-4 text-[10px] leading-relaxed text-amber-300/90">{s.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        </div>
      )}
    </Card>
  );
};

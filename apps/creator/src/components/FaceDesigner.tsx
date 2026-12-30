import React from 'react';
import { ashEyes, oceanEyes, drawAshEyes, drawOceanEyes, drawRubyDoll, rubyDoll, drawPinkDoll, pinkDoll } from '@character-studio/character-assembler';
import { CheckCircle2, Plus, X } from 'lucide-react';
import {
  editFaceDesign,
  faceControlKeys,
  faceControlsOf,
  supportsFaceMarks,
  faceControls,
  faceMarkKinds,
  faceMarkSides,
  MAX_FACE_MARKS,
  type FaceDesign,
  type FaceMark,
  type FaceMarkKind,
} from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';

const maleStyles = [
  [ashEyes, drawAshEyes, ashEyes.id],
  [oceanEyes, (ctx: CanvasRenderingContext2D) => drawOceanEyes(ctx), oceanEyes.id],
] as const;

const femaleStyles = [
  [rubyDoll, drawRubyDoll, 'ruby-doll'],
  [pinkDoll, drawPinkDoll, 'pink-doll'],
] as const;

const groups = [...new Set(faceControlKeys.map((key) => faceControls[key].group))];
const paints = [
  { key: 'irisColor', label: 'Iris color', reset: 'face-iris-reset', painted: '#F0C828' },
  { key: 'browColor', label: 'Brow color', reset: 'face-brow-reset', painted: '#241C30' },
] as const;
const button = 'h-7 rounded-lg border border-[#39334b] bg-[#191622] px-2 text-[11px] hover:border-violet-400 cursor-pointer';

export const FaceDesigner: React.FC<{ section: 'eyes' | 'details' }> = ({section}) => {
  const design = useCreatorStore((s) => s.config.appearance.faceDesign);
  const setDesign = useCreatorStore((s) => s.setFaceDesign);
  const bodyId = useCreatorStore((s) => s.config.body.assetId), controls = faceControlsOf(bodyId);
  const edit = (patch: Partial<Record<keyof FaceDesign, unknown>>, key: string) =>
    setDesign(editFaceDesign(design, patch).design, key);
  const marks = design?.marks ?? [];
  const setMark = (index: number, patch: Partial<FaceMark>) =>
    edit({ marks: marks.map((mark, i) => (i === index ? { ...mark, ...patch } : mark)) }, 'marks:' + index);

  return (
    <section aria-label={section} className="space-y-3 border-y border-white/10 py-3">
      {section === 'eyes' && <EyeStyleCards />}
      {groups.filter(group => section !== 'details' && (group === 'Eyes & brows') === (section === 'eyes')).map((group) => (
        <details key={group} open className="border-t border-white/10 pt-2 first-of-type:border-t-0">
          <summary className="cursor-pointer font-medium">{group}</summary>
          {controls.filter((key) => faceControls[key].group === group).map((key) => {
            const { label, low, high } = faceControls[key];
            const value = design?.[key] ?? 0;
            return (
              <label key={key} className="mt-2.5 block">
                <span className="flex justify-between text-[11px]">
                  {label}
                  <span className="tabular-nums text-[#A19CB5]">{Math.round(value * 100)}</span>
                </span>
                <input type="range" data-testid={'face-slider-' + key} min={-1} max={1} step={0.05} value={value}
                  aria-valuetext={value === 0 ? 'Original' : `${Math.round(Math.abs(value) * 100)}% ${value < 0 ? low : high}`}
                  onChange={(e) => edit({ [key]: e.target.valueAsNumber }, key)}
                  onDoubleClick={() => edit({ [key]: 0 }, key + ':reset')}
                  className="block w-full accent-violet-400" />
                <span aria-hidden className="flex justify-between text-[10px] text-[#8F8AA5]"><span>{low}</span><span>{high}</span></span>
              </label>
            );
          })}
          {group === 'Eyes & brows' && paints.map(({ key, label, reset, painted }) => (
            <div key={key} className="mt-2.5 flex items-end gap-2">
              <label className="flex-1 text-[11px]">
                {label}
                <input type="color" data-testid={'face-' + key} value={design?.[key] ?? painted}
                  onChange={(e) => edit({ [key]: e.target.value }, key)}
                  className="mt-1 block h-7 w-full rounded border border-[#39334b] bg-transparent cursor-pointer" />
              </label>
              {design?.[key] && (
                <button type="button" data-testid={reset} aria-label={`Original ${label.toLowerCase()}`} className={button}
                  onClick={() => edit({ [key]: null }, key + ':reset')}>
                  Original
                </button>
              )}
            </div>
          ))}
        </details>
      ))}
      {section === 'eyes' && <div className="space-y-2 border-t border-white/10 pt-2 text-[11px]">
        <label className="flex items-center justify-between">
          Closed eye
          <select data-testid="face-eyes-closed" value={design?.eyesClosed ?? 'none'} className={button}
            onChange={(e) => edit({ eyesClosed: e.target.value === 'none' ? null : e.target.value }, 'eyesClosed:' + Date.now())}>
            {['none', ...faceMarkSides].map((side) => <option key={side} value={side}>{side}</option>)}
          </select>
        </label>
      </div>}
      {section === 'details' && <>
        <div className="flex items-center gap-1.5">
          <label className="flex flex-1 items-center justify-between">
            Earrings
            <select data-testid="face-earrings" value={design?.earrings?.side ?? 'none'} className={button}
              onChange={(e) => edit({ earrings: e.target.value === 'none' ? null : { color: '#D8B04A', ...design?.earrings, side: e.target.value } }, 'earrings:' + Date.now())}>
              {['none', ...faceMarkSides].map((side) => <option key={side} value={side}>{side}</option>)}
            </select>
          </label>
          {design?.earrings && <>
            <select aria-label="Earrings per ear" value={design.earrings.count ?? 1} className={button}
              onChange={(e) => edit({ earrings: { ...design.earrings, count: Number(e.target.value) } }, 'earrings:' + Date.now())}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <select aria-label="Earring style" value={design.earrings.style ?? 'drop'} className={button}
              onChange={(e) => edit({ earrings: { ...design.earrings, style: e.target.value } }, 'earrings:' + Date.now())}>
              <option value="drop">Drops</option><option value="stud">Studs</option>
            </select>
            <input type="color" aria-label="Earring color" value={design.earrings.color}
              onChange={(e) => edit({ earrings: { ...design.earrings, color: e.target.value } }, 'earrings:color')}
              className="h-7 w-9 rounded border border-[#39334b] bg-transparent cursor-pointer" />
          </>}
        </div>
      {supportsFaceMarks(bodyId) && <details open className="border-t border-white/10 pt-2">
        <summary className="cursor-pointer font-medium">Marks</summary>
        {marks.map((mark, i) => (
          <div key={i} data-testid="face-mark" className="mt-2 flex items-center gap-1.5 text-[11px]">
            <span className="flex-1">{faceMarkKinds[mark.kind]}</span>
            <select aria-label={`${faceMarkKinds[mark.kind]} side`} value={mark.side} className={button}
              onChange={(e) => setMark(i, { side: e.target.value as FaceMark['side'] })}>
              {faceMarkSides.map((side) => <option key={side} value={side}>{side}</option>)}
            </select>
            <input type="color" aria-label={`${faceMarkKinds[mark.kind]} color`} value={mark.color}
              onChange={(e) => setMark(i, { color: e.target.value })}
              className="h-7 w-9 rounded border border-[#39334b] bg-transparent cursor-pointer" />
            <button type="button" aria-label={`Remove ${faceMarkKinds[mark.kind].toLowerCase()}`} className={button}
              onClick={() => edit({ marks: marks.filter((_, k) => k !== i) }, 'marks:remove:' + Date.now())}>
              <X className="size-3" />
            </button>
          </div>
        ))}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(Object.keys(faceMarkKinds) as FaceMarkKind[]).map((kind) => (
            <button key={kind} type="button" data-testid={'face-mark-' + kind} disabled={marks.length >= MAX_FACE_MARKS}
              onClick={() => edit({ marks: [...marks, { kind, side: kind === 'underEye' || kind === 'nostrils' ? 'both' : 'left', color: '#5A2E24' }] }, 'marks:add:' + Date.now())}
              className={button + ' flex items-center gap-1 disabled:opacity-40'}>
              <Plus className="size-3" /> {faceMarkKinds[kind]}
            </button>
          ))}
        </div>
      </details>}
      </>}
    </section>
  );
};

export function EyeStyleCards() {
  const bodyId = useCreatorStore(s => s.config.body.assetId);
  const design = useCreatorStore(s => s.config.appearance.faceDesign);
  const setDesign = useCreatorStore(s => s.setFaceDesign);
  const styles = bodyId === ashEyes.body ? maleStyles : bodyId === rubyDoll.body ? femaleStyles : null;
  if (!styles) return null;
  const edit = (patch: Record<string, unknown>, key: string) =>
    setDesign(editFaceDesign(design, patch).design, key);
  return (
    <div className="grid grid-cols-2 gap-2" aria-label="Eye styles" role="group">
      {styles.map(([profile, draw, testId]) => {
        const active = design?.eyeStyle === profile.id;
        return (
          <button type="button" key={profile.id} data-testid={testId} aria-pressed={active}
            onClick={() => edit({ eyeStyle: active ? null : profile.id }, 'eyeStyle')}
            className="relative flex min-w-0 flex-col gap-2 items-center p-2 rounded-xl border border-[#2A2638] bg-[#1A1724] text-xs text-[#F5F3FB] hover:border-[#7C5CFF] aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/20 cursor-pointer">
            <canvas aria-hidden="true" width={800} height={288} className="w-full rounded-lg"
              ref={(canvas) => {
                if (!canvas) return;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                const skin = bodyId === ashEyes.body ? '#ffcfb2' : '#ffd1b6';
                ctx.fillStyle = skin;
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.save();
                ctx.translate(-112, -212);
                draw(ctx, {}, skin);
                ctx.restore();
              }} />
            {profile.name}
            {active && <CheckCircle2 className="absolute top-1 right-1 size-4 rounded-full bg-[#302A48] text-[#C5B5FF]" />}
          </button>
        );
      })}
      {design?.eyeStyle && <button type="button" className={button + ' col-span-2'}
        onClick={() => edit({ eyeStyle: null }, 'eyeStyle')}>Restore original eyes</button>}
    </div>
  );
}

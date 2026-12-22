import React, { useState } from 'react';
import { Loader2, ScanFace, Undo2, UserRoundCheck } from 'lucide-react';
import { editHairDesign, hairFringes, hairPresets, hairStyles, restyleHair, type Gender, type HairFringeId, type HairStyleId } from '@character-studio/shared-types';
import type { PhotoAnalysis } from '../../photo/analyze';
import { hexToLab } from '../../photo/color';
import { connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from '../../photo/character';
import { analyzeViews, applyCharacter, chooseClothing, describeFit, describeScores, fitSeconds, type ClothingChoice } from '../../photo/photoCharacter';
import type { FitGoal } from '../../photo/fit';
import { useCreatorStore } from '../../store/useCreatorStore';
import { Card, DropZone } from './ui';

const BODIES: { id: Gender; label: string }[] = [
  { id: 'male', label: 'Male · Alex' },
  { id: 'female', label: 'Female · Anya' },
];
const FRINGES: Record<HairFringeId, string> = { none: 'None', spikes: 'Spikes', swept: 'Swept', curtain: 'Curtain', blunt: 'Blunt' };
const PARTS = { top: 'Top', bottom: 'Bottoms', shoes: 'Shoes' } as const;

/** Pictures besides the front of the whole figure. */
const VIEWS = [
  { id: 'face', label: 'Face close-up', hint: 'Face, eyes and hair come from it' },
  { id: 'headBack', label: 'Back of the head', hint: 'Shaved nape and where the hair ends' },
  { id: 'bodyBack', label: 'Back of the body', hint: 'Whole figure. A second check on proportions, and a hood' },
] as const;
type ExtraViews = Partial<Record<(typeof VIEWS)[number]['id'], File>>;

const trust = (confidence: number) => (confidence >= 0.7 ? 'measured' : confidence >= 0.4 ? 'estimated' : 'guess');

const Row: React.FC<{ label: string; confidence?: number; children: React.ReactNode }> = ({ label, confidence, children }) => (
  <label className="flex items-center gap-2 text-[11px] text-[#A19CB5]">
    <span className="w-16 shrink-0 text-[var(--ink)]">{label}</span>
    {children}
    {confidence !== undefined && (
      <span className={`ml-auto text-[10px] ${confidence >= 0.4 ? 'text-[#7E7994]' : 'text-amber-300/90'}`}>{trust(confidence)}</span>
    )}
  </label>
);
const picker = 'w-9 h-6 rounded border border-[#2A2638] bg-transparent cursor-pointer';
const select = 'min-w-0 flex-1 bg-[#0A0910] text-[11px] text-[#F5F3FB] border border-[#2A2638] rounded px-1.5 py-1 focus:outline-none focus:border-[#7C5CFF]';

interface Review {
  analysis: PhotoAnalysis;
  goal: FitGoal | null;
  clothing: ClothingChoice;
  style?: HairStyleId;
  fringe?: HairFringeId;
}

/** The analysis plus the user's corrections. */
function patchOf({ analysis, style, fringe }: Review, body: Gender): PhotoPatch {
  const patch = patchFrom(analysis, body);
  if (style) patch.hairDesign = restyleHair(style, patch.hairDesign);
  if (fringe) patch.hairDesign = editHairDesign(patch.hairDesign, { fringe }).design;
  return patch;
}

export const PhotoToCharacter: React.FC<{ photo: Blob | null }> = ({ photo }) => {
  const current = useCreatorStore((s) => s.config.gender);
  const appearance = useCreatorStore((s) => s.config.appearance);
  const [chosen, setChosen] = useState<Gender | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<'reading' | 'applying' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);
  const [extra, setExtra] = useState<ExtraViews>({});
  const [refine, setRefine] = useState(true);
  const [stage, setStage] = useState('');
  const body = chosen ?? current;

  const run = async (step: 'reading' | 'applying', work: () => Promise<void>) => {
    setBusy(step);
    setError(null);
    setDone(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };
  const show = async (next: Omit<Review, 'clothing'>, forBody: Gender) => {
    const clothing = await chooseClothing(next.analysis, forBody);
    // Items of another color start unticked.
    setSkip(new Set(Object.entries(clothing).filter(([, item]) => item?.color === 'different').map(([part]) => part)));
    setReview({ ...next, clothing });
  };
  const read = () => run('reading', async () => {
    await show(await analyzeViews({ body: photo!, ...extra }), body);
  });
  const pickBody = (next: Gender) => {
    setChosen(next);
    if (review) void run('reading', () => show(review, next));
  };
  const apply = () => run('applying', async () => {
    const clothing = Object.fromEntries(Object.entries(review!.clothing).filter(([part]) => !skip.has(part)));
    const goal = refine && review!.goal ? { ...review!.goal } : null;
    // Corrected colors are the new target. A chosen haircut keeps its own shape.
    if (goal) Object.assign(goal, { hair: hexToLab(review!.analysis.hair.base.value), skin: hexToLab(review!.analysis.skin.value) });
    const result = await applyCharacter({ body, patch: patchOf(review!, body), clothing }, { goal, progress: setStage });
    setDone([`Applied: ${result.applied.join('; ')}.`, ...(result.fit ? [describeFit(result.fit), ...describeScores(result.fit), ...result.fit.notes] : [])]);
  });
  const correct = (change: (analysis: PhotoAnalysis) => void) => {
    if (!review) return;
    const analysis = structuredClone(review.analysis);
    change(analysis);
    setReview({ ...review, analysis });
  };

  const patch = review && patchOf(review, body);
  const missing = patch ? connectAppearance(appearance, patch).unavailable : [];
  const a = review?.analysis;

  return (
    <Card step={2} title="Make my character from this photo">
      <div role="radiogroup" aria-label="Body" className="grid grid-cols-2 gap-1.5">
        {BODIES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={body === id}
            disabled={!!busy}
            data-testid={`photo-body-${id}`}
            onClick={() => pickBody(id)}
            className="rounded border border-[#2A2638] px-2 py-1.5 text-[11px] text-[#A19CB5] aria-checked:border-[#7C5CFF] aria-checked:bg-[#7C5CFF]/15 aria-checked:text-[var(--ink)] cursor-pointer disabled:opacity-60"
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" data-testid="photo-character-error" className="rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-200">
          {error}
        </div>
      )}

      {!review && (
        <p className="text-[10.5px] leading-relaxed text-[#A19CB5]">
          {photo
            ? 'Works best with one person facing the camera. The photo stays on this device. The first use downloads 4.8 MB of Google face models.'
            : 'Add a photo or drawing of one character above.'}
        </p>
      )}

      {photo && (
        <div className="space-y-1.5">
          <p className="text-[10.5px] text-[#7E7994]">The picture above is the front view. These are optional and must show the same character:</p>
          {VIEWS.map(({ id, label, hint }) => {
            const file = extra[id];
            const put = (next?: File) => {
              setExtra({ ...extra, [id]: next });
              setReview(null);
              setDone(null);
            };
            return file ? (
              <div key={id} className="flex items-center gap-2 text-[11px] text-[#A19CB5]">
                <span className="min-w-0 flex-1 truncate" title={file.name}>{label}: {file.name}</span>
                <button type="button" aria-label={`Remove ${label.toLowerCase()}`} disabled={!!busy} onClick={() => put()} className="text-[#B4A2FF] hover:underline cursor-pointer">Remove</button>
              </div>
            ) : (
              <DropZone key={id} compact testId={`photo-${id}-dropzone`} accept="image/png,image/jpeg,image/webp" title={label} hint={hint} onFile={put} />
            );
          })}
        </div>
      )}

      <button
        type="button"
        data-testid="photo-character-read"
        disabled={!photo || !!busy}
        onClick={() => void read()}
        className="w-full flex items-center justify-center gap-1.5 rounded-md border border-[#7C5CFF]/60 px-3 py-1.5 text-[11px] font-medium text-[var(--ink)] hover:bg-[#7C5CFF]/15 cursor-pointer disabled:opacity-50 disabled:cursor-default"
      >
        {busy === 'reading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanFace className="w-3.5 h-3.5" />}
        {busy === 'reading' ? 'Reading the photo…' : review ? 'Read again' : 'Read the photo'}
      </button>

      {review && a && patch && (
        <div data-testid="photo-character-review" className="space-y-2 rounded-md border border-[#2A2638] bg-[var(--paper)] p-2.5">
          <p className="text-[10.5px] text-[#A19CB5]">Check what was found. You can change it before applying.</p>
          <Row label="Skin" confidence={a.skin.confidence}>
            <input type="color" data-testid="photo-skin" value={a.skin.value} onChange={(e) => correct((n) => { n.skin.value = e.target.value.toUpperCase(); })} className={picker} />
          </Row>
          <Row label="Hair" confidence={a.hair.base.confidence}>
            <input type="color" data-testid="photo-hair" aria-label="Hair color" value={a.hair.base.value} onChange={(e) => correct((n) => { n.hair.base.value = e.target.value.toUpperCase(); })} className={picker} />
            <input type="color" aria-label="Hair tip color" value={a.hair.tip.value ?? a.hair.base.value} onChange={(e) => correct((n) => { n.hair.tip.value = e.target.value.toUpperCase(); })} className={picker} />
          </Row>
          <Row label="Haircut" confidence={a.hair.shape.confidence}>
            <select
              data-testid="photo-hair-style"
              value={patch.hairDesign.style}
              onChange={(e) => setReview({ ...review, style: e.target.value as HairStyleId, fringe: patch.hairDesign.fringe })}
              className={select}
            >
              {hairStyles.filter((id) => id !== 'custom').map((id) => <option key={id} value={id}>{hairPresets[id].label}</option>)}
            </select>
          </Row>
          <Row label="Fringe" confidence={a.hair.shape.confidence * 0.9}>
            <select value={patch.hairDesign.fringe} onChange={(e) => setReview({ ...review, fringe: e.target.value as HairFringeId })} className={select}>
              {hairFringes.map((id) => <option key={id} value={id}>{FRINGES[id]}</option>)}
            </select>
          </Row>
          <Row label="Eyes" confidence={a.iris.confidence}>
            <input type="color" data-testid="photo-iris" value={a.iris.value ?? '#6B4A2E'} onChange={(e) => correct((n) => { n.iris.value = e.target.value.toUpperCase(); })} className={picker} />
          </Row>
          <Row label="Look" confidence={a.look.confidence}>
            <select value={a.look.value} onChange={(e) => correct((n) => { n.look.value = e.target.value as 'anime' | 'realistic'; })} className={select}>
              <option value="anime">Anime</option>
              <option value="realistic">Realistic</option>
            </select>
          </Row>
          {!hasOutfitDesign() && (Object.keys(PARTS) as (keyof typeof PARTS)[]).map((part) => {
            const item = review.clothing[part];
            return item && (
              <label key={part} className="flex items-start gap-2 text-[11px] text-[#A19CB5]">
                <span className="w-16 shrink-0 text-[var(--ink)]">{PARTS[part]}</span>
                <input
                  type="checkbox"
                  aria-label={`Wear ${item.name}`}
                  checked={!skip.has(part)}
                  onChange={() => setSkip((s) => { const next = new Set(s); if (!next.delete(part)) next.add(part); return next; })}
                  className="mt-0.5 accent-[#7C5CFF]"
                />
                <span>
                  {item.name}
                  <span className="block text-[10px] text-[#7E7994]">
                    Closest in the wardrobe: {item.color} color{item.differs.length ? `, ${item.differs.join(', ')}` : ''}
                  </span>
                </span>
              </label>
            );
          })}
          {hasOutfitDesign() && (['top', 'bottom', 'shoes'] as const).map((part) => patch.outfitDesign[part] && (
            <Row key={part} label={PARTS[part]} confidence={a.outfit.confidence[part]}>
              <input type="color" value={patch.outfitDesign[part]!.color} onChange={(e) => correct((n) => { n.outfit.design[part]!.color = e.target.value.toUpperCase(); })} className={picker} />
              <span>{patch.outfitDesign[part]!.kind}</span>
            </Row>
          ))}
          {hasOutfitDesign() && (
            <p className="text-[10px] leading-relaxed text-[#7E7994]">
              Clothing read from the photo: {a.outfit.measured.map((name) => name.replace('.', ' ')).join(', ') || 'nothing'}. Everything else is a default.
            </p>
          )}
          {(a.notes.length > 0 || missing.length > 0) && (
            <ul data-testid="photo-character-notes" className="list-disc pl-4 space-y-0.5 text-[10px] leading-relaxed text-amber-300/90">
              {a.notes.map((note) => <li key={note}>{note}</li>)}
              {missing.length > 0 && <li>Measured, but this version cannot apply it yet: {missing.join(', ').toLowerCase()}.</li>}
            </ul>
          )}
          {review.goal && (
            <label className="flex items-start gap-2 text-[11px] text-[#A19CB5]">
              <input type="checkbox" data-testid="photo-refine" checked={refine} onChange={(e) => setRefine(e.target.checked)} className="mt-0.5 accent-[#7C5CFF]" />
              Compare with the {review.goal.back ? 'pictures' : 'picture'} and refine (about {fitSeconds(review.goal)} seconds)
            </label>
          )}
          <button
            type="button"
            data-testid="photo-character-apply"
            disabled={!!busy}
            onClick={() => void apply()}
            className="w-full flex items-center justify-center gap-1.5 rounded-md bg-[#6433b7] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#7440cc] cursor-pointer disabled:opacity-60"
          >
            {busy === 'applying' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserRoundCheck className="w-3.5 h-3.5" />}
            {busy === 'applying' ? `${stage || 'Applying'}…` : 'Apply to my character'}
          </button>
        </div>
      )}

      {done && (
        <div role="status" data-testid="photo-character-done" className="flex items-start gap-2 text-[10.5px] leading-relaxed text-[#A19CB5]">
          <div className="flex-1 space-y-1">
            {done.map((line) => <p key={line}>{line}</p>)}
          </div>
          <button type="button" onClick={() => { useCreatorStore.getState().undo(); setDone(null); }} className="flex items-center gap-1 text-[#B4A2FF] hover:underline cursor-pointer">
            <Undo2 className="w-3 h-3" /> Undo
          </button>
        </div>
      )}
    </Card>
  );
};

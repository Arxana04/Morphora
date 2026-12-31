import { DetectedOutfit } from './DetectedOutfit';
import { selectOutfit } from '../../photo/outfitSelection';
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, ScanFace, Undo2, UserRoundCheck } from 'lucide-react';
import { editHairDesign, hairFringes, hairPresets, hairStyles, restyleHair, type Gender, type HairFringeId, type HairStyleId } from '@character-studio/shared-types';
import { reconstructPhotoHair, tintPhotoHair } from '../../photo/referenceHair';
import type { PhotoAnalysis } from '../../photo/analyze';
import { hexToLab } from '../../photo/color';
import { components, type Field } from '../../photo/components';
import { connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from '../../photo/character';
import { describeRules } from '../../photo/rules';
import { analyzePictures, applyCharacter, chooseClothing, describeFit, describeScores, fitSeconds, MAX_ROUNDS, type ClothingChoice } from '../../photo/photoCharacter';
import type { FitGoal } from '../../photo/fit';
import { useCreatorStore } from '../../store/useCreatorStore';
import {ClothingAssets} from '../ClothingAssets';
import {getActiveCharacterInstance} from '../../runtime/runtimeBridge';
import { Card } from './ui';

const BODIES: { id: Gender; label: string }[] = [
  { id: 'male', label: 'Male · Alex' },
  { id: 'female', label: 'Female · Anya' },
];
const FRINGES: Record<HairFringeId, string> = { none: 'None', spikes: 'Spikes', swept: 'Swept', curtain: 'Curtain', blunt: 'Blunt', parted: 'Parted' };
const PARTS = { top: 'Top', bottom: 'Bottoms', shoes: 'Shoes' } as const;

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
  portraitBox?:import('../../photo/headSheet').HeadBox;
  gathering?:string;
  order?:number[];
  hairViews: import('../../photo/referenceHair').HairView[];
  reconstruction: ReturnType<typeof reconstructPhotoHair>;
  preset?: boolean;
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

export const PhotoToCharacter: React.FC = () => {
  const pictures = useCreatorStore((s) => s.pictures);
  const setPicturesFound = useCreatorStore((s) => s.setPicturesFound);
  const current = useCreatorStore((s) => s.config.gender);
  const appearance = useCreatorStore((s) => s.config.appearance);
  const [chosen, setChosen] = useState<Gender | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<'reading' | 'applying' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);
  const [locked, setLocked] = useState<ReadonlySet<Field>>(new Set());
  const [refine, setRefine] = useState(true);
  const [repeat, setRepeat] = useState(false);
  const [stage, setStage] = useState('');
  const body = chosen ?? current;

  // Another set of pictures needs another reading. The chosen body stays.
  const set = pictures.map((p) => `${p.id}:${p.view ?? ''}`).join();
  const [readSet, setReadSet] = useState(set);
  const latest = useRef(set);
  useEffect(() => { latest.current = set; }, [set]);
  if (readSet !== set) {
    setReadSet(set);
    setReview(null);
    setDone(null);
    setError(null);
  }

  const run = async (step: 'reading' | 'applying', work: () => Promise<void>) => {
    setBusy(step);
    setStage('');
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
    if (latest.current !== set) return;
    // Items of another color start unticked.
    setSkip(new Set(Object.entries(clothing).filter(([, item]) => next.analysis.outfit.sheet || item?.color === 'different').map(([part]) => part)));
    setRemoved(new Set());
    setReview({ ...next, clothing });
  };
  const read = (order?:number[]) => run('reading', async () => {
    const { found, ...reading } = await analyzePictures(pictures, setStage,undefined,order);
    if (latest.current !== set) return;
    setPicturesFound(Object.fromEntries(pictures.map(({ id }, i) => [id, found[i]!])));
    setStage('Fitting hair to reference views');
    await new Promise(resolve => setTimeout(resolve, 0));
    const reconstruction = reconstructPhotoHair(reading.hairViews);
    await show({...reading, reconstruction,order}, body);
  });
  const pickBody = (next: Gender) => {
    setChosen(next);
    if (review) void run('reading', () => show(review, next));
  };
  const reconstruction = review?.reconstruction ?? null;
  const clothing = React.useMemo<ClothingChoice>(() => Object.fromEntries(Object.entries(review?.clothing ?? {}).filter(([part]) =>
    !skip.has(part) && !removed.has(part) &&
    !(part === 'top' && ['inner','sash','armband'].some(id => removed.has(id))) &&
    !(part === 'bottom' && removed.has('socks')))), [review, skip, removed]);
  const referenceHair = React.useMemo(() => !review || review.preset ? undefined :
    tintPhotoHair(reconstruction, review.analysis), [review, reconstruction]);
  const apply = () => run('applying', async () => {
    const goal = !removed.size && !locked.size && refine && review!.goal ? { ...review!.goal } : null;
    // Corrected colors are the new target. A chosen haircut keeps its own shape.
    if (goal) Object.assign(goal, { hair: hexToLab(review!.analysis.hair.base.value), skin: hexToLab(review!.analysis.skin.value) });
    const result = await applyCharacter({ body, patch: selectOutfit(patchOf(review!, body), removed), clothing }, { goal, locked, removed, referenceHair, progress: setStage, analysis: review!.analysis, rounds: repeat ? MAX_ROUNDS : 1 });
    if (latest.current !== set) return;
    const fittedFace=useCreatorStore.getState().config.appearance.faceDesign;
    const jawApplied=!locked.has('faceDesign') && review!.analysis.sheetEyes?.lowerFace &&
      fittedFace?.chinFlatness!=null && fittedFace.chinFlatness===result.patch.faceDesign.chinFlatness;
    const active=getActiveCharacterInstance();
    const status:string[]=[];
    const piece=(id:string,name:string,mesh:string,detected:boolean)=>{
      const node=active?.object3D.getObjectByName(mesh);
      const state=locked.has('outfitDesign')||removed.has(id)?'Skipped by user':!detected?'Not detected · existing slot may remain':
        !active||useCreatorStore.getState().isLoadingCharacter?'Requires review · assembly pending':
        node?.visible?'Generated and equipped · fit unverified':'Requires review · visible mesh missing';
      status.push(name+' · '+state);
    };
    if(review!.portraitBox){
      const detected=review!.analysis.outfit.design;
      const layered=!!detected.top?.innerColor;
      piece(layered?'inner':'top','Top L1',layered?'DesignedTopL1':'DesignedTop',!!detected.top);
      if(layered)piece('top','Top L2','DesignedTop',true);
      piece('bottom','Bottoms','DesignedBottom',!!detected.bottom);
      piece('shoes','Footwear','DesignedShoes',!!detected.shoes);
      if(detected.top?.sashColor)piece('sash','Sash','DesignedSash',true);
      let mountedIndex=0;
      for(const [i,item] of (detected.equipment??[]).entries()){
        const key='equipment-'+i;
        piece(key,item.kind+' '+(i+1),'Equipment_'+mountedIndex+'_'+item.kind,true);
        if(!removed.has(key))mountedIndex++;
      }
      status.push(...(review!.analysis.outfit.sheet?.unresolved??['Sheet clothing unresolved · check retained garments']));
    }
    setDone([...status,...(jawApplied?['Jaw and chin applied · Edit Face & eyes → Shape']:[]),...result.unavailable.map((name) => `Unavailable · ${name}`), `Applied: ${result.applied.join('; ')}.`, ...(result.fit ? [describeFit(result.fit), ...(result.rules ? describeRules(result.rules) : []), ...describeScores(result.fit), ...result.fit.notes] : [])]);
  });
  const correct = (change: (analysis: PhotoAnalysis) => void) => {
    if (!review) return;
    const analysis = structuredClone(review.analysis);
    change(analysis);
    setReview({ ...review, analysis });
  };

  const patch = React.useMemo(() => review && patchOf(review, body), [review, body]);
  const missing = patch ? connectAppearance(appearance, patch).unavailable : [];
  const a = review?.analysis;

  return (
    <Card step={2} title="Match a Studio character">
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
          {pictures.length
            ? 'At least one picture must show the face from the front. Pictures stay on this device. The first use downloads 4.8 MB of Google face models.'
            : 'Add pictures of one character above. One is enough.'}
        </p>
      )}

      <button
        type="button"
        data-testid="photo-character-read"
        disabled={!pictures.length || !!busy}
        onClick={() => void read()}
        className="w-full flex items-center justify-center gap-1.5 rounded-md border border-[#7C5CFF]/60 px-3 py-1.5 text-[11px] font-medium text-[var(--ink)] hover:bg-[#7C5CFF]/15 cursor-pointer disabled:opacity-50 disabled:cursor-default"
      >
        {busy === 'reading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanFace className="w-3.5 h-3.5" />}
        {busy === 'reading' ? `${stage || 'Reading'}…` : review ? 'Read again' : pictures.length > 1 ? `Read ${pictures.length} pictures` : 'Read the picture'}
      </button>

      {review && a && patch && (
        <div data-testid="photo-character-review" className="space-y-2 rounded-md border border-[#2A2638] bg-[var(--paper)] p-2.5">
          <DetectedOutfit patch={patch} clothing={clothing} removed={removed} locked={locked}
            body={body} referenceHair={referenceHair} applied={!!done}
            busy={!!busy} change={next => { setRemoved(next); setDone(null); }} />
          <details className="space-y-2">
            <summary className="cursor-pointer py-1 text-[11px] text-[#bcaaff]">Adjust colors and fit</summary>
          {a.sheetEyes?.lowerFace && <p data-testid="photo-jaw-fit" className="text-[11px] text-[#BDB9CC]">
            {locked.has('faceDesign') ? 'Jaw fit paused · Enable Face & eyes below.' :
              'Jaw contour detected · '+(a.sheetEyes.lowerFace.flatness!=null?'Chin base measured':'Chin base uncertain')}
          </p>}
          <Row label="Skin" confidence={a.skin.confidence}>
            <input type="color" data-testid="photo-skin" value={a.skin.value} onChange={(e) => correct((n) => { n.skin.value = e.target.value.toUpperCase(); })} className={picker} />
          </Row>
          <Row label="Hair" confidence={a.hair.base.confidence}>
            <input type="color" data-testid="photo-hair" aria-label="Hair color" value={a.hair.base.value} onChange={(e) => correct((n) => { n.hair.base.value = e.target.value.toUpperCase(); })} className={picker} />
            <input type="color" aria-label="Hair tip color" value={a.hair.tip.value ?? a.hair.base.value} onChange={(e) => correct((n) => { n.hair.tip.value = e.target.value.toUpperCase(); })} className={picker} />
          </Row>
          <label className="block text-[11px]">Hair source
            <select data-testid="photo-hair-source" className={select} value={review.preset ? 'preset' : 'reference'}
              onChange={e => setReview({...review, preset:e.target.value === 'preset'})}>
              <option value="reference">Reconstruct from pictures</option>
              <option value="preset">Choose a preset</option>
            </select>
          </label>
          {!review.preset && <div className="space-y-1 text-[11px] text-[#BDB9CC]" data-testid="photo-hair-report">
            {reconstruction ? <>
              <p>Universal Hair draft · {new Set(review.hairViews.map(v => v.view)).size} views · {reconstruction.blueprint.locks.length} editable locks</p>
              {reconstruction.blueprint.construction && <div data-testid="photo-construction">
                <p>Family · {reconstruction.blueprint.construction.family} · {Math.round(100*reconstruction.structuralConfidence)}% structural confidence · {Math.round(100*reconstruction.extractionConfidence)}% extraction confidence</p>
                <p>Observed · {reconstruction.blueprint.construction.evidence.sourceViews.join(', ')}</p>
                {reconstruction.blueprint.comparison && <p>Selected · {reconstruction.blueprint.comparison.selected} · {reconstruction.blueprint.comparison.space}</p>}
                <p>Inferred · {reconstruction.blueprint.construction.evidence.inferredFeatures.join(', ')}</p>
                {review.hairViews.some(v=>v.goggles)&&<p>Amber goggles · separate accessory on compatible heads</p>}
                <details><summary>Regional recipes</summary>
                  {reconstruction.blueprint.construction.recipes.map(r=><p key={r.region}>{r.region} · {r.source==='structure'?'Alex V2':r.source==='artistic'?'Iris wolfcut':r.source==='layerReference'?'Eclipse V2':r.source} · {reconstruction.blueprint.locks.filter(l=>l.regionId===r.region).length} explicit locks</p>)}
                </details>
              </div>}
              {reconstruction.warnings.filter(w=>w.includes('Tie count')).map(w=><p key={w} className="text-amber-200">{w}</p>)}
              {review.portraitBox&&<details>
                <summary>Correct figure order</summary>
                <p>Swap two views and read the sheet again. This resets review edits.</p>
                {[...review.hairViews].sort((a,b)=>a.panel!.x-b.panel!.x).map((v,index)=>{
                  const from=review.hairViews.indexOf(v);
                  return <Row key={index} label={'Figure '+(index+1)}>
                    <select className={select} disabled={!!busy} value={from} onChange={e=>{
                      const to=Number(e.target.value);
                      const order=[...(review.order??[0,1,2,3,4,5])];
                      [order[from],order[to]]=[order[to]!,order[from]!];
                      void read(order);
                    }}>
                      {review.hairViews.map((o,i)=><option key={i} value={i}>{o.view}</option>)}
                    </select>
                  </Row>;
                })}
              </details>}
              <Row label="Gathering"><select className={select} value={review.gathering??'auto'} onChange={e=>{
                const gathering=e.target.value;
                void run('reading',async()=>{
                  const views=structuredClone(review.hairViews);
                  if(gathering!=='auto'){
                    for(const v of views){delete v.tieLocation;delete v.ambiguousTie;}
                    const anchor=views.find(v=>v.view==='back')??views[0]!;
                    if(gathering!=='loose'){
                      for(const v of views)v.cropped=false;
                      anchor.tieLocation={count:gathering==='twins'?2:1,azDeg:gathering==='twins'?128:180,elDeg:gathering==='low'?-18:32,compact:gathering==='half'};
                    }
                  }
                  setReview({...review,gathering,reconstruction:reconstructPhotoHair(views)});
                });
              }}>
                <option value="auto">From reference</option><option value="loose">Loose</option><option value="half">Half tied</option>
                <option value="high">High ponytail</option><option value="low">Low ponytail</option><option value="twins">Two ties</option>
              </select></Row>
              <p>Visual match unverified. Character refinement compares the assembled locks.</p>
              <details><summary>Hair measurements</summary>
                {review.portraitBox&&<p>Face · portrait at {review.portraitBox.x}, {review.portraitBox.y} · {review.portraitBox.width} × {review.portraitBox.height} px</p>}
                {review.hairViews.map((v,i) => <p key={i}>{v.panel&&<>Head at {v.panel.x}, {v.panel.y} · {v.panel.width} × {v.panel.height} px · </>}{v.source} · {v.view} · {v.unit.toFixed(1)} px per face unit · {v.silhouettePoints?.length} outline samples</p>)}
                {reconstruction.proxyFit && <p>Approximate head · {reconstruction.proxyFit.iterations} fitting trials. Silhouette overlap by view</p>}
                {reconstruction.proxyFit?.views.map(v=><p key={v.view}>{v.view} · {Math.round(v.before*100)}% → {Math.round(v.after*100)}%</p>)}
                <p>{reconstruction.blueprint.bundles.length ? 'Tie inferred from the silhouette' : 'No tie detected'}</p>
              </details>
            </> : <p>Insufficient front hair detail. Hair will stay unchanged. Add a clearer front picture or choose a preset.</p>}
          </div>}
          {review.preset && <><Row label="Haircut" confidence={a.hair.shape.confidence}>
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
          </>}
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
          {a.outfit.sheet && <div data-testid="sheet-clothing" className="space-y-1 text-[11px] text-[#cdc8df]">
            <p>{a.outfit.sheet.views.length} body panels · {Math.round(a.outfit.sheet.elapsed)} ms · color agreement by view</p>
            {patch.outfitDesign.top?.sashColor&&<Row label="Sash"><input type="color" value={patch.outfitDesign.top.sashColor} onChange={e=>correct(n=>{n.outfit.design.top!.sashColor=e.target.value;})}/></Row>}
            {patch.outfitDesign.top?.innerColor&&<p>Inner shirt · separate layer</p>}
            {a.outfit.sheet.earrings&&<p>{a.outfit.sheet.earrings.count} drop earrings · {a.outfit.sheet.earrings.side}</p>}
            {patch.outfitDesign.equipment?.map((v,i)=><Row key={i} label={v.kind}><input type="color" value={v.color} onChange={e=>correct(n=>{n.outfit.design.equipment![i]!.color=e.target.value;})}/> {v.side} · {i+1}</Row>)}
            {a.outfit.sheet.unresolved.map(s=><p key={s} className="text-amber-200">{s}</p>)}
          </div>}
          {hasOutfitDesign() && (['top', 'bottom', 'shoes'] as const).map((part) => patch.outfitDesign[part] && (
            <Row key={part} label={PARTS[part]} confidence={a.outfit.confidence[part]}>
              <input type="color" value={patch.outfitDesign[part]!.color} onChange={(e) => correct((n) => { n.outfit.design[part]!.color = e.target.value.toUpperCase(); })} className={picker} />
              <span>{patch.outfitDesign[part]!.kind}</span>
            </Row>
          ))}
          {hasOutfitDesign() && (
            <p className="text-[10px] leading-relaxed text-[#7E7994]">
              Clothing read from the pictures: {a.outfit.measured.map((name) => name.replace('.', ' ')).join(', ') || 'nothing'}. Everything else is a default.
            </p>
          )}
          {(a.notes.length > 0 || missing.length > 0) && (
            <ul data-testid="photo-character-notes" className="list-disc pl-4 space-y-0.5 text-[10px] leading-relaxed text-amber-300/90">
              {a.notes.map((note) => <li key={note}>{note}</li>)}
              {missing.length > 0 && <li>Measured, but this version cannot apply it yet: {missing.join(', ').toLowerCase()}.</li>}
            </ul>
          )}
          <fieldset disabled={!!busy} className="space-y-2 rounded-lg border border-[var(--line)] p-2 text-[11px]">
            <legend className="px-1">Parts to update</legend>
            <div className="grid grid-cols-2 gap-2">
              {components.map(({ field, label }) => (
                <label key={field} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={!locked.has(field)} onChange={() => {
                    const next = new Set(locked);
                    if (next.has(field)) next.delete(field);
                    else next.add(field);
                    setLocked(next);
                  }} /> {label}
                </label>
              ))}
            </div>
            {!!locked.size && <p className="text-[var(--muted)]">
              {body !== current ? 'Choose the current body type to keep parts unchanged.' : 'Unchecked parts stay unchanged. Full-character refinement is off.'}
              <button type="button" className="ml-1 underline" onClick={() => setLocked(new Set())}>Select all</button>
            </p>}
          </fieldset>
          {!removed.size && !locked.size && review.goal && (
            <label className="flex items-start gap-2 text-[11px] text-[#A19CB5]">
              <input type="checkbox" data-testid="photo-refine" checked={refine} onChange={(e) => setRefine(e.target.checked)} className="mt-0.5 accent-[#7C5CFF]" />
              Compare with the {pictures.length > 1 ? 'pictures' : 'picture'} and refine (about {fitSeconds(review.goal)} seconds)
            </label>
          )}
          {!removed.size && !locked.size && review.goal && refine && (
            <label className="flex items-start gap-2 text-[11px] text-[#A19CB5]">
              <input type="checkbox" data-testid="photo-repeat" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="mt-0.5 accent-[#7C5CFF]" />
              Repeat until every rule passes or it stops getting closer (up to {MAX_ROUNDS} rounds)
            </label>
          )}
          </details>
          <button
            type="button"
            data-testid="photo-character-apply"
            disabled={!!busy || locked.size === components.length || (!!locked.size && body !== current)}
            onClick={() => void apply()}
            className="w-full flex items-center justify-center gap-1.5 rounded-md bg-[#6433b7] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#7440cc] cursor-pointer disabled:opacity-60"
          >
            {busy === 'applying' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserRoundCheck className="w-3.5 h-3.5" />}
            {busy === 'applying' ? `${stage || 'Applying'}…` : 'Apply to my character'}
          </button>
        </div>
      )}

      <ClothingAssets/>
      {done && (
        <div role="status" data-testid="photo-character-done" className="flex items-start gap-2 text-[10.5px] leading-relaxed text-[#A19CB5]">
          <div className="flex-1 space-y-1">
            <div className="flex flex-wrap gap-2">
              {components.map(({ editor, label, field }) => <button key={field} type="button" className="text-[#B4A2FF] underline"
                onClick={() => useCreatorStore.getState().setSelectedCategory(editor)}>Edit {label}</button>)}
            </div>
            <details><summary className="cursor-pointer">Application details</summary>
            {done.map((line) => <p key={line}>{line}</p>)}
            </details>
          </div>
          <button type="button" onClick={() => { useCreatorStore.getState().undo(); setDone(null); }} className="flex items-center gap-1 text-[#B4A2FF] hover:underline cursor-pointer">
            <Undo2 className="w-3 h-3" /> Undo
          </button>
        </div>
      )}
    </Card>
  );
};

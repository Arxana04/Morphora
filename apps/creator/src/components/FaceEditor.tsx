import { EyeStyleCards } from './FaceDesigner';
import React from 'react';
import { Check, ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { editFaceDesign, faceControls, faceControlsOf, type FaceControl, type HeadSelection } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import './face-editor.css';

const tabs = {
  Shape: ['jawWidth', 'chinLength', 'chinWidth', 'chinFlatness', 'chinTaper', 'cheekWidth'],
  Eyes: ['eyeSize', 'eyeOpen', 'eyeSpacing', 'eyeTilt', 'eyeHeight', 'irisSize', 'lashWeight'],
  Eyebrows: ['browHeight', 'browAngle', 'browThickness'],
  Nose: ['noseLength', 'noseWidth'],
  Mouth: ['mouthWidth', 'mouthCurve', 'lipFullness'],
} satisfies Record<string, FaceControl[]>;
type Tab = keyof typeof tabs;
const shapes = [
  ['oval','Oval','M20 2C-8 2 2 45 20 48C38 45 48 2 20 2Z'],
  ['sharpAngular','Angular','M20 2Q0 3 3 23L7 36 18 47Q20 49 22 47L33 36 37 23Q40 3 20 2Z'],
  ['round','Round','M20 4C-6 4 -4 46 20 46C44 46 46 4 20 4Z'],
  ['heart','Heart','M20 5C3-1 -8 19 17 46Q20 49 23 46C48 19 37-1 20 5Z'],
  ['square','Square','M20 3Q1 3 4 25L6 37Q9 47 20 47Q31 47 34 37L36 25Q39 3 20 3Z'],
  ['oblong','Long','M20 1C-2 1 3 41 20 49C37 41 42 1 20 1Z'],
] as const;
export const mainCuts = new Set<string>(['original', ...shapes.map(([id]) => id)]);

export function FaceEditor({head, children}: {head: HeadSelection; children: React.ReactNode}) {
  const [tab, select] = React.useState<Tab>('Shape');
  const { config, setFaceDesign, setHead, patchCharacter } = useCreatorStore();
  const design = config.appearance.faceDesign;
  const changed = !!design || head.assetId !== 'original' || Object.keys(head.sculpt).length > 0;
  function reset() {
    const {faceDesign: _old, ...appearance} = config.appearance;
    patchCharacter('reset-face', { appearance, slots: { head: undefined } });
  }
  function slider(key: FaceControl) {
        const value = design?.[key] ?? 0;
        const {label, low, high} = faceControls[key];
        const update = (n: number) => setFaceDesign(editFaceDesign(design,{[key]:n}).design,key);
        return <label className="fe-slider" key={key}>
          <span>{label}</span>
          <input type="range" data-testid={'face-slider-'+key} min="-1" max="1" step=".05" value={value}
            title={low+' → '+high} style={{'--amount': (value+1)*50+'%'} as React.CSSProperties}
            onChange={e => update(e.target.valueAsNumber)} onDoubleClick={() => update(0)}/>
          <output>{Math.round(value*100)}</output>
        </label>;
  }
  return <div className="face-editor">
    <header><h2>Face</h2>
      <button title="Reset head, eyes and facial details" aria-label="Reset face" disabled={!changed}
        data-testid={changed ? 'face-reset' : undefined} onClick={reset}><RotateCcw size={13}/>Reset</button>
    </header>
    {design?.earrings && <section><h3>Earrings</h3>
      {Array.from({length:design.earrings.count ?? 1}, (_,i) => {
        const earrings = design.earrings!;
        const hidden = earrings.hidden ?? [];
        return <label key={i}><input type="checkbox" checked={!hidden.includes(i)}
          onChange={()=>setFaceDesign({...design,earrings:{...earrings,hidden:hidden.includes(i)
            ? hidden.filter(k=>k!==i) : [...hidden,i]}},'earring-'+i)}/> Drop {i+1} </label>;
      })}
    </section>}
    <div className="fe-tabs" role="group" aria-label="Face features">
      {(Object.keys(tabs) as Tab[]).map(t => <button key={t} aria-pressed={t===tab} onClick={() => select(t)}>
        {t}
      </button>)}
    </div>
    {tab==='Shape' && <section>
      <h3>Face Shape</h3>
      <p>Choose a base face shape or customize manually.</p>
      <div className="fe-shapes">
        {shapes.map(([assetId, title, path]) => <button key={assetId} data-testid={'head-'+assetId}
          aria-pressed={head.assetId===assetId} onClick={() => setHead({...head, assetId}, assetId)}>
          {head.assetId===assetId && <span className="fe-check"><Check size={12}/></span>}
          <svg viewBox="-2 0 44 50" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d={path}/>
          </svg>{title}
        </button>)}
      </div>
      {head.assetId !== 'original' && <button className="fe-original" data-testid="head-original"
        onClick={() => setHead({...head, assetId:'original'}, 'original')}>Restore original shape</button>}
    </section>}
    <section>
      <h3><SlidersHorizontal size={15}/>{tab==='Shape' ? 'Adjustments' : tab}</h3>
      {tab === 'Eyes' && <EyeStyleCards />}
      {tabs[tab].filter(key=>faceControlsOf(config.body.assetId).includes(key)).map(slider)}
      <details className="fe-more">
        <summary><SlidersHorizontal size={15}/>Advanced<ChevronDown size={16}/></summary>
        {slider('earSize')}
        {slider('neckWidth')}
        {children}
      </details>
    </section>
  </div>;
}

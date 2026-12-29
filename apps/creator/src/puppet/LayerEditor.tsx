import { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Redo2, Undo2 } from 'lucide-react';
import { adjustLayer, stepPuppet, usePuppet } from './session';

const button = 'cursor-pointer rounded bg-white/5 px-2 py-1.5 disabled:opacity-30 hover:bg-white/10';
export function LayerEditor() {
  const { puppet, past, future } = usePuppet();
  const [selection, select] = useState(''), [step, setStep] = useState(1);
  if (!puppet) return null;
  const index = Math.max(0, puppet.layers.findIndex((l) => l.part.id === selection)), l = puppet.layers[index]!;
  const nudge = (x: number, y: number) => adjustLayer(index, x * step / 1000, y * step / 1000, 1, 0);
  const reorder = (by: number) => { select(l.part.id); adjustLayer(index, 0, 0, 1, by); };
  return <div className="mb-2 space-y-2 border-b border-white/10 pb-2 text-[11px] text-[#dcd7ea]">
    <div className="flex justify-between gap-1">
      <button className={button} disabled={!past.length} onClick={() => stepPuppet(true)}><Undo2 size={13} className="inline"/> Undo edit</button>
      <button className={button} disabled={!future.length} onClick={() => stepPuppet(false)}><Redo2 size={13} className="inline"/> Redo edit</button>
    </div>
    {puppet.header.drawing === 'painted' && <>
      <select aria-label="Adjust layer" className="w-full rounded border border-white/10 bg-[#181521] p-2" value={l.part.id} onChange={(e) => select(e.target.value)}>
        {puppet.layers.map(({part}) => <option key={part.id} value={part.id}>{part.id}</option>)}
      </select>
      <div className="flex justify-between gap-1">
        <select aria-label="Nudge distance in rig millimetres" className="bg-[#181521]" value={step} onChange={(e) => setStep(+e.target.value)}>
          {[0.1, 0.5, 1, 5].map((mm) => <option key={mm} value={mm}>{mm} mm</option>)}
        </select>
        {([['left', -1, 0, ArrowLeft], ['right', 1, 0, ArrowRight], ['up', 0, 1, ArrowUp], ['down', 0, -1, ArrowDown]] as const).map(([label, x, y, Icon]) =>
          <button key={label} aria-label={'Move layer ' + label} onClick={() => nudge(x, y)} className={button}><Icon size={13}/></button>)}
      </div>
      <div className="grid grid-cols-4 gap-1">
        <button className={button} onClick={() => adjustLayer(index, 0, 0, 1 / 1.01, 0)}>÷1.01</button>
        <button className={button} onClick={() => adjustLayer(index, 0, 0, 1.01, 0)}>×1.01</button>
        <button className={button} disabled={!index} onClick={() => reorder(-1)}>Lower</button>
        <button className={button} disabled={index === puppet.layers.length - 1} onClick={() => reorder(1)}>Raise</button>
      </div>
      <p className="text-[#aea6c3]">Offsets use the puppet’s estimated scale. Each adjustment reruns the pose checks.</p>
    </>}
  </div>;
}

import { FolderOpen, Layers2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { cancelLayerImport, openLayers, usePuppet } from './session';

export function LayerImport({ guard }: { guard: (action: () => void) => void }) {
  const folder = useRef<HTMLInputElement>(null), psd = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState(true);
  const { busy, importing } = usePuppet();
  const read = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) guard(() => openLayers(files, cover));
  };
  const style = 'flex items-center justify-center gap-1 cursor-pointer rounded-md border border-[#52446e] py-2 text-xs text-[#e7dbff] bg-[#241c35] hover:border-[#af92ff] disabled:opacity-50';
  return <>
    <input ref={folder} type="file" data-testid="loom-folder" className="hidden" multiple {...{ webkitdirectory: '' }} onChange={read} />
    <input ref={psd} type="file" data-testid="layer-psd" className="hidden" accept=".psd" onChange={read} />
    <div className="grid grid-cols-2 gap-1.5">
      <button type="button" disabled={!!busy} className={style} onClick={() => folder.current?.click()}><FolderOpen size={14} /> PuppetLoom</button>
      <button type="button" disabled={!!busy} className={style} onClick={() => psd.current?.click()}><Layers2 size={14} /> Layered PSD</button>
    </div>
    <label className="flex items-center gap-2 text-[11px] text-[#bdb9cc]">
      <input type="checkbox" checked={cover} disabled={!!busy} onChange={(e) => setCover(e.target.checked)} className="accent-[#9475ff]" />
      {cover ? 'Fit grids to full PuppetLoom artwork' : 'Keep original PuppetLoom meshes'}
    </label>
    {importing ? <div role="status" className="flex items-center justify-between text-xs text-white">{busy}
      <button type="button" onClick={cancelLayerImport} className={style}><X size={12}/> Cancel</button></div>
      : <p className="text-[11px] leading-relaxed text-[#bdb9cc]">Choose a PuppetLoom portable export folder with puppetloom.json and textures, or an 8-bit RGB PSD. Files stay on this device.</p>}
  </>;
}

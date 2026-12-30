import { useState } from 'react';
import { download } from '../runtime/capture';

export function VrmExport({ ready }: { ready: boolean }) {
  const [credit, setCredit] = useState(''), [toon, setToon] = useState(true);
  const [busy, setBusy] = useState(false), [status, setStatus] = useState(''), [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setStatus(''); setError('');
    try {
      const { studioAvatar } = await import('./vrm');
      const { avatar, output } = await studioAvatar(credit, toon);
      avatar.dispose();
      download(new Blob([output.buffer], { type: 'model/gltf-binary' }), output.filename);
      setStatus(output.filename + ' · Reopened with three-vrm · ' + output.bones + ' bones · ' + (output.expressions.join(', ') || 'No expression shapes'));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return <details className="rounded border border-[#2A2638] bg-[#1A1724] p-3 text-[11px] text-[#BDB9CC]">
    <summary className="cursor-pointer font-semibold text-xs text-[#F5F3FB]">VRM 1.0 avatar</summary>
    <div className="mt-2 space-y-2">
      <p>Export a humanoid in its T-pose with available facial shapes. Alex and Anya V2 include eyelids, gaze and speech shapes. Motion clips and live hair physics stay in Morphora.</p>
      <p>For personal, noncommercial review by the author. Credit required, no redistribution. Original asset rights still apply.</p>
      <input aria-label="Creator credit" placeholder="Creator credit" className="w-full rounded border border-white/10 bg-black/20 p-2" maxLength={120} value={credit} onChange={(e) => setCredit(e.target.value)} />
      <label className="flex gap-2"><input type="checkbox" checked={toon} onChange={(e) => setToon(e.target.checked)} /> MToon shading on compatible materials</label>
      <button data-testid="download-vrm" disabled={!ready || !credit.trim() || busy} className="cursor-pointer rounded bg-[#7651e9] px-3 py-2 font-semibold text-white disabled:opacity-50" onClick={() => void save()}>{busy ? 'Checking avatar…' : 'Validate & download VRM'}</button>
      {status && <p role="status" data-testid="vrm-export-status">{status}</p>}
      {error && <p role="alert" className="text-orange-300">{error}</p>}
    </div>
  </details>;
}

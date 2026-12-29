import { useEffect, useState } from 'react';
import { Box, Layers2, Trash2, X } from 'lucide-react';
import { deleteProject, listProjects, type Entry } from './projectStore';

interface Props { open: (e: Entry) => void; close: () => void }
export function Library({ open, close }: Props) {
  const [items, set] = useState<Entry[]>(), [remove, select] = useState(''), [error, fail] = useState('');
  useEffect(() => { void listProjects().then(set, (e) => fail(String(e))); }, []);
  const discard = async (id: string) => {
    try { await deleteProject(id); select(''); set(await listProjects()); }
    catch (e) { fail(String(e)); }
  };
  return <div className="av-scrim">
    <section role="dialog" aria-label="Local avatar library" className="av-confirm av-library">
      <div className="av-line"><h2>Saved avatars</h2><button autoFocus onClick={close} aria-label="Close library"><X size={16}/></button></div>
      {error && <p role="alert">{error}</p>}
      {!items?.length && !error && <p>{items ? 'Use Save locally to keep a copy of an avatar or puppet on this device.' : 'Opening library…'}</p>}
      {items?.map((entry) => <div className="av-line" key={entry.id}>
        {remove === entry.id ? <>
          <span>Delete “{entry.name}”?</span>
          <button onClick={() => select('')}>Cancel</button><button onClick={() => void discard(entry.id)}>Delete</button>
        </> : <>
          <button className="av-row" onClick={() => open(entry)}>
            {entry.kind === 'vrm' ? <Box size={18}/> : <Layers2 size={18}/>}
            <span>{entry.name}<small>{new Date(entry.date).toLocaleString()} · {(entry.size / 1048576).toFixed(1)} MB</small></span>
          </button>
          <button aria-label={'Delete ' + entry.name} onClick={() => select(entry.id)}><Trash2 size={15}/></button>
        </>}
      </div>)}
      <p>These copies use local browser storage. Export files before clearing application data.</p>
    </section>
  </div>;
}

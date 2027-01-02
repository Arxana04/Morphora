import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Box, ScanFace, FileUp, Layers2, LockKeyhole, X, FolderOpen, Save } from 'lucide-react';
import { PuppetPanel } from '../components/PuppetPanel';
import { PuppetStage } from '../puppet/PuppetStage';
import { puppetPerformance } from './retarget';
import { savePuppet, readPuppet } from '@character-studio/puppet';
import { Library } from './Library';
import { openProject, saveProject, type Session3D, type Entry } from './projectStore';
import { restorePuppet, usePuppet, isPuppetModified, poseValues } from '../puppet/session';
import { useCreatorStore } from '../store/useCreatorStore';
import type { Avatar } from './vrm';
import './workshop.css';
import { Transport } from '../puppet/live/Transport';
import { helloTake, type RigResult } from '../puppet/live/client';

const LiveStudio = lazy(() => import('../puppet/live/LiveStudio').then(m=>({default:m.LiveStudio})));

const loadEditor = () => import('./Editor').then((m) => ({ default: m.Editor }));
const Editor = lazy(loadEditor);

export default function Workshop({ close,startLive }: { close: () => void; startLive?:boolean }) {
  const dialog = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'vrm' | 'puppet' | 'live'>(startLive?'live':'vrm'), [avatar, setAvatar] = useState<Avatar>();
  useEffect(() => {
    if (tab === 'vrm') void loadEditor().catch(() => {});
  }, [tab]);
  const [creating,setCreating]=useState(false);
  const [progress, report] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [credit, setCredit] = useState('');
  const [library, showLibrary] = useState(false), [saved, setSaved] = useState('');
  const [draft, setDraft] = useState<Session3D>(), [initial, setInitial] = useState<Session3D>();
  const [pending, confirm] = useState<(() => void) | null>(null);
  const session = useRef(0);
  const puppet = usePuppet((s) => s.puppet), puppetDirty = usePuppet(isPuppetModified);
  const active = useCreatorStore((s) => s.hasEnteredStudio && !!s.capabilities && !s.isLoadingCharacter);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => { session.current++; d.close(); };
  }, []);
  useEffect(() => () => avatar?.dispose(), [avatar]);
  const dirty = !!draft && (initial ? initial.edits !== draft.edits || initial.keys !== draft.keys :
    !!(draft.edits.gaze || Object.keys(draft.edits.expression).length || Object.keys(draft.edits.palette).length || Object.keys(draft.edits.rotation).length || draft.keys.length));
  useEffect(() => {
    if (!dirty && !puppetDirty) return;
    const block = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', block);
    return () => window.removeEventListener('beforeunload', block);
  }, [dirty, puppetDirty]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(''), 3500);
    return () => clearTimeout(timer);
  }, [saved]);
  const guard = (action: () => void) => { if (dirty) confirm(() => action); else action(); };
  const open = async (input?: File | Entry, base?: 'male' | 'female') => {
    setError(''); setBusy(true);
    const token = ++session.current;
    try {
      const project = input && !(input instanceof File) ? await openProject(input) : undefined;
      if (token !== session.current) return;
      if (project?.kind === 'puppet') {
        restorePuppet(project.buffer, project.values, project.notes, project.take, project.takeNotes, project.sourceArt);
        setTab('puppet'); return;
      }
      const vrm = await import('./vrm');
      const model = project ? await vrm.loadAvatar(project.buffer)
        : input instanceof File ? await vrm.loadAvatar(await vrm.readModel(input))
        : base ? await vrm.baseAvatar(base, credit)
        : (await vrm.studioAvatar(credit, true)).avatar;
      if (token !== session.current) { model.dispose(); return; }
      const state = project ? { edits: project.edits, keys: project.keys } : undefined;
      setInitial(state); setDraft(state); setAvatar(model); setTab('vrm');
    } catch (e) {
      if (token === session.current) setError(e instanceof Error ? e.message : String(e));
    } finally { if (token === session.current) setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setError(''); setSaved('');
    try {
      if (tab === 'vrm' && draft && avatar) {
        await saveProject(avatar.meta.name, { kind: 'vrm', buffer: avatar.buffer, ...draft });
        setInitial(draft);
      } else if (tab === 'puppet' && puppet) {
        const s = usePuppet.getState();
        const savedValues = poseValues(s);
        await saveProject(puppet.header.name, { kind: 'puppet', buffer: savePuppet(puppet).buffer, values: savedValues, notes: s.notes, take: s.take, takeNotes: s.takeNotes, sourceArt:s.sourceArt });
        if (usePuppet.getState().puppet === puppet) usePuppet.setState({ saved: puppet, savedTake: s.take, savedValues });
      } else return;
      setSaved('Copy saved in the local avatar library.');
    } catch (e) { setError('Local save failed. ' + String(e)); }
    finally { setBusy(false); }
  };
  const convert = async () => {
    if (!avatar || !draft || busy) return;
    setBusy(true); setError('');
    const token = ++session.current;
    try {
      const { avatarCutout } = await import('./cutout');
      const timed = draft.keys.length >= 2;
      const edits = timed ? { ...draft.edits, gaze: undefined, rotation: { ...draft.edits.rotation,
        head: undefined, neck: undefined, spine: undefined, chest: undefined, upperChest: undefined } } : draft.edits;
      const result = await avatarCutout(avatar, edits, report);
      if (token !== session.current) return;
      if (timed) result.notes.push('Copied the timeline using shared channels. Head and torso start neutral. Arm positions stay baked into the cutout.');
      restorePuppet(result.file.buffer, {}, result.notes, timed ? puppetPerformance(draft.keys) : undefined);
      usePuppet.setState({ saved: null });
      setTab('puppet');
    } catch (e) { if (token === session.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (token === session.current) { setBusy(false); report(''); } }
  };
  const liveGuard=(action:()=>void)=>{ if (puppetDirty) confirm(()=>action); else action(); };
  const fromLive=(result:RigResult,autoSave:boolean)=>{
    const {file,notes,source}=result, take=helloTake();
    const name=readPuppet(file).header.name;
    restorePuppet(file.buffer,{},notes,take,[],source);
    const generation=usePuppet.getState().generation;
    usePuppet.setState({playhead:{started:performance.now(),offset:0},frame:'hands',drive:'sliders',sourceArt:source,
      saved:autoSave?null:usePuppet.getState().puppet});
    setCreating(false);setTab('puppet');
    if (autoSave) {
      const record = {kind:'puppet' as const,buffer:file.buffer,values:{},notes,take,sourceArt:source};
      const original=usePuppet.getState().puppet;
      void saveProject(name,record).then(()=>{
        if(usePuppet.getState().generation!==generation)return;
        usePuppet.setState({saved:original,savedTake:take,savedValues:{}});
        setSaved(name+' saved in your local avatar library.');
      }).catch(()=>setError('Could not save locally. Download the puppet file to keep this model.'));
    }
  };
  const choose = () => file.current?.click();
  const chooseTab = (next: typeof tab) => { setTab(next); setError(''); };
  return <dialog ref={dialog} data-testid="avatar-workshop" aria-label="Avatar workshop" className="av-dialog"
    onCancel={(e) => { e.preventDefault(); if (pending) confirm(null); else if (library) showLibrary(false); else if(!creating) guard(close); }}>
    <div style={{ display: 'contents' }} inert={library || !!pending}>
    <header className="av-header">
      <h1>Avatar workshop</h1>
      <div className="av-switch">
        <button disabled={creating || busy} aria-pressed={tab === 'live'} onClick={() => chooseTab('live')}><ScanFace size={15}/>2D Live</button>
        <button disabled={creating || busy} aria-pressed={tab === 'vrm'} onClick={() => chooseTab('vrm')}><Box size={15}/>3D avatar</button>
        <button disabled={creating || busy} aria-pressed={tab === 'puppet'} onClick={() => chooseTab('puppet')}><Layers2 size={15}/>2D puppet</button>
      </div>
      <input ref={file} hidden type="file" data-testid="avatar-vrm" accept=".vrm" onChange={(e) => {
        const input = e.target.files?.[0]; e.target.value = '';
        if (input) guard(() => void open(input));
      }}/>
      <div className="av-end">
        {tab === 'vrm' && avatar && <button disabled={busy} aria-label="Open VRM" title="Open VRM" onClick={choose}><FileUp size={14}/><span>Open VRM</span></button>}
        {(tab === 'vrm' ? !!avatar && !!draft : tab==='puppet' && !!puppet) && <button disabled={busy} aria-label="Save locally" title="Save locally" onClick={() => void save()}><Save size={14}/><span>Save locally</span></button>}
        <button disabled={busy||creating} aria-label="Saved avatars" title="Saved avatars" onClick={() => showLibrary(true)}><FolderOpen size={14}/><span>Saved</span></button>
        <button disabled={creating} aria-label="Close workshop" onClick={() => guard(close)}><X size={18}/></button>
      </div>
    </header>
    {error && <div role="alert" className="av-error">{error}<button aria-label="Clear error" onClick={() => setError('')}><X size={14}/></button></div>}
    {busy && <div role="status" className="av-progress">{progress || 'Working on the model'}…</div>}
    {saved && <div role="status" className="av-progress">{saved}</div>}
    <div className="av-work" hidden={tab !== 'vrm'}>
      {avatar ? <Suspense fallback={<p>Preparing the controls…</p>}>
        <Editor key={avatar.scene.uuid} active={tab === 'vrm' && !pending && !library} avatar={avatar} initial={initial} onChange={setDraft} onError={setError}
          converting={busy} convert={() => puppetDirty ? confirm(() => () => void convert()) : void convert()}/>
      </Suspense> :
      <section className="av-start">
        <div className="av-art"><img src={import.meta.env.BASE_URL + 'site/studio/layered.webp'} alt="" /></div>
        <div className="av-copy">
          <span>VRM 1.0 · VRMA</span>
          <h2>Bring in an avatar</h2>
          <p>Open a finished Charakuru export or another VRM 1.0 model. Pose individual joints, mix expressions and time a performance.</p>
          <div className="av-line">
            <button className="av-action" disabled={busy} onClick={choose}><FileUp size={16}/>Open VRM</button>

          </div>
          <p className="av-small">Self-contained .vrm · Up to 50 MB</p>
          <details className="av-starters" open={active}>
            <summary>{active ? 'Use the current character' : 'Start with a Morphora model'}</summary>
            <div className="av-source">
            <label>Creator credit<input placeholder="Your name" value={credit} maxLength={120} onChange={(e) => setCredit(e.target.value)} /></label>
            {active ? <button disabled={busy || !credit.trim()} onClick={() => guard(() => void open())}>Use studio character</button> : <>
              <button disabled={busy || !credit.trim()} onClick={() => void open(undefined,'male')}>Alex V2</button>
              <button disabled={busy || !credit.trim()} onClick={() => void open(undefined,'female')}>Anya V2</button>
            </>}
            <p className="av-small">For personal, noncommercial review by the author.</p>
            </div>
          </details>
          <hr/>
          <button className="av-alt" onClick={() => chooseTab('puppet')}><Layers2 size={18}/>Open PuppetLoom or PSD artwork</button>
          <p className="av-small"><LockKeyhole size={13}/> Your files stay on this device.</p>
        </div>
      </section>}
    </div>
    {tab === 'live' && <Suspense fallback={<p role="status">Opening 2D Live…</p>}>
      <LiveStudio open={fromLive} guard={liveGuard} onBusy={setCreating}/>
    </Suspense>}
    {tab === 'puppet' && <div className="av-work">
      <section className="av-stage">
        {puppet ? <><PuppetStage /><Transport/></> :
          <div className="av-empty"><Layers2 size={40} strokeWidth={1.2}/><h2>Layered artwork</h2>
            <p>Start with an exported PuppetLoom folder, a layered PSD or a Morphora puppet file.</p></div>}
      </section>
      <aside className="av-puppet"><PuppetPanel standalone active={!pending && !library} /></aside>
    </div>}
    </div>
    {library && <Library close={() => showLibrary(false)} open={(entry) => {
      showLibrary(false);
      if (entry.kind === 'vrm') guard(() => void open(entry));
      else if (puppetDirty) confirm(() => () => void open(entry));
      else void open(entry);
    }} />}
    {pending && <div className="av-scrim"><div role="alertdialog" aria-label="Discard avatar session" className="av-confirm">
      <h2>Leave these edits?</h2><p>Continuing will discard the current unsaved edits. Use Save locally to keep the model and its timeline.</p>
      <div className="av-line"><button autoFocus onClick={() => confirm(null)}>Keep editing</button>
        <button onClick={() => { confirm(null); pending(); }}>Discard and continue</button></div>
    </div></div>}
  </dialog>;
}

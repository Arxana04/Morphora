import { enterBeastStudio } from './beast';
import { StudioLights } from '../components/StudioLights'
import { StudioEffects } from '../components/StudioEffects'
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as T from 'three';
import { ArrowLeft, Box, Download, Grid3X3, Palette, RotateCcw, Scan, SlidersHorizontal, SwatchBook } from 'lucide-react';
import { MorphoraWordmark } from '../brand/MorphoraLogo';
import { ThemeToggle } from '../components/StudioTheme';
import { StudioGround } from '../components/StudioGround';
import type { NonHumanModel } from './library';
import '../animeModels/editor.css';
import './orbit.css';

const colors = {Shell:'#f2f1ff', Trim:'#8462d5', Frame:'#18162f', Accents:'#ff982e', Lights:'#3afbff'};
const defaults = {...colors, head:100, ears:100, tilt:-7, turn:0, paw:136, roughness:36, metalness:15, glow:100};
type Look = typeof defaults;
const key = 'morphora:orbit:v1';
const groups = [
  ['Proportions', SlidersHorizontal], ['Colors', Palette], ['Finish', SwatchBook],
] as const;

function loadLook(): Look {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}');
    if (Object.entries(defaults).every(([k,v]) => typeof v === 'string'
      ? /^#[a-f0-9]{6}$/i.test(data[k]) : Number.isFinite(data[k]))) return data;
  } catch { /* Storage may be disabled. */ }
  return defaults;
}

function Robot({model, look, motion, wire, root, setReady}: {
  setReady: (ready:boolean)=>void; model: NonHumanModel; look: Look; motion: string; wire: boolean; root: React.MutableRefObject<T.Group|null>;
}) {
  const {scene} = useGLTF(import.meta.env.BASE_URL + model.model);
  const robot = useMemo(()=>{
    const copy = scene.clone();
    const materials = new Map<string,T.MeshStandardMaterial>();
    copy.traverse(node=>{
      if (!(node instanceof T.Mesh)) return;
      const original = node.material as T.MeshStandardMaterial;
      if (!materials.has(original.name)) materials.set(original.name,original.clone());
      node.material = materials.get(original.name)!;
      node.castShadow = true;
    });
    return {copy,materials,head:copy.getObjectByName('OrbitHead')!, arm:copy.getObjectByName('WaveArm')!};
  },[scene]);
  useEffect(()=>{
    root.current = robot.copy;
    setReady(true);
    return ()=>{
      root.current = null;
      robot.materials.forEach(m=>m.dispose());
    };
  },[robot,root,setReady]);
  React.useLayoutEffect(()=>{
    robot.materials.forEach((mat,name)=>{
      mat.color.set(look[name as keyof typeof colors]);
      if (name==='Lights') {
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = look.glow/100;
      }
      mat.roughness = look.roughness/100;
      mat.metalness = look.metalness/100;
      mat.wireframe = wire;
    });
    robot.head.scale.setScalar(look.head/100);
    robot.head.position.y = 1.41 + (look.head/100-1)*.43;
    for(const side of ['LeftEar','RightEar']) robot.copy.getObjectByName(side)!.scale.y = look.ears/100;
  },[robot,look,wire]);
  useFrame(({clock})=>{
    const time=clock.elapsedTime;
    robot.head.rotation.z = T.MathUtils.degToRad(look.tilt) + (motion==='Idle' ? .055*Math.sin(time*2) : 0);
    robot.head.rotation.y = T.MathUtils.degToRad(look.turn) + (motion==='Scan' ? .55*Math.sin(time*1.8) : 0);
    // Limit the inward swing when a larger head would meet the paw.
    const angle = motion==='Wave' ? 2.13+.23*Math.sin(time*6) : T.MathUtils.degToRad(look.paw);
    robot.arm.rotation.z = Math.min(angle, 2.36 - Math.max(0,look.head-100)*.009);
  });
  return <><primitive object={robot.copy}/><StudioEffects root={robot.copy} enabled={!wire}/></>;
}

export function OrbitEditor({model,close}: {model:NonHumanModel; close:()=>void}) {
  const [look,set] = useState(loadLook);
  const [saved,save] = useState(false);
  const [tab,choose] = useState('Proportions');
  const [motion,play] = useState('Rest');
  const [wire,showWire] = useState(false);
  const [grid,showGrid] = useState(true);
  const [ready,setReady] = useState(false);
  const [busy,exporting] = useState(false);
  const [error,fail] = useState(false);
  const controls = useRef<React.ElementRef<typeof OrbitControls>>(null);
  const root = useRef<T.Group|null>(null);
  useEffect(()=>{
    try {localStorage.setItem(key,JSON.stringify(look)); save(true)} catch {save(false)}
  },[look]);
  async function download(){
    if (!root.current || busy) return;
    exporting(true);
    fail(false);
    try {
      const snapshot = root.current.clone();
      snapshot.traverse(o=>{
        if(o instanceof T.Mesh) {
          o.material=o.material.clone();
          o.material.wireframe=false;
        }
      });
      const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
      const glb=await new GLTFExporter().parseAsync(snapshot,{binary:true});
      if (!(glb instanceof ArrayBuffer)) throw new Error('Expected a binary GLB');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([glb],{type:'model/gltf-binary'}));
      link.download='Orbit-custom.glb';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    } catch {fail(true)} finally {exporting(false)}
  }
  function range(id: keyof Omit<Look,keyof typeof colors>,title:string,min:number,max:number,unit='%'){
    return <label>{title}<input type="range" aria-label={title} min={min} max={max} value={look[id]}
      onChange={e=>{if(id==='paw') play('Rest'); set({...look,[id]:+e.target.value})}}/>
      <output>{look[id]}{unit}</output></label>;
  }
  const controller = useRef(new AbortController());
  useEffect(()=>{
    controller.current = new AbortController();
    return ()=>controller.current.abort();
  },[]);
  const [opening,setOpening] = useState(false);
  const [openError,setOpenError] = useState('');
  async function openBeast() {
    setOpening(true);
    try {
      await enterBeastStudio(controller.current.signal);
    } catch (error) {
      setOpenError(String(error));
      setOpening(false);
    }
  }
  return <main className="cast-editor orbit-editor"  data-testid="non-human-library">
    <header>
      <button data-testid="non-human-back" onClick={close}><ArrowLeft size={16}/>Back</button>
      <div className="hidden sm:block"><MorphoraWordmark/></div>
      <strong>Non-human</strong>
      <button type="button" disabled={opening} data-testid="choose-beast-hybrid" onClick={openBeast}
        style={{background:'#7356d9',color:'white',padding:'8px 14px',borderRadius:10,fontWeight:600}}>
        {opening ? 'Opening…' : 'Beast Hybrid V1'} →
      </button>
      {openError && <span role="alert">{openError}</span>}
      <button className="cast-export" disabled={busy || !ready} onClick={download}><Download size={16}/>{busy?'Exporting…':'Export GLB'}</button>
      <ThemeToggle/>
    </header>
    <section className="cast-preview">
      <div className="cast-tools">
        <button aria-pressed="true" onClick={()=>controls.current?.reset()} className="orbit-model">
          <img src={import.meta.env.BASE_URL+model.thumbnail} alt=""/>Orbit
        </button>
        {groups.map(([name,Icon])=><button key={name} aria-pressed={tab===name} aria-label={name}
          onClick={()=>choose(name)}><Icon size={16}/><span>{name}</span></button>)}
      </div>
      <div className="cast-stage">
        <div className="cast-viewport-tools">
          <button aria-label="Grid" title="Grid" aria-pressed={grid} onClick={()=>showGrid(!grid)}><Grid3X3 size={16}/></button>
          <button aria-label="Wireframe" title="Wireframe" aria-pressed={wire} onClick={()=>showWire(!wire)}><Box size={16}/></button>
          <button aria-label="Reset view" title="Reset view" onClick={()=>controls.current?.reset()}><Scan size={16}/></button>
        </div>
        <Canvas shadows camera={{position:[.68,1.64,5.15],fov:34}} dpr={[1,1.5]} data-testid="non-human-viewer">
          <StudioLights />
          <React.Suspense fallback={null}><Robot {...{look,model,wire,motion,root,setReady}}/></React.Suspense>
          <StudioGround grid={grid}/>
          <OrbitControls ref={controls} makeDefault target={[0,1.05,0]} minDistance={.8} maxDistance={9}/>
        </Canvas>
        <footer>Drag to rotate · Scroll or pinch to zoom</footer>
      </div>
      <aside>
        <h2>Orbit</h2>
        <small role="status">{saved?'Saved on this device':'Local save unavailable'}</small>
        {error && <p role="alert">Couldn’t export Orbit. Try again.</p>}
        <h3>Motion preview</h3>
        <div>{['Rest','Idle','Wave','Scan'].map(name=><button key={name} aria-pressed={motion===name} onClick={()=>play(name)}>{name}</button>)}</div>
        <h3>{tab}</h3>
        {tab==='Proportions' ? <>
          {range('head','Head size',85,115)}
          {range('ears','Ear height',70,140)}
          {range('tilt','Head tilt',-14,14,'°')}
          {range('turn','Head turn',-42,42,'°')}
          {range('paw','Paw angle',32,140,'°')}
        </> : tab==='Colors' ? (Object.keys(colors) as (keyof typeof colors)[]).map(id=>
          <label key={id}>{id}<input type="color" value={look[id]} onChange={e=>set({...look,[id]:e.target.value})}/></label>
        ) : <>
          {range('roughness','Roughness',4,100)}
          {range('metalness','Metalness',0,85)}
          {range('glow','Light intensity',0,150)}
        </>}
        <button className="cast-visibility" onClick={()=>{set(defaults);play('Rest');showWire(false)}}><RotateCcw size={15}/>Reset appearance</button>
        <small>Export GLB saves the current pose and finishes.</small>
        <a href={import.meta.env.BASE_URL+model.model} download>Download GLB</a>
        <small>Original model · Morphora · MIT</small>
      </aside>
    </section>
  </main>;
}

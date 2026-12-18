import { saveProject, type CastProject } from './projects'
import React, { useEffect, useMemo, useState } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as T from 'three'
import { build } from './source/models.js'
import { StudioCanvas } from '../components/Viewport3D'
import { MorphoraLogo } from '../components/MorphoraLogo'
import { characters, type CastName } from './catalog'
import { editedModel, meshes, type Edit } from './edits'
import { downloadModel } from './rig'
import './editor.css'

const joints = ['hand-l','hand-r','toes-l','toes-r','head','body','hip','arm-l','elbow-l','arm-r','elbow-r','thigh-l','shin-l','foot-l','thigh-r','shin-r','foot-r']

const angles = { Front: 0, 'Front ¾': 45, Left: 90, Right: -90, 'Rear ¾': 135, Back: 180 }

function CameraView({angle}:{angle:{degrees:number}}) {
  const camera = useThree(s=>s.camera)
  const controls = useThree(s=>s.controls)
  useEffect(()=>{
    const a = T.MathUtils.degToRad(angle.degrees)
    camera.position.set(Math.sin(a)*3.65,.92,Math.cos(a)*3.65)
    camera.lookAt(0,.92,0)
    if (controls && 'target' in controls && controls.target instanceof T.Vector3) {
      controls.target.set(0,.92,0)
    }
  },[angle, camera, controls])
  return null
}

export default function CastTools({name,close,project}:{name:CastName,project?:CastProject,close:()=>void}) {
  return <main className="cast-editor">
    <header><button onClick={close}>← Anime models</button><MorphoraLogo size="md" />
      <strong>{characters[name]}</strong><span>Experimental · Rigid joints · Reconstructed body preview</span></header>
    <Inspector key={project?.id ?? name} name={name} project={project}/>
  </main>
}

function Inspector({name,project}:{name:CastName,project?:CastProject}) {
  const [title,setTitle] = useState<string>(project?.title ?? characters[name])
  const legacyKey='morphora:cast:v2:'+name
  const key = 'morphora:cast:v3:' + name
  const [edits, setEdits] = useState<Edit[]>(()=>{
    if (project) return project.edits
    try { return JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(legacyKey) ?? '[]') } catch { return [] }
  })
  const [future, setFuture] = useState<Edit[]>([])
  const [tool, setTool] = useState('Orbit')
  const [joint, setJoint] = useState('head')
  const [radius, setRadius] = useState(45)
  const [strength, setStrength] = useState(4)
  const [color, setColor] = useState('#bc98ff')
  const [view, setView] = useState('Color')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [angle,setAngle] = useState({degrees:0})
  const [light,setLight] = useState(35)
  const original = useMemo(()=>build(name),[name])
  const actor = useMemo(()=>editedModel(name,edits,original),[name,edits,original])
  useEffect(()=>()=>original.traverse(node=>{
    if (node instanceof T.Mesh) { node.geometry.dispose(); node.material.dispose() }
  }),[original])
  const parts = useMemo(()=>meshes(actor),[actor])
  const pivot = actor.getObjectByName(joint)!
  useEffect(()=>{
    if (project) { setStatus('Save a copy to keep changes'); return }
    try { localStorage.setItem(key,JSON.stringify(edits)); setStatus('Saved on this device') }
    catch { setStatus('Local save failed. Export before leaving.') }
  },[key,edits,project])
  useEffect(()=>{

    actor.traverse(o=>{
      if (o instanceof T.Mesh) {
        o.material.vertexColors = !view.includes('Clay')
        o.material.wireframe = view.includes('Wire')
        o.material.needsUpdate = true

      }
    })

  },[actor,view])
  useEffect(()=>()=>actor.traverse(o=>{if(o instanceof T.Mesh) o.geometry.dispose()}),[actor])
  function add(edit:Edit) {
    setFuture([])
    setEdits([...edits,edit])
  }
  function click(e:ThreeEvent<MouseEvent>) {
    const mesh = e.object as T.Mesh
    const part = parts.includes(mesh) ? mesh.userData.editIndex : -1
    if (part<0 || !e.face || e.delta>3 || tool==='Orbit') return
    e.stopPropagation()
    const target={part,partId:mesh.userData.partId,topologyVersion:1 as const}
    if (tool==='Tint') return add({kind:'tint',...target,color})
    const normal = e.face.normal.clone()
    if (normal.clone().transformDirection(mesh.matrixWorld).dot(e.ray.direction)>0) normal.negate()
    add({kind:'brush',...target,point:mesh.worldToLocal(e.point.clone()).toArray(),
      delta:normal.multiplyScalar((tool==='Push'?-1:1)*strength/1000).toArray(), radius:radius/1000})
  }
  async function save() {
    setBusy(true)
    try { await downloadModel(actor); setStatus('GLB exported') }
    catch { setStatus('Export failed. Please retry.') }
    finally { setBusy(false) }
  }
  return <section>
    <div className="cast-stage">
      <StudioCanvas camera={{position:[0,0.92,3.5],fov:34,near:0.01}}>
        <hemisphereLight intensity={1.65} groundColor="#aaa0c2"/>
        <CameraView angle={angle}/>
        <directionalLight position={[5*Math.sin(light*Math.PI/180),5,5*Math.cos(light*Math.PI/180)]} intensity={1.8}/>
        <primitive object={actor} onClick={click}/>
        <OrbitControls makeDefault target={[0,0.92,0]} minDistance={0.15} maxDistance={7}/>
      </StudioCanvas>
      <footer>Drag to rotate · Scroll to zoom · Right-drag to pan</footer>
    </div>
    <aside>
      <h2>{name}</h2>
      {actor.userData.editWarning&&<p role="alert">{actor.userData.editWarning}</p>}
      {edits.some(e=>'part' in e&&!e.partId)&&<p>Legacy indexed edits stay on this source revision. Brush strokes cannot be verified on the Studio mesh.</p>}
      <label>Project<input className="w-40 p-1 bg-[#242332]" maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <button onClick={()=>{
        try { saveProject(name,title,edits); setStatus('Copy saved to Saved projects') }
        catch { setStatus('Could not save a copy. Check available browser storage.') }
      }}>Save a copy</button>
      <small role="status">{status}</small>
      <small>{parts.length} meshes · {parts.reduce((n,m)=>n+m.geometry.getAttribute('position').count,0).toLocaleString()} vertices</small>
      <div>{['Color','Clay','Wire','Clay + Wire'].map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v}</button>)}</div>
      <div>{Object.entries(angles).map(([label,degrees])=>
        <button key={label} onClick={()=>setAngle({degrees})}>{label}</button>)}</div>
      <label>Light direction<input type="range" min="-180" max="180" value={light} onChange={e=>setLight(+e.target.value)}/></label>
      <h3>Costume visibility</h3>
      <div>{(['hair','upper','lower','shoes'] as const).map(layer=>
        <button key={layer} aria-pressed={actor.userData.layers[layer]}
          onClick={()=>add({kind:'layer',layer,visible:!actor.userData.layers[layer]})}>
          {layer}</button>)}</div>
      <button onClick={()=>{
        setFuture([])
        setEdits([...edits,...(['hair','upper','lower','shoes'] as const).map(layer=>({kind:'layer' as const,layer,visible:false}))])
        setView('Clay')
      }}>Reconstructed body · Clay</button>
      <button onClick={()=>{
        setFuture([])
        setEdits([...edits,...(['hair','upper','lower','shoes'] as const).map(layer=>({kind:'layer' as const,layer,visible:true}))])
        setView('Color')
      }}>Restore outfit</button>
      <small>Hand and toe controls affect the uncovered body. Costume sections replace the corresponding body preview.</small>
      <h3>Surface</h3>
      <div>{['Orbit','Pull','Push','Tint'].map(t=><button key={t} aria-pressed={tool===t} onClick={()=>setTool(t)}>{t}</button>)}</div>
      {tool==='Tint' ? <label>Click a mesh to tint it<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label> :
       tool!=='Orbit' && <><small>Click the surface to sculpt one mesh.</small>
       <label>Radius<input type="range" min="10" max="120" value={radius} onChange={e=>setRadius(+e.target.value)}/>{radius} mm</label>
       <label>Depth<input type="range" min="1" max="15" value={strength} onChange={e=>setStrength(+e.target.value)}/>{strength} mm</label></>}
      <h3>Pose & proportions</h3>
      <select aria-label="Joint" value={joint} onChange={e=>setJoint(e.target.value)}>
        {joints.map(j=><option key={j}>{j}</option>)}
      </select>
      {(['x','y','z'] as const).map(axis=><label key={axis}>{axis.toUpperCase()}
        <input type="range" min="-180" max="180" value={Math.round(T.MathUtils.radToDeg(pivot.rotation[axis]))}
          onChange={e=>add({kind:'pose',joint,axis,value:T.MathUtils.clamp(+e.target.value,-180,180)})}/>{Math.round(T.MathUtils.radToDeg(pivot.rotation[axis]))}°</label>)}
      <label>Scale<input type="range" min="60" max="150" value={Math.round(pivot.scale.x*100)}
        onChange={e=>add({kind:'scale',joint,value:T.MathUtils.clamp(+e.target.value,60,150)/100})}/>{Math.round(pivot.scale.x*100)}%</label>
      <div><button disabled={!edits.length} onClick={()=>{setFuture([...future,edits.at(-1)!]);setEdits(edits.slice(0,-1))}}>Undo</button>
      <button disabled={!future.length} onClick={()=>{setEdits([...edits,future.at(-1)!]);setFuture(future.slice(0,-1))}}>Redo</button>
      <button disabled={!edits.length} onClick={()=>{setFuture([...edits].reverse());setEdits([])}}>Reset</button></div>
      <button className="cast-export" disabled={busy} onClick={save}>{busy?'Exporting…':'Export rigid GLB'}</button>
    </aside>
  </section>
}

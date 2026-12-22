import { posedClothing } from '../aniguard/clearance'
import { capturePose, idleTransition, isIdle, idles, ninjaIdle } from '../aniguard/idle'
import { ninjaSprint, ninjaJump } from '../aniguard/ninja'
import { useStudioWheel } from '../components/useStudioWheel'
import { InCastStudio } from './CastStudio'
import { Viewport3D } from '../components/Viewport3D'
import { useCreatorStore } from '../store/useCreatorStore'
import { StudioLights } from '../components/StudioLights'
import { StudioEffects } from '../components/StudioEffects'
import { HairIcon } from '../components/HairIcon';
import { Trousers } from "../components/Trousers"
import React, { useEffect, useMemo, useState } from 'react'
import { User, SwatchBook, Shirt, Footprints, Glasses, Palette, Undo2, Redo2, Grid3X3, Box, Scan, Eye, EyeOff } from 'lucide-react'
import { StudioGround } from '../components/StudioGround'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { disposeObjectMaterialsAndGeometries } from '@character-studio/asset-loader'
import { resolveAssetUrl, sha256 } from '@character-studio/shared-types'
import { rigRecord, type Collection } from './collections'
import { fitNejiLayers } from './nejiFit'
import { fitNarutoTrousers } from './trouserFit'
import { clonePreviewClips } from '../runtime/alexMotion'

export function characterLabel(name: string, classic = false) {
  if (name === 'Rob_Lucci') return 'Rob Lucci'
  return name === 'Naruto' ? (classic ? 'Naruto V1' : 'Naruto V2') : name
}

type Part = T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>
type Look = { shape: Record<string,number>; tint: Record<string,string>; hidden?:Record<string,boolean>; finish?:Record<string,number> }
const label = (s:string) => s.replace(/^[^_]+_/, '').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./, c=>c.toUpperCase())
const empty = ():Look => ({shape:{}, tint:{}})

// Preview-only visibility mask in the Alex bind space. The dressed
// Alex variants cover the thighs and waist. Keep hands and exposed limbs.
export function maskCoveredSkin(root:T.Group) {
  const body = root.getObjectByName('AlexBody')
  if (!(body instanceof T.SkinnedMesh)) return
  // Luffy's cuff ends above the shin and his open vest exposes the torso.
  // Bound the mask inside the garment so flexing the knee cannot reveal a cut.
  const shorts = !!root.getObjectByName('Luffy_trousers')
  const material = (body as Part).material
  material.customProgramCacheKey = () => shorts ? 'shorts-v2' : 'full-trousers'
  const shirt = root.getObjectByName('Neji_shirt')
  material.onBeforeCompile = shader => {
    // Only mask the covered upper arm while the shirt is equipped.
    shader.uniforms.coverUpperArms = { get value() { return shirt?.visible ?? false } }
    shader.vertexShader = 'varying vec3 restPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nrestPosition = position;')
    shader.fragmentShader = 'uniform bool coverUpperArms;\nvarying vec3 restPosition;\n' + shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (coverUpperArms && restPosition.y > 0.94 && restPosition.y < 1.29
            && abs(restPosition.x) > 0.105) discard;
        if (restPosition.y > ${shorts ? '0.535' : '0.36'} && restPosition.y < ${shorts ? '0.85' : '1.02'} && abs(restPosition.x) < ${shorts ? '0.18' : '0.19'}) discard;`)
  }
}

function dispose(root:T.Group) {
  root.traverse(o=>{ if(o instanceof T.SkinnedMesh) o.skeleton.dispose() })
  disposeObjectMaterialsAndGeometries(root,{disposeGeometries:true,disposeTextures:true})
}

// The source rig has identity local rotations. Preserve the cast's arm offsets,
// scale and limb lengths, transferring only joint rotations and relative hip travel.
export function fitMotion(root:T.Group, clips:T.AnimationClip[]) {
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const [name, channel] = track.name.split('.')
      const bone = root.getObjectByName(name!)
      if (!(bone instanceof T.Bone)) throw Error('Incompatible joint ' + name)
      const values = track.values
      if (channel === 'quaternion') {
        const q = new T.Quaternion()
        for(let i=0;i<values.length;i+=4)
          q.fromArray(values,i).premultiply(bone.quaternion).normalize().toArray(values,i)
      } else if (track.name === 'Hips.position') {
        const offset = bone.position.clone().sub(new T.Vector3(0,0.9165,0))
        const v = new T.Vector3()
        for(let i=0;i<values.length;i+=3) v.fromArray(values,i).add(offset).toArray(values,i)
      } else throw Error('Unsupported track ' + track.name)
    }
  }
  return clips
}

function Actor({root,clip,speed}:{root:T.Group;clip?:T.AnimationClip;speed:number}) {
  const mixer = useMemo(()=>new T.AnimationMixer(root),[root])
  const cloth=React.useRef<ReturnType<typeof posedClothing>|null>(null)
  React.useLayoutEffect(()=>{
    const fit=posedClothing(root)
    cloth.current=fit
    return ()=>{fit.dispose();cloth.current=null}
  },[root])
  const previous=React.useRef<ReturnType<typeof capturePose>|null>(null)
  const step=React.useRef<T.AnimationAction|null>(null)
  useEffect(()=>{
    if(clip){
      const target=mixer.clipAction(clip).play()
      if(previous.current && (isIdle(clip.name)||clip.name==='Ninja_Sprint'||clip.name==='Jump')){
        mixer.setTime(0)
        const goal=capturePose(root)
        target.stop()
        const transition=idleTransition(root,previous.current,goal)
        step.current=mixer.clipAction(transition).setLoop(T.LoopOnce,1).play()
        step.current.clampWhenFinished=true
      }
    }
    previous.current=null
    return ()=>{
      if(clip && isIdle(clip.name))previous.current=capturePose(root)
      step.current=null
      mixer.stopAllAction()
      mixer.uncacheRoot(root)
    }
  },[clip,mixer,root])
  useFrame((_,dt)=>{
    if(!speed||!clip)return
    mixer.update(Math.min(dt,.1)*speed)
    if(step.current?.paused){
      step.current.stop()
      step.current=null
      mixer.clipAction(clip).play()
      mixer.setTime(0)
    }
  })
  // Registered after the mixer so transitions and the first frame use the live pose.
  useFrame(()=>{cloth.current?.update()})
  return <primitive object={root}/>
}

interface Props { name:string; clip:string; setClip:(value:string)=>void }
export function CastPreview(props:Props & {collection:Collection}) {
  const [root,setRoot] = useState<T.Group>()
  const [error,fail] = useState(false)
  const [attempt,retry] = useState(0)
  // Local review only. Production keeps the released collection pin.
  const candidate = import.meta.env.DEV && !!import.meta.env.NARUTO_REVIEW_SHA && props.collection === 'naruto/v2' && props.name === 'Naruto'
  const {url, revision} = candidate
    ? {url: '/assets/anime/naruto/v2/Naruto.glb', revision: import.meta.env.NARUTO_REVIEW_SHA}
    : rigRecord(props.collection, props.name)
  useEffect(()=>{
    const controller = new AbortController()
    const {signal} = controller
    let loaded:T.Group|undefined
    async function load(){
      const response = await fetch(resolveAssetUrl(url),{signal})
      if(!response.ok) throw Error('Missing preview')
      const bytes = await response.arrayBuffer()
      if(await sha256(bytes)!==revision) throw Error('Unexpected model revision')
      if(signal.aborted) return
      const gltf = await new GLTFLoader().parseAsync(bytes,'')
      loaded = gltf.scene
      if (props.name === 'Rob_Lucci') loaded.animations = gltf.animations
      if(signal.aborted) dispose(loaded)
      else {
        if(!candidate) fitNarutoTrousers(loaded)
        if (props.name === 'Neji') fitNejiLayers(loaded)
        // Some GLBs bake their hair as unlit. The Studio shader requires
        // view-space normals and light uniforms from a lit material.
        const unlit = new Set<T.MeshBasicMaterial>()
        loaded.traverse(o=>{
          if (!(o instanceof T.Mesh)) return
          o.castShadow = true
          const m = o.material
          if (m instanceof T.MeshBasicMaterial) {
            unlit.add(m)
            o.material = new T.MeshStandardMaterial({
              name:m.name, color:m.color, map:m.map, vertexColors:m.vertexColors,
              side:m.side, transparent:m.transparent, opacity:m.opacity,
              alphaMap:m.alphaMap, alphaTest:m.alphaTest, depthWrite:m.depthWrite,
              roughness:.8,
            })
          }
        })
        unlit.forEach(m=>m.dispose())
        if(!loaded.getObjectByName('AlexBody')?.userData.morphoraSlot) maskCoveredSkin(loaded)
        setRoot(loaded)
      }
    }
    load().catch(e=>{ if(!signal.aborted){console.error(e);fail(true)} })
    return ()=>{controller.abort();if(loaded) dispose(loaded)}
  },[props.name,url,revision,attempt])
  if(!root) return <div className="cast-loading" role="status">{error ?
    <button onClick={()=>{fail(false);retry(attempt+1)}}>Couldn’t load {characterLabel(props.name)}. Retry</button> :
    'Loading '+characterLabel(props.name)+'…'}</div>
  return <Controls {...props} root={root} storageKey={'morphora:cast:'+revision}/>
}

const categories = [
  {title:'Base body', icon:User},
  {title:'Hair', icon:HairIcon, match:/_hair$|^Hair(_1)?$/},
  {title:'Skin', icon:SwatchBook, match:/Body$|_face$|^(Hands|Portrait|Nose)$/},
  {title:'Tops', icon:Shirt, match:/^Suit$|_(shirt|vest|outerwear|sleeve|hoodDown|innerMesh)$/},
  {title:'Bottoms', icon:Trousers, match:/_(trousers|shorts)$/},
  {title:'Footwear', icon:Footprints, match:/_shoes$|^Shoes$/},
  {title:'Accessories', icon:Glasses, match:/^(Hat|Hattori|Goatee|Moustache)$|_(protector|patches|wraps|pouch|bracers|shinWraps|necklace|ring|beltPouch|gloves|leftGlove|rightGlove|mask|nails|scar|neckPlate|plate|belt)$/},
  {title:'Materials', icon:Palette, match:/.*/},
]

function Controls({name,root,clip,setClip,storageKey}:Props & {root:T.Group;storageKey:string}) {
  const [clips,setClips] = useState<T.AnimationClip[]>([])
  const [failed,setFailed] = useState(false)
  const [playing,play] = useState(true)
  const [speed,setSpeed] = useState(1)
  const [saved,save] = useState(true)
  const [look,apply] = useState<Look>(()=>{
    try {
      const data = JSON.parse(localStorage.getItem(storageKey)||'null')
      if(data?.shape && data?.tint) return data
    } catch { /* Storage may be disabled */ }
    return empty()
  })
  const [past,setPast] = useState<Look[]>([])
  const [future,setFuture] = useState<Look[]>([])
  const studio = React.useContext(InCastStudio)
  const studioWire = useCreatorStore(s => studio && s.wireframe)
  const [grid,showGrid] = useState(true)
  const [wire,showWire] = useState(false)
  const orbit = React.useRef<React.ElementRef<typeof OrbitControls>>(null)
  const stage = React.useRef<HTMLDivElement>(null)
  useStudioWheel(stage, orbit, true)
  const [category,choose] = useState(categories[0]!)
  function edit(next:Look){
    setPast([...past.slice(-49),look])
    setFuture([])
    apply(next)
  }
  const {parts,defaults,colors,finish} = useMemo(()=>{
    const parts:Part[] = []
    root.traverse(o=>{if(o instanceof T.SkinnedMesh) parts.push(o as Part)})
    const body = parts.find(p=>p.name === 'Portrait') ?? parts[0]!
    // Lucci's eyelids and jaw are on separate meshes.
    const sources = body.name === 'Portrait' ? [body, ...parts.filter(p=>/^Eye_[LR]$/.test(p.name))] : [body]
    const defaults = sources.flatMap(source => Object.entries(source.morphTargetDictionary ?? {}).map(([key,index])=>({
      key,value:source.morphTargetInfluences![index]!
    })))
    const colors = parts.map(p=>p.material.color.clone())
    return {parts,defaults,colors,finish:parts.map(p=>p.material.roughness)}
  },[root])
  const [selected,pick] = useState('')
  const options = parts.filter(p=>category.match?.test(p.name))
  const part = options.find(p=>p.name===selected) ?? options[0]
  const tint = (color:string)=>{
    if(part) edit({...look,tint:{...look.tint,[part.name]:color}})
  }
  useEffect(()=>{
    parts.forEach(p=>{p.material.wireframe=studio ? studioWire : wire})
  },[parts,wire,studio,studioWire])
  useEffect(()=>{
    let active = true
    if (root.animations.length) {
      setClips(root.animations)
      return
    }
    clonePreviewClips().then(data=>{ if(!active)return
      let sprint:T.AnimationClip|undefined
      try { sprint=ninjaSprint(data,root) } catch { /* Non-humanoid cast keeps the original library. */ }
      const library=fitMotion(root,data.map(c=>c.clone()))
      const available=sprint?[...library,sprint]:library
      if(sprint) {
        try { available.push(ninjaJump(data,root)) } catch { console.warn('Jump rig incompatible') }
      }
      try {available.push(...idles.map(id=>ninjaIdle(root,id)))} catch(error){console.warn('Idle rig incompatible',error)}
      setClips(available) })
      .catch(e=>{if(active){console.error(e);setFailed(true)}})
    return ()=>{active=false}
  },[root])
  useEffect(()=>{
    parts.forEach((p,i)=>{
      for(const {key,value} of defaults){
        const index = p.morphTargetDictionary?.[key]
        if(index!==undefined) p.morphTargetInfluences![index] = look.shape[key] ?? value
      }
      p.visible = !look.hidden?.[p.name]
      if (p.material.isMeshStandardMaterial) p.material.roughness = look.finish?.[p.name] ?? finish[i]!
      p.material.color.copy(colors[i]!).multiply(new T.Color(look.tint[p.name] ?? '#ffffff'))
    })
    try {localStorage.setItem(storageKey,JSON.stringify(look)); save(true)} catch {save(false)}
  },[look,parts,defaults,colors,finish,storageKey])
  const animation = clips.find(c=>c.name===clip)
  return <section className="cast-preview">
    <div className="cast-tools" role="group" aria-label="Customize">
      {categories.filter(item=>!item.match || parts.some(p=>item.match!.test(p.name))).map(item=><button key={item.title} title={item.title} aria-label={item.title}
        aria-pressed={category===item} onClick={()=>{choose(item);pick('')}}>
        <item.icon size={17}/><span>{item.title}</span>
      </button>)}
    </div>
    <div className="cast-stage" ref={stage}>
      <div className="cast-viewport-tools">
        <button title="Undo" aria-label="Undo" disabled={!past.length} onClick={()=>{
          setFuture([...future,look]);apply(past.at(-1)!);setPast(past.slice(0,-1))
        }}><Undo2 size={16}/></button>
        <button title="Redo" aria-label="Redo" disabled={!future.length} onClick={()=>{
          setPast([...past,look]);apply(future.at(-1)!);setFuture(future.slice(0,-1))
        }}><Redo2 size={16}/></button>
        {!studio && <>
        <button title="Grid" aria-label="Grid" aria-pressed={grid} onClick={()=>showGrid(!grid)}><Grid3X3 size={16}/></button>
        <button title="Wireframe" aria-label="Wireframe" aria-pressed={wire} onClick={()=>showWire(!wire)}><Box size={16}/></button>
        <button title="Reset view" aria-label="Reset view" onClick={()=>orbit.current?.reset()}><Scan size={16}/></button></>}
      </div>
      {studio ? <Viewport3D cast={{root, height:1.82, content:<>
        <Actor root={root} clip={animation} speed={playing?speed:0}/>
        <StudioEffects root={root} enabled={!studioWire}/>
      </>}}/> : <>
      <Canvas shadows camera={{position:[0,1.38,4],fov:34,near:0.01}} dpr={[1,1.5]}>
        <StudioLights />
        <Actor root={root} clip={animation} speed={playing?speed:0}/>
        <StudioEffects root={root} enabled={!wire}/>
        <StudioGround grid={grid}/>
        <OrbitControls ref={orbit} makeDefault target={[0,.91,0]} minDistance={.4} maxDistance={8}/>
      </Canvas>
      <footer>Drag to rotate · Two-finger slide to pan · Pinch or Ctrl + scroll to zoom</footer>
        </>}
    </div>
    <aside key={category.title}>
      <h2>{characterLabel(name)}</h2>
      <small role="status">In review · {saved?'Saved on this device':'Local save unavailable'}</small>
      <h3>{category.title}</h3>
      {part ? <>
        <label>Part<select value={part.name} onChange={e=>pick(e.target.value)}>
          {options.map(p=><option key={p.name} value={p.name}>{label(p.name)}</option>)}
        </select></label>
        <label>Tint<input type="color" value={look.tint[part.name]??'#ffffff'} onChange={e=>tint(e.target.value)}/></label>
        <div className="cast-swatches">
          {['#ffffff','#ffc6ae','#ff8799','#9eeacc','#86beff','#bd96ff','#664987'].map(color=>
            <button key={color} aria-label={'Tint '+color} style={{background:color}} onClick={()=>tint(color)}/>)}
        </div>
        {part.material.isMeshStandardMaterial && <label>Roughness<input type="range" min="0" max="1" step=".01"
          value={look.finish?.[part.name]??finish[parts.indexOf(part)]}
          onChange={e=>edit({...look,finish:{...look.finish,[part.name]:+e.target.value}})}/></label>}
        {/^(Hat|Hattori)$|_((beltP|p)ouch|patches|necklace|ring|protector|bracers|scar|vest|outerwear)$/.test(part.name) &&
          <button className="cast-visibility" onClick={()=>edit({...look,hidden:{...look.hidden,[part.name]:!look.hidden?.[part.name]}})}>
            {look.hidden?.[part.name]? <><Eye size={16}/> Show part</> : <><EyeOff size={16}/> Hide part</>}
          </button>}
      </> : <>

      {defaults.map(({key,value})=><label key={key}>{label(key)} <span className="cast-value">{Math.round(100*(look.shape[key]??value))}%</span>
        <input aria-label={label(key)} type="range" min="0" max="1" step=".005" value={look.shape[key]??value}
          onChange={e=>edit({...look,shape:{...look.shape,[key]:+e.target.value}})}/>
      </label>)}
      </>}
      <button onClick={()=>edit(empty())}>Reset appearance</button>
      <div className="cast-playback">
      <h3>Animation</h3>
      {failed ? <small role="alert">Motion library unavailable. Reopen to retry.</small> :
        <div>
          <button aria-pressed={!clip} onClick={()=>setClip('')}>Rest</button>
          {clips.map(c=><button key={c.name} aria-pressed={clip===c.name}
            onClick={()=>{setClip(c.name);play(true)}}>{c.name.replace('_Forward','')}</button>)}
        </div>}
      {animation && <div>
        <button onClick={()=>play(!playing)}>{playing?'Pause':'Play'}</button>
        <select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(+e.target.value)}>
          {[.5,1,1.5,2].map(n=><option key={n} value={n}>{n}× speed</option>)}
        </select>
      </div>}
      </div>
      <small>Loose clothing may clip during fast movements or large shape changes.</small>
    </aside>
  </section>
}

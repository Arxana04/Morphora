import { Pause, Play, Repeat2, Hand, Maximize2 } from 'lucide-react';
import { durationOf } from '@character-studio/puppet';
import { playTime, usePuppet } from '../session';

export function Transport() {
  const state=usePuppet();
  const {puppet,playhead,take,frame}=state;
  if(!puppet?.layers.some(l=>l.part.hand))return null;
  const rate=playhead?.rate??1, running=playhead?.started!=null;
  const play=(offset:number,playing:boolean,speed=rate)=>usePuppet.setState({
    playhead:{offset,started:playing?performance.now():null,rate:speed},gesture:null,microphone:false,
  });
  return <div className="av-transport" role="group" aria-label="Live playback">
    {durationOf(take)>0 && <>
      <button aria-label={running?'Pause playback':'Resume playback'} onClick={()=>play(playTime(state),!running)}>{running?<Pause size={16}/>:<Play size={16}/>}</button>
      <button aria-label="Replay from start" onClick={()=>play(0,true)}><Repeat2 size={16}/></button>
      <select aria-label="Playback speed" value={rate} onChange={e=>play(playTime(state),running||!playhead,+e.target.value)}>
        {[.25,.5,.75,1,1.25,1.5].map(v=><option key={v} value={v}>{v}×</option>)}
      </select>
    </>}
    <button aria-pressed={frame==='hands'} onClick={()=>usePuppet.setState({frame:'hands'})}><Hand size={15}/> Hands</button>
    <button aria-pressed={frame==='body'} onClick={()=>usePuppet.setState({frame:'body'})}><Maximize2 size={15}/> Full</button>
  </div>;
}

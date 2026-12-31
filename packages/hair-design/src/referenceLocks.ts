import type { ReferenceHairObservation } from './reconstruct.js';

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Outline samples in eye-to-chin units. Positive x is character left, y is down. */
export function referenceLocks(views: readonly ReferenceHairObservation[]) {
  const front = views.find(v => v.view === 'front');
  const back = views.find(v => v.view === 'back');
  const profile = views.filter(v => v.view === 'left' || v.view === 'right');
  const depth = profile.length ? clamp(profile.reduce((s,v) => s + (v.widthRatio ?? 1), 0) / profile.length, 0.95, 1.45) : 1;
  const locks = [];
  for (const view of [front, back]) {
    if (!view?.silhouettePoints?.length) continue;
    const rear = view === back;
    const trace=!rear && !view.cropped && view.shape?.fringe;
    const measured=trace && trace.filter(y=>y!==null&&y<.66).length>=3;
    const edge = measured ? [
      ...view.silhouettePoints.filter(([x])=>x<-.6),
      ...trace.map((v,i):[number,number]=>[-.6+1.2*i/(trace.length-1),-(v??1)]),
      ...view.silhouettePoints.filter(([x])=>x>.6),
    ] : view.silhouettePoints;
    // Preserve prominent ends and divide broad uninterrupted curtains into sections.
    const cuts = [0];
    for (let i = 1; i < edge.length - 1; i++) {
      const gap = edge[i]![0] - edge[cuts[cuts.length-1]!]![0];
      const y = edge[i]![1];
      const boundary = !rear && (Math.abs(edge[i-1]![0])>0.6)!==(Math.abs(edge[i]![0])>0.6);
      if(measured && Math.abs(edge[i]![0])<=.6){
        // A valley separating two prominent tips, or an exposed part.
        const left=Math.max(...edge.slice(Math.max(0,i-4),i).map(p=>p[1]));
        const right=Math.max(...edge.slice(i+1,i+5).map(p=>p[1]));
        if(boundary || (gap>=.12 && y<=edge[i-1]![1] && y<edge[i+1]![1] && y+.055<Math.min(left,right)))cuts.push(i);
        continue;
      }
      if (boundary || gap >= 0.32 || (gap >= 0.13 && y + 0.05 < Math.min(edge[i-1]![1], edge[i+1]![1]))) cuts.push(i);
    }
    cuts.push(edge.length);
    for (let j = 1; j < cuts.length && locks.length < 40; j++) {
      const section = edge.slice(cuts[j-1], cuts[j]);
      if (section.length < 2) continue;
      const [x,y] = section.reduce((best,p) => p[1] > best[1] ? p : best);
      const center = (section[0]![0] + section[section.length-1]![0]) / 2;
      const side = !rear && Math.abs(center) > 0.6;
      const shared = side && back?.silhouettePoints?.some(([u,v])=>Math.abs(x-u)<0.04 && Math.abs(y-v)<0.06);
      const profileView = profile.find(v=>v.view === (center>0?'left':'right'));
      const temple = profileView?.silhouettePoints?.filter(([u])=>(profileView.view==='left'?-u:u)>0.62);
      if (shared && !temple?.length) continue;
      const drop = shared ? Math.max(...temple!.map(p=>p[1])) : y;
      if (!side && !rear && (y < -0.86 || y > 0.28)) continue;
      const sign = center < 0 ? -1 : 1;
      const regionId = rear ? 'upperRear' : side ? sign > 0 ? 'leftSide' : 'rightSide' : 'frontFringe';
      const az = rear ? sign * (180 - Math.min(73, Math.abs(center)*60)) : side ? sign*69 : center*58;
      const el = side ? 37 : measured ? 69 : 56;
      const a = az*Math.PI/180, b = el*Math.PI/180;
      const rx = Math.sin(a)*Math.cos(b)*0.094, rz = Math.cos(a)*Math.cos(b)*0.095;
      const ry = 0.09 + Math.sin(b)*0.095;
      const tx = clamp(x*0.1,-0.21,0.21), ty = clamp(0.077-drop*0.1,-0.48,0.15);
      const tz = rear ? -0.09*depth*(1-0.38*Math.min(1,Math.abs(center))) : side ? 0.079 : 0.103;
      const sweep = side ? sign*0.006 : measured ? clamp((center-x)*.026,-.006,.006) : -(view.partingOffset ?? 0)*0.016;
      const width = clamp((section[section.length-1]![0]-section[0]![0]+0.06)*0.054,0.006,0.023);
      const layer = j % 2;
      const bulge = (rear ? -1 : 1)*(0.006+layer*0.004);
      locks.push({
        id: (measured&&!side?'observed_':'')+regionId+'_'+j, regionId, root:{azDeg:az,elDeg:el,clearance:0.002},
        controlPoints:[[rx,ry,rz],[rx*0.58+center*0.048+sweep,ry*0.76+ty*0.24,rz*0.32+tz*0.68+bulge],
          [tx*0.78+center*0.025+sweep,ry*0.32+ty*0.68,tz+bulge],[tx,ty,tz]],
        layerDepth:0.35+layer*0.3, anchor:0.24, segments:16,
        crossSection:{sides:10,edgeSharpness:0.4,asymmetry:clamp((x-center)*2,-0.4,0.4),
          knots:[[0,0.45],[0.34,1],[0.72,0.76],[0.93,0.24],[1,0.035]].map(([t,k]) =>
            ({t,w:width*k!,d:Math.max(0.00015,width*k!*0.48),c:width*k!*0.12,r:sign*t!*0.28}))},
      });
    }
  }
  return locks;
}

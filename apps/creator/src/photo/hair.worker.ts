import { solveHeadSheet } from './headSheet';

self.onmessage=({data,origin})=>{
  // Dedicated-worker messages carry an empty origin; refuse anything from another origin.
  if(origin && origin!==self.location.origin)return;
  try {
    const start=performance.now();
    const draft=solveHeadSheet(data.evidence,{hull:data.hull,preview:data.preview});
    self.postMessage({draft,ms:Math.round(performance.now()-start)});
  } catch(e) {
    self.postMessage({error:e instanceof Error?e.message:'Hair fitting failed.'});
  }
};

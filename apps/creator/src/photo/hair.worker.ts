import { solveHeadSheet } from './headSheet';

self.onmessage=({data})=>{
  try {
    const start=performance.now();
    const draft=solveHeadSheet(data.evidence,{hull:data.hull,preview:data.preview});
    self.postMessage({draft,ms:Math.round(performance.now()-start)});
  } catch(e) {
    self.postMessage({error:e instanceof Error?e.message:'Hair fitting failed.'});
  }
};

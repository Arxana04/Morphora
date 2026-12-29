#!/usr/bin/env node
// The native app writes a single JSON line to stdin. A subsequent line or
// closure of the app cancels the request, including any running CLI.
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { livePicture, liveStatus } from '../lib/live-job.mjs';

const entry = fileURLToPath(new URL('./morphora-live.mjs',import.meta.url));
const stop = new AbortController();
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
let started=false,done=false;
lines.on('close',()=>{ if(!done) stop.abort(); });
lines.on('line',async (line)=>{
  if(started) { stop.abort(); return; }
  started=true;
  const answer=data=>process.stdout.write(JSON.stringify(data));
  try {
    const mode=process.argv[2];
    if(mode==='status') answer(await liveStatus(entry));
    else if(mode==='draw') {
      const {type,bytes}=await livePicture(JSON.parse(line),{entry,signal:stop.signal});
      answer({type,image:bytes.toString('base64')});
    } else if(mode==='formats' || mode==='export') {
      const { puppetFormats,exportKit }=await import('../lib/live-export.mjs');
      if(mode==='formats') answer(puppetFormats());
      else {
        const zip=await exportKit(Buffer.from(line,'base64'),{root:fileURLToPath(new URL('../../../',import.meta.url)),signal:stop.signal});
        process.stdout.write(zip);
      }
    } else throw Error('Unknown 2D Live request.');
  } catch(error) { answer({error:error?.code ? 'Unable to run the local drawing tools.' : String(error.message).slice(0,550)}); }
  finally { done=true; lines.close(); process.stdin.destroy(); }
});

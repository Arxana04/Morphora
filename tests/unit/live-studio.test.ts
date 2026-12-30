import { it, expect, describe } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { avatarPerformance, puppetPerformance } from '../../apps/creator/src/avatars/retarget';
import { livePose } from '../fixtures/live-pose';
import { features, locate, isolate } from '../../apps/creator/src/puppet/live/locate';
import { rigLive } from '../../apps/creator/src/puppet/live/rig';
import { helloTake } from '../../apps/creator/src/puppet/live/client';
import { livePicture } from '../../packages/morphora-mcp/lib/live-job.mjs';
import { readLiveBrief } from '../../packages/morphora-mcp/lib/live-brief.mjs';
import { attachHand, HandGeometry } from '../../packages/puppet/src/hand';
import {
  blendWave, checkPuppet, clampValues, digits, greeting, greetingSeconds, moveLayer, noSway,
  readLoomPerformance, readPuppet, roomFor, samplePerformance, waveFor, writeLoomPerformance, writePuppet,
} from '@character-studio/puppet';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
function fixture() {
  const art=livePose();
  isolate(art);
  const layout=locate(art);
  const {input,atlas}=rigLive(art,layout,features(art,layout),'Mira');
  return readPuppet(writePuppet({...input,pictures:[{type:'image/png',bytes:png,size:atlas.size}]}));
}

describe('Live greeting',()=>{
  it('finds both cuffs and attaches independent hands to the advancing sleeve without popping',()=>{
    const puppet=fixture();
    expect(checkPuppet(puppet)).toEqual([]);
    const sleeves=puppet.layers.filter(l=>l.part.hand);
    expect(sleeves.map(l=>l.part.hand!.side)).toEqual([0,1]);
    const sleeve=sleeves[1]!, binding=attachHand(puppet,sleeve), geometry=new HandGeometry();
    const room=roomFor(sleeve), sway=noSway();
    const tips:number[][]=[];
    let vertices=0;
    for(let i=0;i<=420;i++){
      const values=clampValues(waveFor(puppet,i/120));
      const axes=binding.axes(moveLayer(puppet,sleeve,values,sway,room),values);
      geometry.pose(axes,binding.spec.length);
      if (!i) vertices=geometry.vertices;
      expect(geometry.vertices).toBe(vertices);
      expect(Math.hypot(...axes.y)).toBeCloseTo(1,4);
      const tip=axes.wrist.map((v,k)=>v+binding.spec.length*axes.y[k]!);
      tips.push(tip);
    }
    const diffs=(a:number[][])=>a.slice(1).map((p,i)=>p.map((v,k)=>v-a[i]![k]!));
    const peak=(a:number[][])=>Math.max(...a.map(p=>Math.hypot(...p)))/binding.spec.length;
    expect(vertices).toBeGreaterThan(500);
    expect(peak(diffs(tips))).toBeLessThan(.3);
    expect(peak(diffs(diffs(tips)))).toBeLessThan(.025);
    expect(tips[0]).toEqual(tips.at(-1));
    expect(geometry.data.every(Number.isFinite)).toBe(true);
  });
  it('keeps interrupted waves continuous and compensates for a horizontal source rig',()=>{
    const puppet=fixture();
    const arm=puppet.header.arms![1]!;
    arm[1][1]=arm[0][1];
    expect(waveFor(puppet,1.2)['arm.right']).toBeCloseTo(greeting(1.2)['arm.right']!-65);
    const before=greeting(1.2), base={'wrist.right':-22};
    expect(blendWave(base,before,greeting(0),0)).toMatchObject(before);
    expect(blendWave(base,before,greeting(greetingSeconds),greetingSeconds)).toMatchObject(base);
    expect(greeting(.12)['arm.right']).toBeGreaterThan(0);
    expect(greeting(.12)['elbow.right']).toBe(0);
    expect(greeting(.24)['palm.right']).toBe(0);
  });
  it('preserves five different finger tracks, depth and wrist rotation through a 60 Hz input session',()=>{
    const take=helloTake(), saved=writeLoomPerformance(take,'Mira');
    expect(saved.events).toHaveLength(265);
    const restored=readLoomPerformance(saved).performance;
    const v=clampValues(samplePerformance(take,1.3)), copy=clampValues(samplePerformance(restored,1.3));
    expect(new Set(digits.map(id=>v[`${id}.right`])).size).toBe(5);
    for(const id of digits) expect(copy[`${id}.right`]+copy['curl.right']).toBeCloseTo(v[`${id}.right`]+v['curl.right'],4);
    expect(copy['reach.right']).toBeCloseTo(v['reach.right'],3);
    expect(copy['wrist.right']).toBeCloseTo(v['wrist.right'],3);
  });
  it('retargets the wave to the VRM left hand and recovers the same flexion',()=>{
    const take=helloTake(), {keys}=avatarPerformance(take,[],false);
    const original=clampValues(take.keys[78]!.values);
    const restored=clampValues(puppetPerformance(keys).keys[78]!.values);
    expect(keys[78]!.rotation.leftHand![0]).toBeLessThan(-60);
    for(const name of ['elbow','wrist','reach','palm','spread'] as const) {
      expect(restored[`${name}.right`]).toBeCloseTo(original[`${name}.right`],4);
    }
    for(const digit of digits) expect(restored[`${digit}.right`]).toBeCloseTo(original[`${digit}.right`]+original['curl.right'],4);
  });
  it('rejects missing limbs instead of building a broken puppet',()=>{
    const art=livePose();
    art.data.fill(0,4*512*95,4*512*119);
    expect(()=>locate(art)).toThrow();
  });
});

it('limits the drawing job to one temporary MCP brief and removes the reference after generation',async()=>{
  let key='',dir='';
  const result=await livePicture({prompt:'Mira',reference:'data:image/png;base64,'+png.toString('base64')},{
    entry:'test',connect:async()=>{},draw:async({liveJob,folder})=>{
      dir=folder;key=liveJob!;
      const brief=JSON.parse((await readLiveBrief({job:key}))[0]!.text);
      expect(brief.description).toBe('Mira');
      expect(existsSync(brief.reference)).toBe(true);
      const file=join(folder,'output.png');
      writeFileSync(file,png);
      return {file,seconds:1};
    },
  });
  expect(result.bytes).toEqual(png);
  expect(existsSync(dir)).toBe(false);
  await expect(readLiveBrief({job:key})).rejects.toThrow(/expired/);
  await expect(readLiveBrief({job:'../'})).rejects.toThrow(/invalid/);
});

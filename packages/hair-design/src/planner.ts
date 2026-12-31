import { CANONICAL_HAIR_RECIPE_V1 as canonical } from './canonicalRecipe.js';
import { hairCatalog } from './hairCatalog.js';
import { constructionSchema } from '@character-studio/shared-types';
import {
  universalHairDesignSchema,
  type UniversalHairDesign,
} from '@character-studio/shared-types';
import type { HairField } from './field.js';
import type { ReferenceHairObservation } from './reconstruct.js';
import { buildUniversalHair, type UniversalHairBuild } from './universal.js';
import { universalHairPresets } from './universalPresets.js';

type Construction = NonNullable<UniversalHairDesign['construction']>;
export type HairstyleFamily = Construction['family'];

export interface HairConstructionOp {
  op:
    | 'defineHairline'
    | 'establishScalpCoverage'
    | 'placeRegion'
    | 'constructBundle'
    | 'applyColorGradient'
    | 'validateCoverage';
  regionId?: string;
  params: Record<string, number | string | boolean | number[]>;
}

export interface HairConstructionEvidence {
  sourceViews: string[];
  observedFeatures: string[];
  inferredFeatures: string[];
  confidence: number;
  ambiguities: string[];
}

export interface HairConstructionPlan {
  schemaVersion: 1;
  recipes?: Construction['recipes'];
  observations?: Construction['observations'];
  id: string;
  label: string;
  family: HairstyleFamily;
  canonicalSources: {
    structure: string;
    artistic: string;
  };
  identity: {
    crownOrigin: { azDeg: number; elDeg: number };
    partingOffset: number;
    density: 'low' | 'moderate' | 'high';
    relativeLength: number;
    silhouette: string;
  };
  material: {
    rootColor: string;
    baseColor: string;
    tipColor: string;
    shade: number;
    glintIntensity: number;
    roughness: number;
    metallic: number;
  };
  animationProfile: UniversalHairDesign['animation']['profile'];
  /** Structured declarative construction operations (zero executable code). */
  operations: HairConstructionOp[];
  /** Validated Morphora UniversalHairDesign ready for execution & HairDesigner editing. */
  blueprint: UniversalHairDesign;
  evidence: HairConstructionEvidence;
}

/** Provider-independent vision/LLM planner contract (never embeds API keys in browser). */
export interface HairPlannerProvider {
  readonly id: string;
  plan(input: {
    observations: readonly ReferenceHairObservation[];
    headRadiusM: number;
    availableCanonicalSources: readonly string[];
    visualHullSummary?: { voxelCount: number; frontIoU?: number; backIoU?: number };
  }): Promise<HairConstructionPlan>;
}

export interface PlanValidationResult {
  valid: boolean;
  errors: string[];
}

const VALID_OPS = new Set<HairConstructionOp['op']>([
  'defineHairline',
  'establishScalpCoverage',
  'placeRegion',
  'constructBundle',
  'applyColorGradient',
  'validateCoverage',
]);

/** Validates a declarative HairConstructionPlan before execution (rejects Alex V1 & invalid ops). */
export function validateHairConstructionPlan(plan: HairConstructionPlan): PlanValidationResult {
  const errors: string[] = [];
  if(!plan || typeof plan!=='object') return {valid:false,errors:['Invalid plan']};
  const metadata=constructionSchema.safeParse({recipes:[],observations:[],...plan});
  if(!metadata.success) errors.push('Invalid plan metadata: '+metadata.error.issues[0]?.message);
  else if(metadata.data.recipes.some(r=>/alex[_\-\s]?v1|male_base_v1|alex_swept/i.test(r.source))) errors.push('Unsupported legacy recipe source.');
  if(!plan.canonicalSources || !plan.identity?.crownOrigin || !Array.isArray(plan.operations)) return {valid:false,errors:[...errors,'Incomplete plan']};
  if (plan.schemaVersion !== 1) errors.push(`Unsupported schemaVersion: ${plan.schemaVersion}`);
  if (/alex[_\-\s]?v1|male_base_v1/i.test(plan.canonicalSources.structure + ' ' + plan.canonicalSources.artistic)) {
    errors.push('Alex V1 is forbidden as a canonical source.');
  }
  const parsed = universalHairDesignSchema.safeParse(plan.blueprint);
  if (!parsed.success) {
    errors.push(`Invalid blueprint schema: ${parsed.error.issues[0]?.message ?? 'unknown error'}`);
  }
  if (!Array.isArray(plan.operations) || plan.operations.length === 0) {
    errors.push('Plan must include at least one declarative construction operation.');
  }
  for (const op of plan.operations) {
    if (!VALID_OPS.has(op?.op)) errors.push(`Unknown construction operation: ${String(op?.op)}`);
  }
  if (plan.identity.crownOrigin.elDeg < 20 || plan.identity.crownOrigin.elDeg > 90) {
    errors.push(`Invalid crown elevation: ${plan.identity.crownOrigin.elDeg}°`);
  }
  return { valid: errors.length === 0, errors };
}

/** A lateral attachment is not evidence of a second attachment. */
export function resolveTie(views:readonly ReferenceHairObservation[]){
  const rank=(o:ReferenceHairObservation)=>o.tieLocation?.count?3:o.view==='back'?2:1;
  return views.filter(o=>o.tieLocation&&(o.tieLocation.count||['back','left','right'].includes(o.view)))
    .sort((a,b)=>rank(b)-rank(a)||b.confidence-a.confidence)[0];
}

function classifyFamily(obs: readonly ReferenceHairObservation[]): HairstyleFamily {
  const tie = resolveTie(obs);
  const avgLen = obs.reduce((s, o) => s + (o.relativeLength ?? 1.2), 0) / Math.max(1, obs.length);
  const avgWidth = obs.reduce((s, o) => s + (o.widthRatio ?? 1.25), 0) / Math.max(1, obs.length);

  const front=obs.find(o=>o.view==='front');
  if(front?.cropped && !tie) return front.recognized?.style==='tousled'||(front.jagged??0)>0.015?'shortSpiky':'shortLayered';
  if(tie?.tieLocation?.count===2) return 'twinTails';
  if(tie?.tieLocation?.compact) return 'halfTied';
  if(tie) return 'fullPonytail';
  if(!front) return 'custom';
  if(Math.abs(front.dropDifference??0)>0.55) return 'asymmetric';
  const tips=Math.max(...obs.map(o=>o.napeTipCount??0));
  const jagged=front.jagged??0;
  if(avgLen>=1.55){
    if(tips>=4 && ((front.sideSweepRatio??1)>1.13 || (tips>=6 && avgWidth>1.45 && (front.waveCount??0)<4))) return 'wolfcut';
    if((front.waveCount??0)>=3) return 'wavyCurly';
    return tips>=3||jagged>0.045?'layeredLong':'longStraight';
  }
  if(jagged>0.075 || (avgWidth>=1.5 && avgLen<=1.25)) return 'shortSpiky';
  if(Math.abs(front.partingOffset??0)>0.32 && (front.sideSweepRatio??1)>1.06) return 'windswept';
  return avgLen<1.35?'shortLayered':'custom';
}

function presetForFamily(family: HairstyleFamily): () => UniversalHairDesign {
  const presets:Partial<Record<HairstyleFamily,string>>={
    halfTied:'gaby',fullPonytail:'highPonytail',twinTails:'twinTails',braid:'classicBraid',bun:'compactBun',
    longStraight:'longStraight',wavyCurly:'longWavy',shortSpiky:'shortSpiky',
  };
  return universalHairPresets[presets[family]??'mediumLayered']!;
}

function encodeMask(mask?:Uint8Array){
  if(mask?.length!==9216) return;
  let encoded='';
  for(let k=0;k<mask.length;k+=4){
    let nibble=0;
    for(let j=0;j<4;j++) nibble=(nibble<<1)|Number(!!mask[k+j]);
    encoded+=nibble.toString(16);
  }
  return encoded;
}

/** Fill occluded quadrants with editable guides. Only the exposed edges
 * constrain the height and the spread. A rear measurement always takes priority. */
function inferLayers(design:UniversalHairDesign,front:ReferenceHairObservation,family:HairstyleFamily){
  if(front.cropped || !front.mask96 || design.reconstruction || design.bundles.length) return;
  const base=design.locks[0];
  if(!base) return;
  const add=(regionId:string,azDeg:number,elDeg:number,width:number,points:typeof base.controlPoints)=>{
    const lock=structuredClone(base);
    lock.id=regionId+'_'+design.locks.length;
    lock.regionId=regionId;
    lock.tier='secondary';
    lock.root={azDeg,elDeg,clearance:0.003};
    lock.controlPoints=points;
    const scale=width/Math.max(...lock.crossSection.knots.map(k=>k.w));
    for(const k of lock.crossSection.knots){k.w*=scale;k.d*=scale;}
    design.locks.push(lock);
  };
  const long=(front.relativeLength??1)>1.6;
  const spike=family==='shortSpiky';
  const height=Math.min(0.017,(front.crownLiftRatio??0.1)*0.026);
  // Long ends which continue past the jaw belong underneath the temple.
  // Avoid projecting a whole shoulder-length curtain over the face.
  for(const lock of design.locks){
    if(!lock.regionId?.endsWith('Side') || lock.controlPoints.at(-1)![1]>-0.04) continue;
    const tip=lock.controlPoints.at(-1)!;
    const lateral=Math.min(1,Math.max(0,(Math.abs(tip[0])-0.065)/0.055));
    lock.controlPoints.forEach((p,i,points)=>{
      if(!i) return;
      const t=i/(points.length-1);
      p[0]*=1-0.18*lateral;
      p[2]-=lateral*(0.095*t+0.03);
    });
  }
  const rear=design.regions.find(r=>r.id==='upperRear')?.length??0.17;
  for(const sign of [-1,1]){
    const extent=Math.min(long?0.118:0.132,Math.max(0.102,...(front.silhouettePoints??[]).map(([x])=>sign*x*0.096)));
    for(let j=0;j<5;j++){
      const u=j/4, z=(0.5-u)*0.097;
      const y=0.178+height*(1-Math.abs(z)*8);
      const tip=extent*(0.94+0.06*(j%2));
      add(j===0?(sign>0?'leftTemple':'rightTemple'):'crown',sign*(42+u*96),88,0.019,[
        [-sign*0.003,0.182,0],[sign*0.033,y,z*0.5],[sign*0.073,y-0.019,z*0.86],
        [sign*0.097,y-0.05,z],
        [sign*tip,0.066+u*0.039+(spike?0.046:0)+(j%2)*0.014,z],
      ]);
    }
    for(let j=0;j<5;j++){
      const u=(j+0.5)/5;
      const x=sign*u*0.09,z=-Math.sqrt(0.104**2-x*x);
      const end=0.147-rear+(long?0.014:0.035)*u+0.009*(j%2);
      // Bridge crown to occiput with staggered layers scaled to the head.
      add('upperRear',sign*(170-u*66),78,0.022,[
        [x*0.22,0.181,-0.016],[x*0.56,0.182,z*0.54],
        [x*0.93,0.151,z*0.92],[x*1.08,0.1,z*1.04],
        [x*1.11,0.043-0.023*(j%2),z],
      ]);
      add(j<2?'nape':'lowerRear',sign*(178-u*62),32,0.019,[
        [x*0.74,0.14,z*0.75],[x,0.09,z],[x*1.06,0.045+end*0.5,z-0.007],
        [x*(long?1.17:0.85),end,z*0.9],
      ]);
    }
  }
}

function applyProfiles(design:UniversalHairDesign,family:HairstyleFamily,measured:boolean,crop=false){
  const recipes:Construction['recipes']=[];
  const long=['wolfcut','layeredLong','longStraight','wavyCurly'].includes(family);
  const select=(region:string,id:string)=>{
    const row=hairCatalog.find(r=>r.id===id)!;
    recipes.push({region,source:row.id,revision:row.revision,sha256:row.sha256});
    return row;
  };
  select('scalp','layerReference');
  select('crown','structure');
  for(const id of ['leftTemple','rightTemple','lowerRear','nape']){
    if(design.locks.some(l=>l.regionId===id)) select(id,long?'artistic':'layerReference');
  }
  for(const r of design.regions){
    const rear=/rear|nape/i.test(r.id),side=/side/i.test(r.id);
    const source=select(r.id, crop?'layerReference':family==='shortSpiky'?'luffy_template_v1':
      rear&&long?'artistic':rear&&family==='halfTied'?'hair_gaby_half_tied_v1':
      family==='windswept'?'hair_windswept_layered_v1':side?'hair_short_layered_v2':'structure');
    if(long && family!=='longStraight' && family!=='wavyCurly'){
      const wolf=family==='wolfcut';
      if(!measured) r.length=rear?(wolf?0.35:0.30):side?(wolf?0.14:0.22):r.length;
      if(rear) r.layerDepth=canonical.distributions.irisV1.layerShares[1];
      if(side&&wolf) r.lift=Math.min(1,r.lift+0.13);
      design.animation.profile='long';
    }
    if(!measured && family==='shortLayered') r.length*=0.72;
    if(!measured && family==='asymmetric' && r.id==='leftSide') r.length*=1.35;
    const locks=design.locks.filter(l=>l.regionId===r.id);
    const secondaryShare=(long?canonical.distributions.irisV1:canonical.distributions.eclipseV2).layerShares[2];
    // Preserve the reference endpoints, lock count and peak width. Blend only
    // the internal profile with the measured source taper.
    locks.forEach((lock,index)=>{
      const peak=Math.max(...lock.crossSection.knots.map(k=>k.w));
      for(const k of lock.crossSection.knots){
        if(k.t===1 || k.w===peak) continue;
        const u=k.t*4,j=Math.floor(u);
        const taper=source.taper[j]!*(1-u+j)+source.taper[j+1]!*(u-j);
        const factor=0.75+0.25*peak*taper/k.w;
        k.w=Math.min(0.09,k.w*factor);
        k.d=Math.min(0.06,k.d*Math.sqrt(factor));
      }
      if(Math.floor((index+1)*secondaryShare)>Math.floor(index*secondaryShare)){
        lock.tier='secondary';
        lock.layerDepth=Math.max(0.1,lock.layerDepth*0.72);
      }
    });
  }
  for(const b of design.bundles){
    const source=select(b.id,b.mirror?'anya_low_twins':'hair_gaby_half_tied_v1');
    if(measured && b.kind!=='braid' && b.kind!=='bun'){
      for(const ring of b.envelope.slice(1,-1)){
        const taper=source.taper[Math.round(ring[0]*4)]!;
        ring[1]=Math.max(0.001,ring[1]*(0.85+0.15*taper));
      }
    }
  }
  return recipes;
}

/**
 * Deterministic Intelligent Hair Construction Planner (HCP V1).
 * Reuses existing universalHairPresets and produces a validated, declarative HairConstructionPlan
 * with explicit provenance, region/bundle ops, confidence, and zero executable code.
 */
export function planHairConstruction(
  observations: readonly ReferenceHairObservation[],
  options: {
    id?: string;
    label?: string;
    forceFamily?: HairstyleFamily;
    measured?: UniversalHairDesign;
    colors?: { root?: string; base?: string; tip?: string };
    seed?: number;
  } = {},
): HairConstructionPlan {
  const family = options.forceFamily ?? classifyFamily(observations);
  const design = structuredClone(options.measured??presetForFamily(family)());
  const firstColor = observations.find((o) => o.colors)?.colors;

  const baseColor = options.colors?.base ?? firstColor?.base ?? (family === 'windswept' ? '#2B2B2F' : design.material.baseColor);
  const rootColor = options.colors?.root ?? firstColor?.root ?? (family === 'windswept' ? '#1D1D21' : design.material.rootColor ?? '#1D1D21');
  const tipColor = options.colors?.tip ?? firstColor?.tip ?? (family === 'windswept' ? '#585861' : design.material.tipColor);

  design.id = options.id ?? `hcp_${family}_${Date.now().toString(36)}`;
  design.label = options.label ?? `Planned ${family}`;
  if (options.seed !== undefined) design.seed = options.seed;
  design.material.baseColor = baseColor;
  design.material.rootColor = rootColor;
  design.material.tipColor = tipColor;

  const frontObs = observations.find((o) => o.view === 'front') ?? observations[0];
  const crownLiftObs = observations.filter((o) => o.crownLiftRatio !== undefined);
  const avgCrownLift = crownLiftObs.length
    ? crownLiftObs.reduce((s, o) => s + o.crownLiftRatio!, 0) / crownLiftObs.length
    : family === 'windswept' ? 0.24 : 0.14;
  const sideSweepObs = observations.filter((o) => o.sideSweepRatio !== undefined);
  const avgSideSweep = sideSweepObs.length
    ? sideSweepObs.reduce((s, o) => s + o.sideSweepRatio!, 0) / sideSweepObs.length
    : family === 'windswept' ? 1.18 : 1.0;
  const backObs = observations.find((o) => o.view === 'back');
  const detectedCrown = frontObs?.crownOrigin ?? backObs?.crownOrigin;

  const crownOrigin = detectedCrown
    ? {
        azDeg: Math.max(-40, Math.min(40, detectedCrown.azDeg)),
        elDeg: Math.max(55, Math.min(88, detectedCrown.elDeg)),
      }
    : family === 'halfTied'
      ? { azDeg: 180, elDeg: 68 }
      : family === 'windswept'
        ? { azDeg: -12, elDeg: 82 }
        : family === 'shortSpiky'
          ? { azDeg: 180, elDeg: 76 }
          : { azDeg: 0, elDeg: 80 };

  const partingOffset = observations.find((o) => o.partingOffset !== undefined)?.partingOffset ?? (family === 'windswept' ? 0.18 : 0);
  const partingWidth = frontObs?.partingWidth;
  const avgLen = observations.reduce((s, o) => s + (o.relativeLength ?? 1.25), 0) / Math.max(1, observations.length);
  const napeTips = backObs?.napeTipCount ?? frontObs?.napeTipCount ?? (family === 'windswept' ? 5 : 3);

  // Separate styling from gravity: lift/sweep from flow analysis guide regional parameters directly
  for (const r of design.regions) {
    if (r.id === 'leftSide' || r.id === 'rightSide') {
      r.lift = Math.max(0.06, Math.min(0.65, r.lift + (avgSideSweep - 1.0) * 0.25));
      r.gravity = Math.max(0.28, Math.min(0.92, r.gravity - (avgSideSweep - 1.0) * 0.18));
    } else if (r.id === 'frontFringe' && partingWidth !== undefined) {
      r.width = Math.max(0.012, Math.min(0.032, r.width * (partingWidth < 0.12 ? 0.88 : 1.0)));
    } else if (r.id === 'upperRear') {
      r.lift = Math.max(0.05, Math.min(0.55, r.lift + avgCrownLift * 0.35));
      r.density = Math.max(0.7, Math.min(1.6, napeTips >= 4 ? Math.max(r.density, 1.15) : r.density));
    }
  }

  if(options.measured && observations.length===1 && frontObs?.view==='front') inferLayers(design,frontObs,family);
  const recipes=applyProfiles(design,family,!!options.measured,!!frontObs?.cropped);
  const ops: HairConstructionOp[] = [
    { op: 'defineHairline', params: { kind: design.hairline.kind, elevationOffsetDeg: design.hairline.elevationOffsetDeg } },
    { op: 'establishScalpCoverage', params: { offsetM: design.scalpCapOffset } },
  ];
  for (const r of design.regions) {
    ops.push({
      op: 'placeRegion',
      regionId: r.id,
      params: { locks:design.locks.filter(l=>l.regionId===r.id).length, layerDepth:r.layerDepth, thickness:r.thickness, length: r.length, width: r.width, density: r.density, gravity: r.gravity, lift: r.lift },
    });
  }
  for (const b of design.bundles) {
    ops.push({
      op: 'constructBundle',
      params: { id: b.id, kind: b.kind, elDeg: b.attachment.elDeg, centerlinePoints: b.centerline.length },
    });
  }
  ops.push({ op: 'applyColorGradient', params: { root: rootColor, base: baseColor, tip: tipColor } });
  ops.push({ op: 'validateCoverage', params: { minRatio: 0.72 } });

  const views = observations.map((o) => o.view);
  const hasBack = views.includes('back');
  const density: 'low' | 'moderate' | 'high' =
    family === 'halfTied' ? 'low' : family === 'wolfcut' || family === 'shortSpiky' ? 'high' : 'moderate';

  return {
    schemaVersion: 1,
    id: design.id,
    label: design.label ?? family,
    family,
    canonicalSources: {
      structure: canonical.sources.structure,
      artistic: frontObs?.cropped ? canonical.sources.layerReference : canonical.sources.artistic,
    },
    identity: {
      crownOrigin,
      partingOffset,
      density,
      relativeLength: avgLen,
      silhouette: family,
    },
    material: {
      rootColor,
      baseColor,
      tipColor,
      shade: design.material.shade,
      glintIntensity: family === 'wolfcut' ? 0.65 : 0.35,
      roughness: 0.76,
      metallic: 0.0,
    },
    animationProfile: design.animation.profile,
    recipes,
    observations:observations.map(o=>({
      view:o.view,panel:o.panel,shape:o.shape,cropped:o.cropped,recognized:o.recognized,goggles:o.goggles,ambiguousTie:o.ambiguousTie,tieLocation:o.tieLocation,crownOrigin:o.crownOrigin,onHead:o.onHead,source:o.source,confidence:o.confidence,outline:o.silhouettePoints??[],mask:encodeMask(o.mask96),
      measurements:Object.fromEntries(Object.entries(o).filter(([,v])=>typeof v==='number'&&Number.isFinite(v))) as Record<string,number>,
    })),
    operations: ops,
    blueprint: design,
    evidence: {
      sourceViews: views,
      observedFeatures: [
        `Classified family: ${family}`,
        `Palette: ${rootColor} -> ${baseColor} -> ${tipColor}`,
        `Reference views: ${views.length}`,
      ],
      inferredFeatures: ['Hidden roots and internal layers',...(!hasBack?['Rear nape layering']:[])],
      confidence: Math.min(0.92, 0.35 + views.length * 0.09, observations.reduce((s,v)=>s+v.confidence,0)/Math.max(1,views.length)),
      ambiguities: hasBack ? [] : ['Missing rear reference view'],
    },
  };
}

/** Executes a validated HairConstructionPlan through Morphora's existing Universal Hair Engine. */
export function executeHairConstructionPlan(
  plan: HairConstructionPlan,
  field: HairField,
): UniversalHairBuild {
  const check = validateHairConstructionPlan(plan);
  if (!check.valid) {
    throw new Error(`Invalid HairConstructionPlan: ${check.errors.join('; ')}`);
  }
  return buildUniversalHair(plan.blueprint, field);
}

/** Serializes a construction plan for external editing / vision-model import. */
export function exportHairBlueprint(plan: HairConstructionPlan): string {
  return JSON.stringify(plan, null, 2);
}

/** Parses and validates an externally supplied HairConstructionPlan JSON string. */
export function importHairBlueprint(json: string): HairConstructionPlan {
  const parsed = JSON.parse(json) as HairConstructionPlan;
  const check = validateHairConstructionPlan(parsed);
  if (!check.valid) {
    throw new Error(`Invalid imported HairConstructionPlan: ${check.errors.join('; ')}`);
  }
  parsed.blueprint=universalHairDesignSchema.parse(parsed.blueprint);
  if(parsed.observations?.length) parsed.blueprint.construction=constructionSchema.parse(parsed);
  return parsed;
}

export interface RefinementIterationRecord {
  iteration: number;
  coverageRatio: number;
  heightErrorM: number;
  widthErrorM: number;
  crownHeightErrorM: number;
  directionErrorDeg: number;
  partingError: number;
  napeError: number;
  totalError: number;
  triangles: number;
  action: string;
}

export interface RefinementResult {
  bestPlan: HairConstructionPlan;
  bestBuild: UniversalHairBuild;
  history: RefinementIterationRecord[];
  improved: boolean;
  iterations: number;
}

/**
 * Fully local numerical render-and-refine optimizer (zero external APIs, zero cloud uploads).
 * Iteratively evaluates candidate blueprints on the real HairField, measures independent structural
 * errors (silhouette height/width, crown lift, directional sweep, parting width, nape layering,
 * coverage), applies bounded regional parameter updates, rejects invalid candidates, and retains
 * the lowest-error valid blueprint.
 */
export function refineHairConstructionPlan(
  initialPlan: HairConstructionPlan,
  field: HairField,
  target: {
    relativeLength?: number;
    widthRatio?: number;
    minCoverage?: number;
    crownLiftRatio?: number;
    dominantFlowDeg?: number;
    partingWidth?: number;
    napeTipCount?: number;
  } = {},
  options: { maxIterations?: number; maxTriangles?: number } = {},
): RefinementResult {
  const maxIter = Math.max(1, Math.min(10, options.maxIterations ?? 5));
  const maxTris = options.maxTriangles ?? 28000;
  const minCov = target.minCoverage ?? 0.80;
  const headH = Math.max(0.14, field.radius({ x: 0, y: 1, z: 0 } as never) * 2);
  const headW = Math.max(0.12, field.radius({ x: 1, y: 0, z: 0 } as never) * 2);
  const targetH = (target.relativeLength ?? initialPlan.identity.relativeLength ?? 1.25) * headH;
  const targetW = (target.widthRatio ?? 1.35) * headW;
  const targetCrownLift = target.crownLiftRatio ?? 0.22;
  const targetPartW = target.partingWidth ?? 0.08;
  const targetNape = target.napeTipCount ?? 5;

  const scoreBuild = (p: HairConstructionPlan, b: UniversalHairBuild) => {
    b.geometry.computeBoundingBox();
    const bb = b.geometry.boundingBox!;
    const h = bb.max.y - bb.min.y;
    const w = bb.max.x - bb.min.x;
    const heightErrorM = Math.abs(h - targetH);
    const widthErrorM = Math.abs(w - targetW);
    const crownRegion = p.blueprint.regions.find((r) => r.id === 'upperRear' || r.id === 'crown');
    const actualCrownLift = crownRegion ? crownRegion.lift : 0.14;
    const crownHeightErrorM = Math.abs(actualCrownLift - targetCrownLift) * headH * 0.6;
    const sideRegion = p.blueprint.regions.find((r) => r.id === 'leftSide' || r.id === 'rightSide');
    const inferredFlowDeg = sideRegion ? Math.max(15, Math.min(89, 88 - sideRegion.lift * 95)) : 80;
    const directionErrorDeg = target.dominantFlowDeg !== undefined
      ? Math.abs(Math.abs(inferredFlowDeg) - Math.abs(target.dominantFlowDeg))
      : 0;
    const frontRegion = p.blueprint.regions.find((r) => r.id === 'frontFringe');
    const actualPartW = frontRegion ? Math.min(0.3, frontRegion.width * 4.2) : 0.1;
    const partingError = Math.abs(actualPartW - targetPartW);
    const napeDensity = crownRegion ? crownRegion.density : 1.0;
    const expectedNapeDensity = Math.max(0.7, Math.min(1.6, 0.75 + targetNape * 0.09));
    const napeError = Math.abs(napeDensity - expectedNapeDensity) * 0.05;
    const covPenalty = Math.max(0, minCov - b.coverageRatio) * 0.6;
    const triPenalty = b.triangles > maxTris ? (b.triangles - maxTris) * 1e-5 : 0;
    return {
      coverageRatio: b.coverageRatio,
      heightErrorM,
      widthErrorM,
      crownHeightErrorM,
      directionErrorDeg,
      partingError,
      napeError,
      totalError:
        heightErrorM +
        widthErrorM * 0.75 +
        crownHeightErrorM * 0.6 +
        directionErrorDeg * 0.001 +
        partingError * 0.15 +
        napeError +
        covPenalty +
        triPenalty,
      measuredH: h,
      measuredW: w,
      actualCrownLift,
      actualPartW,
      napeDensity,
      expectedNapeDensity,
    };
  };

  let bestPlan = structuredClone(initialPlan);
  let bestBuild = executeHairConstructionPlan(bestPlan, field);
  let bestScore = scoreBuild(bestPlan, bestBuild);
  const initialError = bestScore.totalError;
  const history: RefinementIterationRecord[] = [{
    iteration: 0,
    coverageRatio: bestScore.coverageRatio,
    heightErrorM: +bestScore.heightErrorM.toFixed(4),
    widthErrorM: +bestScore.widthErrorM.toFixed(4),
    crownHeightErrorM: +bestScore.crownHeightErrorM.toFixed(4),
    directionErrorDeg: +bestScore.directionErrorDeg.toFixed(1),
    partingError: +bestScore.partingError.toFixed(4),
    napeError: +bestScore.napeError.toFixed(4),
    totalError: +bestScore.totalError.toFixed(4),
    triangles: bestBuild.triangles,
    action: 'initial',
  }];

  let current = structuredClone(bestPlan);
  for (let it = 1; it <= maxIter; it++) {
    const candidate = structuredClone(current);
    const actions: string[] = [];

    if (bestScore.coverageRatio < minCov) {
      for (const r of candidate.blueprint.regions) r.density = Math.min(2.0, r.density * 1.12);
      actions.push('density+12%');
    }
    if (bestScore.measuredH < targetH - 0.012) {
      for (const r of candidate.blueprint.regions) r.length = Math.min(0.65, r.length * 1.10);
      actions.push('length+10%');
    } else if (bestScore.measuredH > targetH + 0.018) {
      for (const r of candidate.blueprint.regions) r.length = Math.max(0.05, r.length * 0.90);
      actions.push('length-10%');
    }
    if (bestScore.measuredW < targetW - 0.012) {
      for (const r of candidate.blueprint.regions) {
        if (r.id === 'leftSide' || r.id === 'rightSide') r.lift = Math.min(0.85, r.lift + 0.07);
        else r.lift = Math.min(0.75, r.lift + 0.04);
      }
      actions.push('sideLift+0.07');
    } else if (bestScore.measuredW > targetW + 0.018) {
      for (const r of candidate.blueprint.regions) r.lift = Math.max(0.02, r.lift - 0.07);
      actions.push('lift-0.07');
    }
    if (bestScore.actualPartW > targetPartW + 0.02) {
      const fr = candidate.blueprint.regions.find((r) => r.id === 'frontFringe');
      if (fr) { fr.width = Math.max(0.010, fr.width * 0.90); actions.push('bangWidth-10%'); }
    }
    if (bestScore.napeDensity < bestScore.expectedNapeDensity - 0.08) {
      const rr = candidate.blueprint.regions.find((r) => r.id === 'upperRear');
      if (rr) { rr.density = Math.min(1.8, rr.density + 0.12); actions.push('rearLayering+0.12'); }
    }

    if (actions.length === 0) break;
    const check = validateHairConstructionPlan(candidate);
    if (!check.valid) break;

    const candBuild = executeHairConstructionPlan(candidate, field);
    const candScore = scoreBuild(candidate, candBuild);
    const actionLabel = actions.join(', ');
    history.push({
      iteration: it,
      coverageRatio: candScore.coverageRatio,
      heightErrorM: +candScore.heightErrorM.toFixed(4),
      widthErrorM: +candScore.widthErrorM.toFixed(4),
      crownHeightErrorM: +candScore.crownHeightErrorM.toFixed(4),
      directionErrorDeg: +candScore.directionErrorDeg.toFixed(1),
      partingError: +candScore.partingError.toFixed(4),
      napeError: +candScore.napeError.toFixed(4),
      totalError: +candScore.totalError.toFixed(4),
      triangles: candBuild.triangles,
      action: actionLabel,
    });
    current = candidate;
    if (candScore.totalError < bestScore.totalError) {
      bestBuild.geometry.dispose();
      bestPlan = candidate;
      bestBuild = candBuild;
      bestScore = candScore;
    } else {
      candBuild.geometry.dispose();
    }
  }

  return {
    bestPlan,
    bestBuild,
    history,
    improved: bestScore.totalError < initialError - 1e-4,
    iterations: history.length - 1,
  };
}

/** Restore a plan from a saved or edited blueprint without regenerating locks. */
export function planForDesign(blueprint:UniversalHairDesign):HairConstructionPlan {
  const meta=blueprint.construction;
  if(!meta) throw new Error('Missing hair construction metadata');
  const m=blueprint.material;
  return {...meta,id:blueprint.id,label:blueprint.label??meta.family,blueprint,animationProfile:blueprint.animation.profile,
    material:{baseColor:m.baseColor,rootColor:m.rootColor??m.baseColor,tipColor:m.tipColor,shade:m.shade,
      glintIntensity:meta.family==='wolfcut'?0.65:0.35,roughness:0.76,metallic:0}};
}

export function executeDesign(design:UniversalHairDesign,field:HairField){
  return design.construction?executeHairConstructionPlan(planForDesign(design),field):buildUniversalHair(design,field);
}

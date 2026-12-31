// Run against the construction plan downloaded after Apply, not a preset.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function auditCrop({blueprint:d,observations}) {
  if (!d.cropFit) return {status:'not applicable'}
  const failures=[]
  const front=observations.find(o=>o.view==='front')
  const observed=front?.shape?.skinBoundary
  if(!front?.cropped || !observed || d.hairline.kind!==d.referenceLine?.kind) failures.push('Missing trace or changed boundary')
  const expected=28+[24,19,13,6].reduce((sum,n)=>sum+Math.round(n*Math.min(1,.72+(front?.shape?.jagged??1)*6)),0)
  if(d.locks.length!==expected || d.cropFit.sourceCount>expected) failures.push('Unexpected layer density')
  const boundary=d.comparison?.candidates.find(c=>c.name===d.comparison.selected)?.boundary
  for(const [key,max] of Object.entries({forehead:.05,leftTemple:.15,rightTemple:.15})) {
    if(!(boundary?.[key]<=max)) failures.push('Check '+key)
  }
  const rows=d.locks.map(l=>{
    const p=l.controlPoints, root=p[0],end=p.at(-1)
    const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
    const length=p.slice(1).reduce((s,v,i)=>s+distance(p[i],v),0)
    const bend=length/distance(root,end)-1
    const width=2*Math.max(...l.crossSection.knots.map(k=>k.w))
    const depth=2*Math.max(...l.crossSection.knots.map(k=>k.d))
    const delta=end.map((v,i)=>v-root[i])
    const side=/Side/.test(l.regionId)
    if(!l.root||Math.abs(l.root.clearance)>.003||bend>.09||length>(side?.038:.055)||
       width/length<.23||width/length>.83||depth/width<.32||depth/width>.78||
       (side&&delta[1]<-.018)||(l.regionId==='frontFringe'&&delta[1]<-.019)||
       (l.regionId==='crown'&&Math.abs(delta[0])>.85*length)) failures.push(l.id)
    return {id:l.id,length,bend,width,depth,delta}
  })
  if(d.material.highlightIntensity>.1||d.material.outlineThickness>1) failures.push('Excessive glint or outline setting')
  return {status:failures.length?'failed':'visual review required',failures,boundary,rows}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=auditCrop(JSON.parse(readFileSync(process.argv[2],'utf8')))
  console.log(JSON.stringify(result,null,2))
  if(result.failures?.length)process.exitCode=1
}

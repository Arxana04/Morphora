import type { Frame } from '../standardized-renderer/index.ts'
import { issue, sha, type Category } from '../shared-types/index.ts'
import type { Report } from '../report-generator/index.ts'
import policy from '../../standards/visual.standard.json'
export const version = policy.version
export type RequestData = { assetHash: string; category: Category; preset: string; frames: Frame[] }
export type ViewMetrics = {
  view: string
  prompt: string
  width: number
  height: number
  fineDetail: number
  geometryDetail: number
  toneRange: number
  silhouetteFill: number
  brightPixels: number
  visiblePixels: number
}
export type Analysis = {
  assetHash: string
  category: Category
  preset: string
  pipeline: string
  models: string[]
  hashes: string[]
  views: ViewMetrics[]
  prompts: Record<string, string>
  distinctView: string
  detailView: string
  calibration: {
    state: string
    suggestion?: string
    nearest?: Record<string, string>
    holdout?: { balancedAccuracy: number }
  }
}
export const fileName = (f: Frame) => 'Isolated-' + f.mode + '-' + f.view.replaceAll(' ', '-') + '.png'
export function requestData(r: Report, frames: Frame[]): RequestData {
  if (r.profile?.id === 'morphora-anime-v2' || r.checks.some(c => c.ruleId.startsWith('visual.anime-v2.')))
    throw Error('Soft-shaded examples cannot calibrate an Anime V2 review.')
  const preset = r.renders[0]?.reference
  if (
    r.technicalOutcome !== 'PASS_TECHNICAL' ||
    !preset ||
    !Object.hasOwn(r.references, preset) ||
    r.renders.length !== 12 ||
    frames.length !== 12 ||
    frames.some(
      (f, i) =>
        r.renders[i].view !== f.view ||
        r.renders[i].mode !== f.mode ||
        r.renders[i].reference !== preset ||
        r.renders[i].assetHash !== r.assetHash,
    )
  )
    throw Error('Style analysis requires twelve matching views.')
  return { assetHash: r.assetHash, category: r.category, preset, frames }
}
export const pendingStyle = () => [
  issue(
    'visual.features',
    'skipped',
    'Run style analysis to inspect the isolated asset.',
    undefined,
    undefined,
    undefined,
    'info',
  ),
  issue(
    'visual.classifier',
    'skipped',
    'A category model requires human-reviewed examples.',
    undefined,
    undefined,
    undefined,
    'info',
  ),
]
export function clearStyle(r: Report) {
  const pending = pendingStyle()
  r.checks = r.checks.map((c) => pending.find((x) => x.ruleId === c.ruleId) ?? c)
}
export function unavailable(r: Report, reason: string) {
  clearStyle(r)
  r.checks = r.checks.map((c) =>
    c.ruleId === 'visual.features'
      ? issue(
          'visual.features',
          'skipped',
          reason,
          undefined,
          undefined,
          'Check local model setup and the isolated render coverage.',
          'warning',
        )
      : c,
  )
}
export async function attachStyle(r: Report, frames: Frame[], result: Analysis) {
  const request = requestData(r, frames)
  const hashes = await Promise.all(
    frames.map((f) => sha(Uint8Array.from(atob(f.data.split(',')[1]), (x) => x.charCodeAt(0)))),
  )
  if (
    result.assetHash !== r.assetHash ||
    result.category !== r.category ||
    request.preset !== result.preset ||
    result.hashes?.length !== 12 ||
    hashes.some((h, i) => h !== result.hashes[i]) ||
    result.views?.length !== 6 ||
    result.views.some((v, i) => v.view !== frames[i].view)
  )
    throw Error('Style results do not match the current evidence.')
  const { calibration, ...features } = result
  const view = issue(
    'visual.features',
    'pass',
    'CLIP, DINOv2 and pixel measurements on six isolated view pairs',
    features,
    undefined,
    undefined,
    'info',
    result.preset,
  )
  view.evidence = frames.map(fileName)
  const ready = calibration.state === 'calibrated'
  const model = issue(
    'visual.classifier',
    ready ? 'review_required' : 'skipped',
    ready
      ? 'Advisory result · ' + calibration.suggestion
      : calibration.state === 'known example'
        ? 'This asset appears in the calibration corpus.'
        : 'No usable calibrated model for ' + r.category + '.',
    calibration,
    undefined,
    'Review the production and neutral views with the category rubric.',
    'info',
    result.preset,
  )
  r.checks = r.checks.map((c) =>
    c.ruleId === 'visual.features' ? view : c.ruleId === 'visual.classifier' ? model : c,
  )
}

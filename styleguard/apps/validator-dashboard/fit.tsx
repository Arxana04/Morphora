import type { ValidationIssue } from '../../packages/shared-types/index.ts'
import type { Point } from '../../packages/anatomy-validator/spatial.ts'
import type { ContactEvidence } from '../../packages/compatibility-validator/contacts.ts'
import type { FitGuides } from '../../packages/standardized-renderer/index.ts'

export function fitChecks(checks: ValidationIssue[], id: string) {
  return checks.filter(
    (x) =>
      ['compatibility', 'anatomy'].includes(x.category) &&
      (x.affectedObject === id ||
        (x.measuredValue as { preset?: string })?.preset === id ||
        x.measuredValue === id),
  )
}
export function fitData(checks: ValidationIssue[]) {
  const contacts = checks
    .filter(
      (x) =>
        ['compatibility.surface', 'compatibility.self', 'compatibility.layer'].includes(x.ruleId) &&
        x.status !== 'skipped',
    )
    .map((x) => x.measuredValue as ContactEvidence)
    .filter((d) => d?.samples)
  const guides: FitGuides = {
    points: [],
    contacts: contacts.flatMap((c) => c.samples.map((s) => s.positionMm)),
    segments: [],
  }
  for (const x of checks) {
    const data = x.measuredValue as {
      positionMm?: Point
      targetMm?: Point
      targetsMm?: Point[]
      rims?: { positionMm: Point; targetMm?: Point }[]
      anchors?: { targetMm: Point; positionMm?: Point }[]
      nearest?: { positionMm: Point; pointMm: Point }
    }
    if (!data) continue
    const evidence = x.measuredValue as {
      markers?: { positionMm: Point }[]
      crossings?: ContactEvidence
    }
    for (const marker of evidence.markers ?? []) guides.points.push(marker.positionMm)
    for (const marker of evidence.crossings?.samples ?? []) guides.contacts.push(marker.positionMm)
    if (x.ruleId === 'anatomy.reference') {
      const m = x.measuredValue as {
        head: Point
        hips: Point
        neck: Point
        chest: Point
        eyeSurface: (Point | null)[]
      }
      guides.points.push(m.head, m.hips, m.neck, m.chest, ...m.eyeSurface.filter((v): v is Point => !!v))
    }
    for (const a of data.anchors ?? []) {
      guides.points.push(a.targetMm)
      if (a.positionMm) guides.segments.push(a.positionMm, a.targetMm)
    }
    for (const rim of data.rims ?? []) {
      guides.points.push(rim.positionMm)
      if (rim.targetMm) guides.segments.push(rim.positionMm, rim.targetMm)
    }
    if (data.targetMm) guides.points.push(data.targetMm)
    if (data.targetsMm) guides.points.push(...data.targetsMm)
    if (data.positionMm && data.targetMm) guides.segments.push(data.positionMm, data.targetMm)
    if (data.nearest?.pointMm) {
      guides.points.push(data.nearest.pointMm)
      guides.segments.push(data.nearest.pointMm, data.nearest.positionMm)
    }
    if (x.ruleId.endsWith('-intrusion') && data.positionMm) guides.contacts.push(data.positionMm)
  }
  return {
    guides,
    pairs: contacts.reduce((n, c) => n + c.pairs, 0),
    scanned: contacts.length > 0,
    partial: contacts.some((c) => !c.complete),
  }
}
export function FitSummary({ checks }: { checks: ValidationIssue[] }) {
  const rows = checks.flatMap((x) => {
    const d = x.measuredValue as any
    if (!d) return []
    if (x.ruleId === 'compatibility.fitting')
      return [
        ['Modeled crossings', d.crossings.pairs],
        ['Sampled depth', d.depthMm === null ? 'Unknown' : d.depthMm + ' mm'],
        ['Estimated area', d.estimatedAreaMm2 === null ? 'Unknown' : d.estimatedAreaMm2 + ' mm²'],
      ]
    if (x.ruleId === 'anatomy.fitting-reference')
      return [['Fitting mesh', d.audit.closed ? 'Closed · modeled' : 'Incomplete']]
    if (x.ruleId === 'anatomy.folds' && d.count != null) return [['Crease edges', d.count]]
    if (x.ruleId === 'anatomy.axilla') return [['Armhole triangles', d.axilla]]
    if (x.ruleId === 'anatomy.sleeves')
      return d.data.map((arm: any) => [
        arm.side + ' cuff tilt',
        arm.tiltDeg != null ? arm.tiltDeg + '°' : 'Unknown',
      ])
    if (x.ruleId === 'anatomy.shoulder-slope')
      return d.stations.map((s: any) => [
        s.side + ' shoulder slope',
        s.clothSlope != null ? s.clothSlope + '°' : 'Unknown',
      ])
    if (d.samples)
      return [
        [
          x.ruleId === 'compatibility.self'
            ? 'Self contacts'
            : x.ruleId === 'compatibility.layer'
              ? 'Shorts contacts'
              : 'Skin contacts',
          d.pairs + (d.complete ? '' : '+'),
        ],
        ...Object.entries(d.regions).map(([k, v]) => ['↳ ' + k, v as number]),
      ]
    if (d.widthMm && d.depthMm)
      return [
        [
          x.ruleId.endsWith('spine')
            ? 'Waist section'
            : x.ruleId.endsWith('hips')
              ? 'Hip section'
              : 'Chest section',
          d.widthMm + ' × ' + d.depthMm + ' mm',
        ],
      ]
    if (d.rims)
      return [
        ['Open rims', d.count],
        ...d.rims
          .filter((r: any) => r.type.endsWith(' sleeve'))
          .map((r: any) => [
            r.type + ' rim',
            r.perimeterMm + ' mm · ' + (r.tiltDeg == null ? 'unknown tilt' : r.tiltDeg + '°'),
          ]),
        ...d.rims
          .filter((r: any) => r.skinOffsetMm != null)
          .map((r: any) => [r.type + ' offset', r.skinOffsetMm + ' mm']),
      ]
    if (d.anchors)
      return [['Joint gaps · L / R', d.anchors.map((a: any) => a.gapMm ?? '—').join(' / ') + ' mm']]
    if (d.nearest)
      return [[x.ruleId === 'anatomy.scalp' ? 'Scalp gap' : 'Hairline gap', d.nearest.gapMm + ' mm']]
    if (d.groundGapMm != null) return [[d.side + ' ground offset', d.groundGapMm + ' mm']]
    if (d.gapMm != null) return [[x.message, d.gapMm + ' mm']]
    if (d.deep != null)
      return [[x.ruleId.includes('neck') ? 'Deep neck samples' : 'Deep head samples', d.deep]]
    return []
  })
  return (
    <div className="fit-summary">
      {rows.map(([key, value], i) => (
        <div className="metric" key={key + i}>
          {key}
          <b>{value}</b>
        </div>
      ))}
      {checks
        .filter((x) => x.ruleId === 'anatomy.coverage')
        .map((x) => (
          <small className="Warnings" key={x.ruleId + x.message}>
            {x.message}
          </small>
        ))}
    </div>
  )
}

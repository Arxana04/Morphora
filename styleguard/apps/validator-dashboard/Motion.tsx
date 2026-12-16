import { useState } from 'react'
import { flags, type Run } from '../../packages/physics-validator/motion.ts'
import type { ValidationIssue } from '../../packages/shared-types/index.ts'

export function Motion({
  checks,
  show,
}: {
  checks: ValidationIssue[]
  show: (run?: Run, i?: number) => void
}) {
  const [clip, setClip] = useState(-1),
    [index, setIndex] = useState(0)
  const runs = checks.filter((x) => x.ruleId === 'physics.clip').map((x) => x.measuredValue as Run)
  const run = runs[clip],
    frame = run?.frames[index]
  const jump = (i: number) => {
    setIndex(i)
    show(run, i)
  }
  if (!runs.length) return null
  return (
    <div className="motion">
      <label>
        Motion test
        <select
          aria-label="Motion clip"
          value={clip}
          onChange={(e) => {
            const n = Number(e.target.value),
              r = runs[n]
            const first = Math.max(0, r?.frames.findIndex((f) => flags(f).length) ?? 0)
            setClip(n)
            setIndex(first)
            show(r, first)
          }}
        >
          <option value={-1}>Neutral pose</option>
          {runs.map((r, i) => (
            <option key={r.name} value={i}>
              {r.name.replaceAll('_', ' ')} · {r.frames.filter((f) => flags(f).length).length} flagged
            </option>
          ))}
        </select>
      </label>
      {frame && (
        <>
          <div className="metric">
            <small>
              {run.source === 'scripted' ? 'Scripted pose' : 'Source clip'} · {frame.time.toFixed(3)} s
            </small>
            <b>
              Frame {index + 1} / {run.frames.length}
            </b>
          </div>
          <div className="timeline">
            {run.frames.map((f, i) => (
              <button
                key={i}
                title={flags(f).join(', ') || 'No flags'}
                aria-label={'Motion sample ' + (i + 1)}
                aria-pressed={i === index}
                className={flags(f).length ? 'flagged' : ''}
                onClick={() => jump(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <small>
            Amber frames need review. Red marks indicate contact. Mint marks show peak stretch.
          </small>
          <div className="fit-summary">
            {Object.entries({
              'Skin pairs': frame.skin,
              'Modeled pairs': frame.modeled,
              'Peak region': frame.worstTriangle?.region,
              ...Object.fromEntries(
                Object.entries(frame.strain ?? {})
                  .filter(([k]) => k.endsWith('armpit'))
                  .map(([k, v]) => [k + ' · min to max', v.minimum + '–' + v.peak + '×']),
              ),
              'Shorts pairs': frame.layer,
              'Self pairs': frame.self,
              'Peak edge ratio': frame.maxStretch + '×',
              'Stretched triangles': frame.stretched,
              'Collapsed triangles': frame.collapsed,
              'Attachment drift': frame.driftMm + ' mm',
              'Deep hair samples': frame.deepHair?.deep,
              'Hair displacement':
                frame.hairDisplacementMm == null ? undefined : frame.hairDisplacementMm + ' mm',
              'Spring step': frame.springDegrees == null ? undefined : frame.springDegrees + '°',
            }).map(([name, value]) =>
              value == null ? null : (
                <div key={name} className="metric">
                  {name}
                  <b>{value}</b>
                </div>
              ),
            )}
            {Object.keys(frame.regions).length > 0 && (
              <small className="Warnings">
                Contact regions · {Object.keys(frame.regions).join(', ')}
              </small>
            )}
            {!frame.complete && (
              <small className="Warnings">Incomplete scan. Counts are lower bounds.</small>
            )}
          </div>
        </>
      )}
      <small>
        {runs.reduce((n, r) => n + r.frames.length, 0)} samples on this preset ·{' '}
        {runs.filter((r) => r.frames.some((f) => flags(f).length)).length} motions flagged
      </small>
      {checks
        .filter((x) => x.ruleId === 'anatomy.coverage')
        .map((x) => (
          <small className="Warnings" key={x.ruleId}>
            {x.message}
          </small>
        ))}
    </div>
  )
}

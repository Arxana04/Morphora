import { useState, type FormEvent } from 'react'
import { Download } from 'lucide-react'
import { type Analysis } from '../../packages/visual-style-validator/analysis.ts'
import type { Frame, views } from '../../packages/standardized-renderer/index.ts'

type View = keyof typeof views
export function StyleReview({
  result,
  frames,
  view,
  focus,
  contributor,
}: {
  result: Analysis
  frames: Frame[]
  view: View
  focus: (v: View) => void
  contributor: string
}) {
  const [saved, setSaved] = useState(false)
  const active = result.views.find((v) => v.view === view)!
  const model = result.calibration
  const detail = result.views.find((v) => v.view === result.detailView)!
  const prompts = Object.keys(result.prompts)
    .map((label) => ({ label, total: result.views.filter((v) => v.prompt === label).length }))
    .filter((p) => p.total)
    .sort((a, b) => b.total - a.total)
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    const record = {
      ...values,
      assetHash: result.assetHash,
      category: result.category,
      pipeline: result.pipeline,
      preset: result.preset,
      hashes: result.hashes,
      frames,
      contributor,
      view,
    }
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(new Blob([JSON.stringify(record)], { type: 'application/json' }))
    anchor.download = result.category + '-' + result.assetHash.slice(0, 12) + '.review.json'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1500)
    setSaved(true)
  }
  return (
    <div className="style-review">
      <div className="style-state">
        <b>
          {model.state === 'calibrated' ? 'Advisory · ' + model.suggestion : 'Human review required'}
        </b>
        <small>
          {model.state === 'calibrated'
            ? 'Held-out balanced accuracy ' + (model.holdout!.balancedAccuracy * 100).toFixed(1) + '%'
            : model.state === 'known example'
              ? 'This design already appears in the reference set.'
              : 'No calibrated classifier for ' + result.category + '. Prompt matches are exploratory.'}
        </small>
      </div>
      <h4>CLIP · nearest text by view</h4>
      <div className="style-views">
        {result.views.map((row, i) => (
          <button
            key={row.view}
            aria-label={'Inspect ' + row.view}
            aria-pressed={view === row.view}
            onClick={() => focus(row.view as View)}
            title={row.view + ' · ' + row.prompt}
          >
            <img src={frames[i].data} alt="" />
            <small>{['F', 'L', 'R', 'B', 'FL', 'FR'][i]}</small>
          </button>
        ))}
      </div>
      {prompts.map((p) => (
        <div className="style-count" key={p.label} title={result.prompts[p.label]}>
          {p.label}
          <span>
            <i style={{ width: (100 * p.total) / 6 + '%' }} />
          </span>
          <b>{p.total}/6</b>
        </div>
      ))}
      <h4>
        {view} · {active.prompt}
      </h4>
      <div className="style-pair">
        {frames
          .filter((f) => f.view === view)
          .map((f) => (
            <a key={f.mode} href={f.data} download={f.mode + '-' + view + '.png'}>
              <img alt={'Isolated ' + f.mode} src={f.data} />
              <small>{f.mode} ↓</small>
            </a>
          ))}
      </div>
      <div className="metric">
        Silhouette fill<b>{active.silhouetteFill}%</b>
      </div>
      <div className="metric">
        Fine detail · production<b>{active.fineDetail}%</b>
      </div>
      <div className="metric">
        Fine detail · geometry<b>{active.geometryDetail}%</b>
      </div>
      <div className="metric">
        Tonal range<b>{active.toneRange} / 255</b>
      </div>
      <small>
        Fill measures occupied area in the silhouette bounds. Fine detail counts sharp local tone changes
        inside the surface.
      </small>
      <p>
        DINOv2 finds the{' '}
        <button className="inline" onClick={() => focus(result.distinctView as View)}>
          {result.distinctView.toLowerCase()}
        </button>{' '}
        view most distinct. Check its outline against the other angles.{' '}
        {detail.fineDetail > detail.geometryDetail ? (
          <>
            The{' '}
            <button className="inline" onClick={() => focus(result.detailView as View)}>
              {result.detailView.toLowerCase()}
            </button>{' '}
            view has the largest increase in fine detail over neutral geometry.
          </>
        ) : (
          'No view adds fine detail over neutral geometry.'
        )}
      </p>
      <details>
        <summary>Record a human review</summary>
        <form onSubmit={save} onChange={() => setSaved(false)}>
          <small>
            Export a labeled example for maintainer curation. This does not approve the asset.
          </small>
          <label>
            Reviewer
            <input name="reviewer" required maxLength={100} pattern=".*\S.*" />
          </label>
          <label>
            Design family
            <input name="design" required maxLength={100} pattern=".*\S.*" />
          </label>
          <label>
            Style example
            <select name="label" required defaultValue="">
              <option disabled value="">
                Choose a label
              </option>
              <option value="approved">Consistent</option>
              <option value="rejected">Counterexample</option>
            </select>
          </label>
          <label>
            Data split
            <select name="split">
              <option value="train">Train</option>
              <option value="calibrate">Calibrate</option>
              <option value="test">Held-out test</option>
            </select>
          </label>
          <label>
            Observations · {view}
            <textarea name="rationale" required minLength={8} maxLength={1000} />
          </label>
          <button type="submit">
            <Download size={14} />
            {saved ? 'Download again' : 'Export review'}
          </button>
        </form>
      </details>
    </div>
  )
}

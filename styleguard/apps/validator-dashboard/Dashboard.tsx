import { version as validatorVersion } from '../../package.json'
import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Upload,
  Download,
  Layers,
  ScanLine,
  ShieldCheck,
  ChevronRight,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  MinusCircle,
  Eye,
  XCircle,
  FileJson,
  PersonStanding,
  Orbit,
  Focus,
  Activity,
  Palette,
} from 'lucide-react'
import {
  categories,
  maxBytes,
  issue,
  type Category,
  type ValidationIssue,
} from '../../packages/shared-types/index.ts'
import { render, attachEvidence, views, type Frame } from '../../packages/standardized-renderer/index.ts'
import { summarize, type Report } from '../../packages/report-generator/index.ts'
import { fitData, fitChecks, FitSummary } from './fit.tsx'
import { Motion } from './Motion.tsx'
import { StyleReview } from './StyleReview.tsx'
import {
  requestData,
  attachStyle,
  clearStyle,
  unavailable,
  type Analysis,
} from '../../packages/visual-style-validator/analysis.ts'
import './style.css'
type Source = { bytes: Uint8Array; filename: string; metadata: any; category: Category }
type View = keyof typeof views
type Viewer = Awaited<ReturnType<typeof render>>
const modes = ['Production', 'Geometry', 'Wireframe'] as const
const filters = ['All', 'Errors', 'Warnings', 'Review', 'Skipped'] as const
function group(x: ValidationIssue) {
  return x.status === 'pass'
    ? 'Passed'
    : x.status === 'review_required'
      ? 'Review'
      : x.status === 'skipped'
        ? 'Skipped'
        : x.severity === 'error'
          ? 'Errors'
          : 'Warnings'
}
const icons = {
  Passed: CheckCircle2,
  Review: Eye,
  Skipped: MinusCircle,
  Errors: XCircle,
  Warnings: AlertTriangle,
}
function download(name: string, url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}
function Row({ x, report }: { x: ValidationIssue; report: Report }) {
  const status = group(x),
    Icon = icons[status]
  return (
    <details>
      <summary>
        <Icon size={16} className={status} />
        <div>
          <b>{x.ruleId}</b>
          <small>
            {x.affectedObject ? x.affectedObject + ' · ' : ''}
            {x.message}
          </small>
        </div>
        <ChevronRight size={15} />
      </summary>
      <article>
        <strong className={status}>{status}</strong> · {x.message}
        {x.measuredValue !== undefined && (
          <>
            <h4>Measured</h4>
            <pre>{JSON.stringify(x.measuredValue, null, 2)}</pre>
          </>
        )}
        {x.expectedValue !== undefined && (
          <>
            <h4>{status === 'Review' ? 'Review rubric' : 'Expected'}</h4>
            <pre>{JSON.stringify(x.expectedValue, null, 2)}</pre>
          </>
        )}
        {x.status !== 'pass' && x.suggestedFix && <p>{x.suggestedFix}</p>}
        {x.instruction && <small>{x.instruction}</small>}
        {x.ruleId === 'file.khronos' && <pre>{JSON.stringify(report.khronos, null, 2)}</pre>}
      </article>
    </details>
  )
}
export function Dashboard() {
  const [input, setInput] = useState<Source>(),
    [animeV2, setAnimeV2] = useState(false),
    [category, setCategory] = useState<Category>('upper-clothing'),
    [report, setReport] = useState<Report>(),
    [progress, setProgress] = useState('Loading sample'),
    [error, setError] = useState(''),
    [filter, setFilter] = useState<string>('All'),
    [view, setView] = useState<View>('Front'),
    [mode, setMode] = useState<(typeof modes)[number]>('Production'),
    [rig, setRig] = useState(false),
    [base, setBase] = useState(true),
    [selected, setSelected] = useState(''),
    [analysis, setAnalysis] = useState<Analysis>(),
    [guides, setGuides] = useState(false),
    [frames, setFrames] = useState<Frame[]>([])
  const viewport = useRef<Viewer | null>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    references = useRef<Record<string, Uint8Array>>({}),
    seq = useRef(0),
    worker = useRef<Worker | null>(null)
  async function inspect(source: Source, motion = false, illustrated = animeV2) {
    const preferred = motion ? selected : ''
    const id = ++seq.current
    worker.current?.terminate()
    viewport.current?.dispose()
    viewport.current = null
    references.current = {}
    setAnalysis(undefined)
    setSelected('')
    setGuides(false)
    setInput(source)
    setCategory(source.category)
    setProgress('Checking file and geometry')
    setError('')
    setReport(undefined)
    setFrames([])
    setMode('Production')
    setFilter(motion ? 'physics' : 'All')
    setRig(false)
    setBase(true)
    setView('Front')
    const w = (worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }))
    const fail = (s: string) => {
      if (id === seq.current) {
        setProgress('')
        setError(s)
      }
    }
    const limit = setTimeout(
      () => {
        w.terminate()
        fail('Validation timed out.')
      },
      motion ? 240000 : 45000,
    )
    w.onerror = (e) => {
      clearTimeout(limit)
      fail(e.message || 'Worker failed to load.')
    }
    w.onmessage = async ({ data }) => {
      if (data.progress) {
        if (id === seq.current) setProgress(data.progress)
        return
      }
      w.terminate()
      clearTimeout(limit)
      if (id !== seq.current) return
      if (data.error) return fail(data.error)
      const r: Report = data.report
      references.current = data.references
      const initial = r.references[preferred] ? preferred : (Object.keys(r.references)[0] ?? '')
      setSelected(initial)
      setReport(r)
      if (r.technicalOutcome === 'PASS_TECHNICAL') await preview(source, r, initial, id)
      else setProgress('')
    }
    w.postMessage({ ...source, motion, visualProfile: illustrated ? 'morphora-anime-v2' : undefined })
  }
  async function preview(source: Source, r: Report, selectedId: string, id: number) {
    setAnalysis(undefined)
    setSelected(selectedId)
    setFrames([])
    setView('Front')
    setMode('Production')
    setRig(false)
    setBase(true)
    setGuides(false)
    setProgress('Preparing preset')
    setError('')
    viewport.current?.dispose()
    viewport.current = null
    const snapshot = { ...r, renders: [], checks: [...r.checks] }
    clearStyle(snapshot)
    try {
      const viewer = await render(
        {
          ...source,
          isolate: true,
          meta: source.metadata,
          reference: references.current[selectedId.split('_')[0]],
          referenceId: selectedId,
        },
        canvas.current!,
        (s) => setProgress(s),
      )
      if (id !== seq.current) {
        viewer.dispose()
        return
      }
      viewport.current = viewer
      resize()
      await attachEvidence(snapshot, viewer.frames, selectedId)
      setFrames(viewer.frames)
    } catch (e) {
      snapshot.checks = snapshot.checks.filter((x) => x.ruleId !== 'render.views')
      snapshot.checks.push(
        issue('render.views', 'fail', String(e), undefined, 12, 'Check WebGL and material support.'),
      )
      summarize(snapshot)
      setError(String(e))
    }
    setReport(snapshot)
    setProgress('')
  }
  async function analyzeStyle() {
    if (!report || !viewport.current || progress) return
    choose('visual')
    if (analysis || animeV2) return
    const id = seq.current
    const snapshot = { ...report, checks: [...report.checks] }
    const isolated = viewport.current.isolated
    setProgress('Analyzing six isolated views')
    setError('')
    try {
      const payload = requestData(snapshot, isolated)
      const response = await fetch('/api/styleguard/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(65000),
      })
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error('Run the local StyleGuard server for vision analysis.')
      const result = await response.json()
      if (!response.ok) throw Error(result.error || 'Local analysis unavailable.')
      await attachStyle(snapshot, isolated, result)
      if (seq.current === id) setAnalysis(result)
    } catch (e) {
      if (id !== seq.current) return
      const message = (e as Error).message
      unavailable(snapshot, message)
      setError(message)
    } finally {
      if (id === seq.current) {
        setReport(snapshot)
        setProgress('')
      }
    }
  }
  function resize() {
    const c = canvas.current!
    viewport.current?.resize(Math.max(1, c.clientWidth), Math.max(1, c.clientHeight))
  }
  useEffect(() => {
    const ro = new ResizeObserver(resize)
    ro.observe(canvas.current!)
    Promise.all([
      fetch('/crew.glb').then((r) => r.arrayBuffer()),
      fetch('/crew.json').then((r) => r.json()),
    ])
      .then(([b, m]) => {
        if (!seq.current)
          void inspect({
            filename: 'crew.glb',
            bytes: new Uint8Array(b),
            metadata: m,
            category: m.category,
          })
      })
      .catch((e) => {
        setError(String(e))
        setProgress('')
      })
    return () => {
      ro.disconnect()
      worker.current?.terminate()
      viewport.current?.dispose()
    }
  }, [])
  async function upload(files: FileList | null) {
    if (!files?.length || progress) return
    const arr = Array.from(files),
      model = arr.find((f) => /\.(glb|vrm)$/i.test(f.name)),
      side = arr.find((f) => /\.json$/i.test(f.name))
    if (
      arr.filter((f) => /\.(glb|vrm)$/i.test(f.name)).length > 1 ||
      arr.filter((f) => /\.json$/i.test(f.name)).length > 1 ||
      (!model && !side) ||
      (!model && !input) ||
      arr.length > 2 ||
      (model?.size ?? 0) > maxBytes ||
      (side?.size ?? 0) > 65536
    ) {
      setError('Choose one GLB/VRM up to 32 MiB and one JSON file up to 64 KiB.')
      return
    }
    const metadata = side
      ? await side.text().then((t) => {
          try {
            return JSON.parse(t)
          } catch {
            return null
          }
        })
      : null
    await inspect({
      bytes: model ? new Uint8Array(await model.arrayBuffer()) : input!.bytes,
      filename: model?.name ?? input!.filename,
      category: categories.includes(metadata?.category) ? metadata.category : category,
      metadata,
    })
  }
  const checks = report?.checks ?? [],
    stats = checks.find((x) => x.ruleId === 'geometry.metrics')?.measuredValue as any
  const refs = Object.keys(report?.references ?? {})
  const fit = fitChecks(checks, selected)
  const info = fitData(fit)
  const fitOpen = filter === 'compatibility'
  const motionOpen = filter === 'physics'
  const tested = checks.some((x) => x.ruleId === 'physics.clip')
  const motionChecks = checks.filter(
    (x) => x.category === 'physics' && (!x.affectedObject || x.affectedObject === selected),
  )
  const choose = (next: string) => {
    if (motionOpen && next !== filter) viewport.current?.pose()
    if (next === 'physics' || next === 'visual') {
      setGuides(false)
      if (!motionOpen) viewport.current?.showFit()
    }
    setFilter(next)
  }
  const filtered = motionOpen
    ? motionChecks
    : fitOpen
      ? fit
      : checks
          .filter((x) => filter === 'All' || group(x) === filter || x.category === filter)
          .sort((a, b) => Number(a.status === 'pass') - Number(b.status === 'pass'))
  const focus = (v: View) => {
    setView(v)
    viewport.current?.angle(v)
  }
  const ready = !!frames.length
  return (
    <>
      <header>
        <div className="brand">
          <ShieldCheck size={24} />
          StyleGuard
        </div>
        <span className="divider" />
        Asset inspector <span className="spacer" />
        <small>VALIDATOR {validatorVersion}</small>
        <button
          disabled={!report || !!progress}
          className="primary"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
            )
            download('styleguard.json', url)
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          }}
        >
          <Download size={16} />
          Export JSON
        </button>
      </header>
      <main>
        <section className="input">
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void upload(e.dataTransfer.files)
            }}
          >
            <Upload size={21} />
            <div>
              <b>Upload asset</b>
              <small>GLB or VRM + JSON</small>
            </div>
            <input
              aria-label="Upload asset"
              type="file"
              multiple
              disabled={!!progress}
              accept=".glb,.vrm,.json"
              onChange={(e) => {
                void upload(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
          <div className="block">
            <h4>Source file</h4>
            <b>
              <Box size={15} />
              {input?.filename}
            </b>
            <small>{input ? (input.bytes.byteLength / 1024).toFixed(1) + ' KiB' : ''}</small>
            <b>
              <FileJson size={15} />
              {input?.metadata?.schemaVersion === 1 ? 'Metadata v1' : 'Metadata needed'}
            </b>
            <h4>Category</h4>
            <select
              aria-label="Category"
              value={category}
              disabled={!!progress}
              onChange={(e) => input && inspect({ ...input, category: e.target.value as Category })}
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="block">
            <h4>Geometry</h4>
            {['triangles', 'vertices', 'meshes', 'primitives', 'materials', 'morphTargets'].map((k) => (
              <div className="metric" key={k}>
                {k === 'morphTargets' ? 'Morphs' : k}
                <b>
                  {(k === 'morphTargets' ? stats?.[k].length : stats?.[k])?.toLocaleString('en-US') ??
                    '—'}
                </b>
              </div>
            ))}
          </div>
          <div className="block">
            <h4>Visual review</h4>
            <select
              aria-label="Visual review profile"
              value={animeV2 ? 'v2' : 'v1'}
              disabled={!!progress}
              onChange={(e) => {
                const enabled = e.target.value === 'v2'
                setAnimeV2(enabled)
                if (input) void inspect(input, false, enabled)
              }}
            >
              <option value="v1">Soft shading · V1</option>
              <option value="v2">Anime cel shading · V2</option>
            </select>
            {animeV2 && <small>Use Creator renders for V2 review. The viewer shows the source materials.</small>}
            <button
              className={filter === 'visual' ? 'active' : ''}
              disabled={!ready || !!progress}
              onClick={() => void analyzeStyle()}
            >
              <Palette size={16} />
              {animeV2 ? 'V2 checklist' : analysis ? 'Style results' : 'Analyze style'}
              <ChevronRight size={14} />
            </button>
            <button
              className={motionOpen ? 'active' : ''}
              disabled={!ready || !!progress}
              onClick={() => (tested ? choose('physics') : void inspect(input!, true))}
            >
              <Activity size={16} />
              {tested ? 'Motion results' : 'Run motion tests'}
              <ChevronRight size={14} />
            </button>
            {(['material', 'rig', 'compatibility'] as const).map((f, i) => {
              const Icon = [Layers, PersonStanding, Focus][i]
              return (
                <button className={filter === f ? 'active' : ''} key={f} onClick={() => choose(f)}>
                  <Icon size={16} />
                  {['Materials', 'Skeleton', 'Reference fit'][i]}
                  <ChevronRight size={14} />
                </button>
              )
            })}
          </div>
          <div className="block">
            <h4>Reference comparison</h4>
            {refs.length > 1 ? (
              <select
                aria-label="Reference preset"
                disabled={!ready || !!progress}
                value={selected}
                onChange={(e) => {
                  setFilter(motionOpen ? 'physics' : 'compatibility')
                  void preview(input!, report!, e.target.value, ++seq.current)
                }}
              >
                {refs.map((k) => (
                  <option key={k} value={k}>
                    {k.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            ) : (
              <b>{selected || 'Unavailable'}</b>
            )}
            <small>
              {refs.length
                ? 'v' + report?.references[selected]?.version + ' · ' + refs.length + ' checked'
                : 'See validation results'}
            </small>
            <label>
              <input
                type="checkbox"
                checked={base && ready && category !== 'body'}
                disabled={!ready || category === 'body'}
                onChange={() => {
                  viewport.current?.toggleReference(!base)
                  setBase(!base)
                }}
              />
              Show base body
            </label>
          </div>
        </section>
        <section className="center">
          <div className="title">
            <div>
              <small>MODEL PREVIEW</small>
              <h2>
                {typeof input?.metadata?.name === 'string' ? input.metadata.name : input?.filename}
              </h2>
            </div>
            <span className="spacer" />
            <button title="Reset camera" disabled={!ready} onClick={() => focus('Front')}>
              <RotateCcw size={16} />
            </button>
          </div>
          <div className="stage">
            <canvas ref={canvas} style={{ visibility: ready ? 'visible' : 'hidden' }} />
            {(!ready || progress) && (
              <div className="overlay">
                {progress && <ScanLine size={30} />} {progress || 'Preview unavailable'}
              </div>
            )}
            <div className="tools">
              {modes.map((m) => (
                <button
                  disabled={!ready}
                  key={m}
                  className={mode === m ? 'active' : ''}
                  onClick={() => {
                    viewport.current?.mode(m)
                    setMode(m)
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            {ready && !motionOpen && fit.length > 0 && (
              <button
                className={'fit-toggle ' + (guides ? 'active' : '')}
                aria-pressed={guides}
                onClick={() => {
                  const active = !guides
                  viewport.current?.showFit(active ? info.guides : undefined)
                  setGuides(active)
                  if (active) setFilter('compatibility')
                }}
              >
                <Focus size={16} />
                Fit inspection{' '}
                {info.scanned && (
                  <span className={info.pairs ? 'Errors' : ''}>
                    {info.pairs}
                    {info.partial ? '+' : ''} pairs
                  </span>
                )}
              </button>
            )}
            {guides && (
              <div className="fit-key">
                <span>■ Landmarks</span>
                <span>■ Contact samples</span>
              </div>
            )}
            <button
              className={'rig ' + (rig ? 'active' : '')}
              disabled={!viewport.current?.hasRig}
              title="Show skeleton"
              onClick={() => {
                viewport.current?.toggleRig(!rig)
                setRig(!rig)
              }}
            >
              <PersonStanding size={18} />
              Rig
            </button>
            <span className="hint">
              <Orbit size={15} /> Drag to orbit · Scroll to zoom
            </span>
          </div>
          <div className="title">
            <h3>Standard views</h3>
            <span className="spacer" />
            <small>{mode === 'Geometry' ? 'Neutral' : 'Production'} · 512²</small>
          </div>
          <div className="gallery">
            {Object.keys(views).map((v) => {
              const f = frames.find(
                (x) => x.view === v && x.mode === (mode === 'Geometry' ? mode : 'Production'),
              )
              return (
                <div key={v}>
                  <button
                    disabled={!ready}
                    onClick={() => focus(v as View)}
                    className={view === v ? 'selected' : ''}
                  >
                    {f && <img src={f.data} alt={v} />}
                  </button>
                  <small>{v}</small>
                  {f && (
                    <a href={f.data} download={f.mode + '-' + v + '.png'} title={'Save ' + v}>
                      <Download size={13} />
                    </a>
                  )}
                </div>
              )
            })}
          </div>
          {error && (
            <p role="alert" className="Errors">
              {error}
            </p>
          )}
        </section>
        <section className="results">
          <div className="title">
            <h3>Validation results</h3>
            <span className="spacer" />
            <small>{checks.length} checks</small>
          </div>
          <div className="status" data-testid="decision" data-technical={report?.technicalOutcome}>
            <b className={report?.technicalOutcome === 'CHANGES_REQUIRED' ? 'Errors' : 'Passed'}>
              {progress ||
                (report?.technicalOutcome === 'PASS_TECHNICAL'
                  ? 'Technical checks passed'
                  : report
                    ? 'Changes required'
                    : 'No results')}
            </b>
            <small>
              {report?.outcome === 'REVIEW_REQUIRED'
                ? 'Maintainer review required'
                : progress
                  ? 'Validation in progress'
                  : 'Inspect findings below'}
            </small>
          </div>
          <nav>
            {filters.map((f) => (
              <button className={filter === f ? 'active' : ''} key={f} onClick={() => choose(f)}>
                {f} {f === 'All' ? checks.length : checks.filter((x) => group(x) === f).length}
              </button>
            ))}
          </nav>
          <div className="rows" key={filter + selected}>
            {!filters.some((f) => f === filter) && (
              <h4>
                {filter === 'visual'
                  ? 'Visual style · ' + selected
                  : fitOpen
                    ? 'Reference fit · ' + selected
                    : motionOpen
                      ? 'Motion · ' + selected
                      : filter}
              </h4>
            )}
            {filter === 'visual' && analysis && ready && viewport.current && (
              <StyleReview
                result={analysis}
                frames={viewport.current.isolated}
                contributor={input!.metadata.contributor}
                view={view}
                focus={focus}
              />
            )}
            {filter === 'visual' && error && <p role="status">{error}</p>}
            {motionOpen && ready && (
              <Motion
                checks={[...motionChecks, ...fit]}
                show={(run, i) => viewport.current?.pose(run, i)}
              />
            )}
            {fitOpen && <FitSummary checks={fit} />}
            {filtered.map((x, i) => (
              <Row key={x.ruleId + i} x={x} report={report!} />
            ))}
            {!filtered.length && <p>{progress ? 'Checking…' : 'No matching findings.'}</p>}
          </div>
        </section>
      </main>
    </>
  )
}

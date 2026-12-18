import { useEffect, useState } from 'react';
import * as T from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import {
  AnalysisScheduler,
  display,
  readMorphora,
  revision,
  type Point,
  type BodyProfile,
  type BodyState,
} from '@character-studio/cloth-engine';
import { useAnatomyStore } from './useAnatomyStore';
import { triggerDownloadBlob } from './DiagnosticReportExporter';

type Analysis = {
  profile: BodyProfile;
  state: BodyState;
  before?: BodyState;
  elapsed: number;
  original: BodyProfile['measurements'] | null;
};
function category(id: string) {
  if (/neck|head|collar/i.test(id)) return 'Head and neck';
  if (/shoulder|armhole|armpit/i.test(id)) return 'Shoulders';
  if (/Foot|Instep|Heel|Toe|Forefoot/.test(id)) return 'Feet';
  if (/UpperArm|Hand|Biceps|Forearm|Elbow|Wrist|Sleeve/.test(id)) return 'Arms';
  if (/Leg|Knee|Thigh|Ankle|Calf|seam/.test(id)) return 'Legs';
  if (/hip|seat|rise|crotch/i.test(id)) return 'Hips';
  if (/waist|abdomen/i.test(id)) return 'Waist';
  if (/torso|chest|ribcage/i.test(id)) return 'Torso';
  return 'General';
}
const options = [
  'Landmarks',
  'Planes',
  'Contours',
  'Joint distances',
  'Boundaries',
  'Defects',
  'Original ghost',
  'Evaluated',
  'Collision BVH',
  'Displacement',
  'Curvature',
  'Proxy deviation',
];
function overlay(result: Analysis, id: string, enabled: string[]) {
  const { state, profile, before } = result;
  const root = new T.Group();
  root.userData.__anatomyDebug = true;
  const on = (name: string) => enabled.includes(name);
  function draw(points: Point[], color: string, mode: 'points' | 'segments' | 'line') {
    if (!points.length) return;
    const geo = new T.BufferGeometry().setFromPoints(points.map((p) => new T.Vector3(...p)));
    const params = { color, depthTest: false, transparent: true, opacity: 0.9 };
    const obj =
      mode === 'points'
        ? new T.Points(geo, new T.PointsMaterial({ ...params, size: 0.008 }))
        : mode === 'segments'
          ? new T.LineSegments(geo, new T.LineBasicMaterial(params))
          : new T.Line(geo, new T.LineBasicMaterial(params));
    obj.renderOrder = 102;
    root.add(obj);
  }
  const point = (i: number): Point => new T.Vector3().fromArray(state.positions, 3 * i).toArray();
  if (on('Landmarks'))
    draw(
      Object.values(profile.landmarks).map((l) => l.position),
      '#fcd676',
      'points',
    );
  if (on('Boundaries'))
    draw(
      profile.diagnostics.filter((d) => d.kind === 'boundary').flatMap((d) => d.vertices.map(point)),
      '#ff604f',
      'segments',
    );
  if (on('Defects'))
    draw(
      profile.diagnostics.map((d) => d.location),
      '#ff5268',
      'points',
    );
  if (on('Joint distances'))
    draw(
      profile.jointRelationships.flatMap((j) => [j.position, j.point]),
      '#bb9aff',
      'segments',
    );
  for (const [name, c] of Object.entries(profile.crossSections)) {
    if (on('Contours') && c.selected)
      draw([...c.selected.points, c.selected.points[0]!], '#64dbcc', 'line');
    if (on('Planes') && (id === name || !profile.crossSections[id])) {
      const plane = new T.Mesh(
        new T.PlaneGeometry(0.45, 0.45),
        new T.MeshBasicMaterial({
          color: '#bd92ff',
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      plane.position.set(...c.origin);
      plane.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(...c.normal));
      root.add(plane);
    }
  }
  const path = profile.measurements.find((m) => m.id === id)?.path;
  if (path) draw(profile.crossSections[id] ? [...path, path[0]!] : path, '#ffcd63', 'line');
  for (const name of [
    'Original ghost',
    'Evaluated',
    'Collision BVH',
    'Displacement',
    'Curvature',
    'Proxy deviation',
  ]) {
    if (!on(name)) continue;
    const g = new T.BufferGeometry();
    const data = name === 'Original ghost' && before ? before : state;
    g.setAttribute('position', new T.BufferAttribute(data.positions, 3));
    g.setIndex(new T.BufferAttribute(data.indices, 1));
    const colors = new Float32Array(data.positions.length);
    if (name === 'Curvature') g.computeVertexNormals();
    const heat = ['Displacement', 'Curvature', 'Proxy deviation'].includes(name);
    const normal = (i: number) => new T.Vector3().fromBufferAttribute(g.getAttribute('normal'), i);
    if (heat) {
      const values = new Float32Array(colors.length / 3);
      if (name === 'Curvature')
        state.indices.forEach((a, i) => {
          const b = state.indices[i % 3 === 2 ? i - 2 : i + 1]!;
          values[a] = Math.max(values[a]!, normal(a).angleTo(normal(b)) / Math.PI);
        });
      for (let i = 0; i < values.length; i++) {
        const d =
          name === 'Displacement' && before
            ? new T.Vector3(...point(i)).distanceTo(new T.Vector3().fromArray(before.positions, i * 3)) /
              0.02
            : values[i]!;
        new T.Color().setHSL(0.48 * (1 - Math.min(1, d)), 0.79, 0.6).toArray(colors, 3 * i);
      }
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
    }
    root.add(
      new T.Mesh(
        g,
        new T.MeshBasicMaterial({
          wireframe: name === 'Collision BVH',
          color: heat ? 'white' : name === 'Original ghost' ? '#85e7fc' : '#c6a6ff',
          vertexColors: heat,
          transparent: true,
          opacity: heat ? 0.75 : 0.23,
          depthWrite: false,
          depthTest: false,
        }),
      ),
    );
  }
  return root;
}

export function BodyAnalysis({ instance }: { instance: CharacterInstance }) {
  const [result, setResult] = useState<Analysis>();
  const [error, setError] = useState('');
  const [id, select] = useState('waist');
  const [enabled, toggle] = useState<string[]>([]);
  const [scheduler] = useState(() => new AnalysisScheduler());
  const [job, run] = useState({ full: false });
  const store = useAnatomyStore();
  const meshes = [...(instance.bodyReference?.sources.keys() ?? [])];
  const stamp = JSON.stringify([
    instance.config.body,
    instance.object3D.scale,
    meshes.map((m) => [
      m.geometry.uuid,
      (m.geometry.getAttribute('position') as T.BufferAttribute).version,
      instance.capabilities.supportedMorphs.map(
        (k) => m.morphTargetInfluences?.[m.morphTargetDictionary?.[k] ?? -1],
      ),
    ]),
  ]);
  useEffect(() => {
    setError('');
    setResult(undefined);
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const state = readMorphora(instance);
        const before = state.bindEdit ? readMorphora(instance, 'rest', true) : undefined;
        let original: Analysis['original'] = null;
        // Refresh comparisons together. A reference shape may have changed independently.
        if (before) scheduler.clear();
        const started = performance.now();
        const profile = await scheduler.request(state, job.full, (snapshot, full) => {
          const worker = new Worker(new URL('./cloth.worker.ts', import.meta.url), { type: 'module' });
          let cancel = () => worker.terminate();
          const result = new Promise<BodyProfile>((resolve, reject) => {
            cancel = () => {
              worker.terminate();
              reject(Error('Cancelled'));
            };
            worker.onerror = (e) => {
              worker.terminate();
              reject(Error(e.message || 'Analysis worker failed'));
            };
            worker.onmessage = ({ data }) => {
              worker.terminate();
              if (data.error) return reject(Error(data.error));
              original = data.original;
              resolve(data.profile);
            };
            worker.postMessage({ state: snapshot, before, full });
          });
          return { result, cancel };
        });
        if (!active || !profile) return;
        if (profile.revision.shape !== revision(readMorphora(instance)).shape) {
          run({ ...job });
          return;
        }
        setResult({ state, before, profile, original, elapsed: performance.now() - started });
      } catch (e) {
        if (active) setError(String(e));
      }
    }, 80);
    return () => {
      active = false;
      clearTimeout(timer);
      scheduler.cancel();
    };
  }, [instance, stamp, job, scheduler]);
  useEffect(() => {
    if (!result) return;
    const root = overlay(result, id, enabled);
    root.position.copy(instance.object3D.position);
    root.quaternion.copy(instance.object3D.quaternion);
    root.translateY(result.state.floorOffset ?? 0);
    instance.object3D.parent?.add(root);
    return () => {
      root.removeFromParent();
      root.traverse((o) => {
        if (o instanceof T.Line || o instanceof T.Mesh || o instanceof T.Points) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    };
  }, [instance, result, id, enabled]);
  const p = result?.profile,
    m = p?.measurements.find((m) => m.id === id);
  const button = 'rounded bg-[#392d52] px-2 py-1 text-[#e5d9ff] hover:bg-[#564178] cursor-pointer';
  const download = (value: unknown, name: string) =>
    triggerDownloadBlob(
      new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
      name + '.json',
    );
  return (
    <section className="space-y-3 text-[#c7c2d4] break-words">
      <h3 className="font-semibold text-[#e4d3ff]">ClothEngine → Body Analysis</h3>
      <div className="flex flex-wrap gap-1">
        <button className={button} onClick={() => run({ full: false })}>
          Quick analysis
        </button>
        <button className={button} onClick={() => run({ full: true })}>
          Full audit
        </button>
        <button
          className={button}
          onClick={() => {
            scheduler.clear();
            run({ ...job });
          }}
        >
          Rebuild BVH and measurements
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !p || !result ? (
        <p>Evaluating rest surface…</p>
      ) : (
        <>
          <div data-testid="cloth-summary">
            {p.body.bodyId} · v{p.body.bodyRevision}
            <br />
            {p.body.preset} · {p.body.skeletonId}
            <br />
            Height {((p.measurements.find((m) => m.id === 'height')?.value ?? 0) * 100).toFixed(1)} cm
            <br />
            Topology {p.revision.topology}
            <br />
            {p.geometry.vertices} vertices · {p.geometry.continuity.boundaries} open edges
            <br />
            {p.collision.reliableSign ? 'Signed' : 'Unsigned'} BVH · {result.elapsed.toFixed(1)} ms ·{' '}
            {p.geometry.contacts ?? 'Unscanned'} contacts
            <br />
            {p.skeletonConcerns.join(' · ')}
          </div>
          <details>
            <summary>Body inputs</summary>
            {Object.entries(p.morphs).map(([name, w]) => (
              <div key={name}>
                {name} {w.toFixed(3)}
              </div>
            ))}
            {result.before ? 'Comparing evaluated and reference skin' : 'Reference skin'} ·{' '}
            {result.state.bindEdit ? 'Layer metadata unavailable' : p.layers + ' layers'}
          </details>
          <details open>
            <summary>Measurement · rest pose</summary>
            <select
              className="w-full bg-[#25212e] my-2 p-1"
              value={id}
              onChange={(e) => select(e.target.value)}
            >
              {[...new Set(p.measurements.map((m) => category(m.id)))].map((group) => (
                <optgroup key={group} label={group}>
                  {p.measurements
                    .filter((m) => category(m.id) === group)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            {m && (
              <div data-testid="cloth-value">
                {display(m)?.toFixed(2) ?? '—'} {m.unit === 'm' ? 'mm' : m.unit} · {m.status}
                <br />
                {m.method} · {Math.round(m.confidence * 100)}% confidence
                <br />
                {p.crossSections[id]?.status} · uncertainty uncalibrated
              </div>
            )}
            {result.original?.map((old) => {
              const a = display(old),
                b = display(p.measurements.find((v) => v.id === old.id)!);
              return a !== null && b !== null && Math.abs(a - b) > 0.001 ? (
                <div key={old.id}>
                  {old.id} {a.toFixed(2)} → {b.toFixed(2)} ({(b - a).toFixed(2)})
                </div>
              ) : null;
            })}
          </details>
          <details>
            <summary>Surface overlays</summary>
            <div className="flex gap-1 flex-wrap my-1">
              {(['original', 'clay', 'wireframe', 'regions', 'normals', 'xray'] as const).map((mode) => (
                <button className={button} key={mode} onClick={() => store.set({ mode })}>
                  {mode}
                </button>
              ))}
            </div>
            {options.map((name) => (
              <label key={name} className="block">
                <input
                  type="checkbox"
                  checked={enabled.includes(name)}
                  onChange={() =>
                    toggle(
                      enabled.includes(name) ? enabled.filter((n) => n !== name) : [...enabled, name],
                    )
                  }
                />{' '}
                {name}
              </label>
            ))}
          </details>
          <details>
            <summary>Garment anchors</summary>
            {Object.entries(p.anchors).map(([key, points]) => (
              <button className="block" key={key} onClick={() => select(key)}>
                {key} · {(points.front[1] * 1000).toFixed(1)} mm front
              </button>
            ))}
          </details>
          <details>
            <summary>Landmark sources</summary>
            {Object.entries(p.landmarks).map(([key, l]) => (
              <div key={key}>
                {key} · {l.source} {l.confidence}
              </div>
            ))}
          </details>
          <details>
            <summary>Readiness · local preview</summary>
            {p.readiness.map((r) => (
              <div key={r.category} className="my-1">
                {r.category} · {r.status}
                <br />
                {r.missing.join(', ')}
              </div>
            ))}
          </details>
          <details>
            <summary>Inspect issues ({p.diagnostics.length})</summary>
            {p.diagnostics.slice(0, 100).map((d, i) => (
              <button
                key={i}
                className="block text-left hover:text-white"
                onClick={() =>
                  store.triggerFocusPoint(
                    instance.object3D
                      .localToWorld(
                        new T.Vector3(...d.location)
                          .add(new T.Vector3(0, result.state.floorOffset ?? 0, 0))
                          .divide(instance.object3D.scale),
                      )
                      .toArray(),
                  )
                }
              >
                {d.region} · {d.kind} · △{d.triangle}
              </button>
            ))}
          </details>
          <div className="flex flex-wrap gap-1">
            <button className={button} onClick={() => download(p, 'body-profile')}>
              Export profile
            </button>
            <button
              className={button}
              onClick={() =>
                download(
                  { revision: p.revision, issues: p.diagnostics, readiness: p.readiness },
                  'body-validation',
                )
              }
            >
              Validation report
            </button>
            <button className={button} onClick={() => store.triggerSixAngleExport(true)}>
              Six angles
            </button>
          </div>
        </>
      )}
    </section>
  );
}

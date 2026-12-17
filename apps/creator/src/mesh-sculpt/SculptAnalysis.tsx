import { useEffect, useState } from 'react';
import {
  display,
  readMorphora,
  revision,
  SculptBridge,
  type BodyProfile,
} from '@character-studio/cloth-engine';
import type { SculptSession } from './SculptSession';
import { startAnalysis } from '../anatomy/startAnalysis';

interface Comparison {
  session: SculptSession;
  ticket: number;
  layers: number;
  profile: BodyProfile;
  original: BodyProfile['measurements'];
}

export function SculptAnalysis({ session, ticket }: { session: SculptSession; ticket: number }) {
  const [comparison, setComparison] = useState<Comparison>();
  const [error, setError] = useState('');
  const editing = session.isEditing;
  useEffect(() => {
    setComparison(undefined);
    setError('');
    if (editing) return;
    let active = true;
    let cancel: (() => void) | undefined;
    const timer = setTimeout(async () => {
      try {
        const before = readMorphora(session.instance, 'rest', true);
        const bridge = new SculptBridge(session, () => {});
        const capture = bridge.capture();
        if (capture.ticket !== ticket) return;
        let original: BodyProfile['measurements'] = [];
        const job = startAnalysis(capture.state, true, before, (values) => {
          original = values ?? [];
        });
        cancel = job.cancel;
        const profile = await job.result;
        if (!active || ticket !== session.revisionMgr.getRevision() || session.isEditing) return;
        if (profile.revision.shape !== revision(readMorphora(session.instance)).shape)
          throw Error('Body changed during analysis');
        setComparison({
          profile,
          original,
          ticket,
          session,
          layers: capture.layers.filter((l) => l.visible && l.enabled && l.indices.length).length,
        });
      } catch (e) {
        if (active) setError(String(e));
      }
    }, 90);
    return () => {
      active = false;
      clearTimeout(timer);
      cancel?.();
    };
  }, [session, ticket, editing]);
  const current =
    !editing && comparison?.ticket === ticket && comparison.session === session ? comparison : null;
  return (
    <section
      data-testid="sculpt-analysis"
      className="shrink-0 text-[10px] bg-[#111219] px-3 py-2 border-b border-[#30333E]"
    >
      <strong>Cloth · rest measurements</strong>
      {current ? (
        <div data-testid="sculpt-profile" data-shape={current.profile.revision.shape}>
          {current.layers} active edits ·{' '}
          {current.profile.collision.reliableSign ? 'Signed' : 'Unsigned'} BVH ·{' '}
          {current.profile.geometry.contacts} contacts
          <div className="max-h-24 overflow-y-auto font-mono">
            {current.original.map((m) => {
              const now = current.profile.measurements.find((v) => v.id === m.id);
              if (!now || m.unit !== 'm') return null;
              const a = display(m),
                b = display(now);
              if (
                a === null ||
                b === null ||
                (!['shoulderWidth', 'waist', 'fullHip'].includes(m.id) && Math.abs(a - b) < 0.001)
              )
                return null;
              return (
                <div key={m.id}>
                  {m.id} {a.toFixed(1)} → {b.toFixed(1)} mm ({(b - a).toFixed(1)})
                </div>
              );
            })}
            {current.profile.readiness.map((r) => (
              <div key={r.category}>
                {r.category} · {r.status}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>{error || (editing ? 'Editing · fit pending' : 'Checking skin and fit…')}</div>
      )}
    </section>
  );
}

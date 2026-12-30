import { useEffect, useRef, useState } from 'react';
import { Camera, Circle, Crosshair, Square } from 'lucide-react';
import type { Performance2D, PoseKey } from '@character-studio/puppet';
import { FaceMapper, type LiveValues } from './tracking';
import './tracking.css';

interface Props {
  active: boolean;
  live: LiveValues;
  start: () => void;
  take: (performance: Performance2D) => void;
}

interface CameraSession { stop: () => void; reset: () => void }
const stopTracks = (stream?: MediaStream) => stream?.getTracks().forEach((t) => t.stop());

/** Activated by a user's click only. No preview image, microphone, file writes or recording by default. */
export function FaceCapture({ active, live, start, take }: Props) {
  const session = useRef<CameraSession | null>(null), recording = useRef<{ start: number; keys: PoseKey[] } | null>(null);
  const [status, setStatus] = useState(''), [error, setError] = useState(''), [duration, elapsed] = useState<number | null>(null);
  const [ready, setReady] = useState(false), [present, found] = useState(false), [result, setResult] = useState<Performance2D>();
  const [mirror, setMirror] = useState(true), mirrored = useRef(mirror);
  const finish = () => {
    const rec = recording.current; recording.current = null; elapsed(null);
    if (!rec) return;
    if (rec.keys.length >= 2) setResult({ keys: rec.keys, mode: 'linear' });
    else setError('Record a longer motion before keeping a take.');
  };
  useEffect(() => {
    if (!active) session.current?.stop();
    const stop = () => { if (document.hidden) session.current?.stop(); };
    document.addEventListener('visibilitychange',stop);
    return () => { document.removeEventListener('visibilitychange',stop); session.current?.stop(); };
  }, [active]);
  const begin = async () => {
    if (session.current || !active) return;
    if (!navigator.mediaDevices?.getUserMedia) { setError('Camera tracking requires a supported browser on a secure origin or localhost.'); return; }
    setError(''); setStatus('Preparing the face model…');
    const mapper = new FaceMapper(), video = document.createElement('video');
    video.muted = true; video.playsInline = true;
    let cancelled = false, frame = 0, stream: MediaStream | undefined;
    let tracker: Awaited<ReturnType<typeof import('../photo/models').performanceFaceModel>> | undefined;
    const stop = () => {
      if (cancelled) return;
      cancelled = true;
      cancelAnimationFrame(frame); stopTracks(stream); video.pause(); video.srcObject = null; tracker?.close();
      finish(); live.current = null; setReady(false); found(false); setStatus(''); session.current = null;
    };
    const fail = (e: unknown) => {
      if (!cancelled) {
        setError(e instanceof Error && e.name === 'NotAllowedError' ? 'Camera access was declined. Allow access in your browser or system settings to use tracking.' : String(e));
        stop();
      }
    };
    session.current = { stop, reset: () => mapper.reset() };
    try {
      const { performanceFaceModel } = await import('../photo/models');
      if (session.current?.stop !== stop) return;
      tracker = await performanceFaceModel();
      if (cancelled) { tracker.close(); return; }
      setStatus('Waiting for camera access…');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: {ideal:640}, height: {ideal:480} } });
      if (cancelled) { stopTracks(stream); return; }
      for (const track of stream.getTracks()) track.addEventListener('ended',stop,{ once:true });
      video.srcObject = stream;
      await video.play();
      if (cancelled) return;
      start(); setReady(true); setStatus('Camera on · Looking for a face');
      let last = -Infinity, previous = -1;
      const tick = (now: number) => {
        if (cancelled || !tracker) return;
        try {
          if (now-last >= 1000/30 && video.readyState >= 2 && previous !== video.currentTime) {
            previous = video.currentTime; last = now;
            const data = tracker.detectForVideo(video,now);
            const transform = data.facialTransformationMatrixes[0]?.data, face = data.faceBlendshapes[0]?.categories;
            const present = !!transform && !!face?.length;
            found(present); setStatus(present ? 'Tracking face' : 'Camera on · Looking for a face');
            const values = live.current = mapper.update(now, transform, face, mirrored.current);
            const record = recording.current;
            if (record) {
              const seconds = Math.max(0, (now-record.start)/1000);
              if (!record.keys.length || seconds - record.keys.at(-1)!.time >= 1 / 16) {
                const time = record.keys.length ? +Math.min(seconds,30).toFixed(3) : 0;
                record.keys.push({ time, values }); elapsed(time);
              }
              if (seconds >= 30 || record.keys.length >= 512) finish();
            }
          }
          frame = requestAnimationFrame(tick);
        } catch (e) { fail(e); }
      };
      frame = requestAnimationFrame(tick);
    } catch (e) { fail(e); }
  };
  return <section className="face-capture" aria-label="Face tracking">
    <p>Camera tracking runs on this device. First use downloads the face model. Only motion values enter a take.</p>
    {status && <p role="status">{status}</p>}
    <div className="face-actions">
      {!status ? <button type="button" disabled={!active} onClick={() => void begin()}><Camera size={14}/>Start camera</button>
        : <button type="button" onClick={() => session.current?.stop()}><Square size={12}/>Stop camera</button>}
      {ready && <button type="button" onClick={() => session.current?.reset()}><Crosshair size={14}/>Recenter</button>}
      {ready && <button type="button" aria-pressed={mirror} onClick={() => { mirrored.current = !mirror; setMirror(!mirror); }}>Mirror</button>}
    </div>
    {ready && <div className="face-actions">
      {duration === null ? <button type="button" disabled={!present || !!result} onClick={() => { recording.current = { start:performance.now(),keys:[] }; elapsed(0); }}>
        <Circle size={12}/>Record motion · 30 s max</button> :
        <button type="button" onClick={finish}><Square size={12}/>Finish · {duration.toFixed(1)} s</button>}
    </div>}
    {result && <div className="face-actions">
      <button type="button" onClick={() => { session.current?.stop(); take(result); setResult(undefined); }}>Use recorded motion</button>
      <button type="button" onClick={() => setResult(undefined)}>Discard recording</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

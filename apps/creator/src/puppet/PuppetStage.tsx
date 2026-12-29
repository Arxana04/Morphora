import React from 'react';
import { blendWave, waveFor, clampValues, Follow, gestures, Idle, PuppetPlayer, type Values } from '@character-studio/puppet';
import { puppetFace, currentValues, usePuppet, viewOf } from './session';

/** Loudness of the microphone, 0 to 1. The sound is measured here and never stored or sent. */
function useMicrophone(on: boolean): React.RefObject<number> {
  const level = React.useRef(0);
  React.useEffect(() => {
    if (!on) { level.current = 0; return; }
    let stop = () => {}, gone = false;
    void navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      if (gone) return stream.getTracks().forEach((t) => t.stop());
      const audio = new AudioContext(), meter = audio.createAnalyser(), wave = new Float32Array(1024);
      meter.fftSize = 1024; audio.createMediaStreamSource(stream).connect(meter);
      const timer = setInterval(() => { meter.getFloatTimeDomainData(wave); const loud = Math.sqrt(wave.reduce((s, v) => s + v * v, 0) / wave.length); level.current = Math.min(1, Math.max(0, (loud - 0.012) * 7)); }, 25);
      stop = () => { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); void audio.close(); };
    }).catch(() => usePuppet.setState({ microphone: false, error: 'The microphone could not be used. Check this site’s permission in the browser.' }));
    return () => { gone = true; stop(); };
  }, [on]);
  return level;
}

/** Shows the puppet over the 3D view and moves it. */
export const PuppetStage: React.FC = () => {
  const { puppet, edition, microphone } = usePuppet(), box = React.useRef<HTMLDivElement>(null), pointer = React.useRef<{ x: number; y: number } | null>(null), voice = useMicrophone(!!puppet && microphone);
  React.useEffect(() => {
    const holder = box.current;
    if (!puppet || !holder) return;
    // A canvas keeps one drawing context for life, so each player gets its own.
    const canvas = document.createElement('canvas');
    canvas.dataset.testid = 'puppet-canvas'; canvas.className = 'absolute inset-0 h-full w-full'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `2D puppet of ${puppet.header.name}`);
    holder.append(canvas);
    let player: PuppetPlayer | null = null, frame = 0, last = 0, gone = false, clock = 0, played = 0, playing = 0, idle = new Idle(usePuppet.getState().seed);
    const follow = new Follow();
    let before: Values = {};
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!player) return;
      const s = usePuppet.getState(), seconds = last ? Math.min(0.1, (now - last) / 1000) : 0, scale = Math.min(2, devicePixelRatio), w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
      last = now; clock += seconds;
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (idle.seed !== s.seed) { idle = new Idle(s.seed); clock = 0; }
      const target: Values = currentValues(s, now);
      if (puppetFace.current && !s.playhead) {
        for (const [key,value] of Object.entries(puppetFace.current)) {
          if (/^(head|eye|brow|mouth|gaze)\./.test(key)) target[key as keyof Values] = value;
        }
      }
      if (!s.playhead && s.drive === 'pointer' && pointer.current) {
        const { x, y } = pointer.current;
        for (const [id, add] of [['head.yaw', 28 * x], ['head.pitch', 18 * y], ['gaze.x', x], ['gaze.y', y], ['body.yaw', 7 * x]] as const) target[id] = (target[id] ?? 0) + add;
      }
      if (!s.playhead && s.microphone) target['mouth.open'] = Math.max(target['mouth.open'] ?? 0, 0.75 * voice.current!);
      const full = clampValues(target,puppet.header.limits);
      const now_ = { ...follow.towards(full, s.playhead || s.drive === 'sliders' ? 10 : seconds) };
      if (!s.playhead && s.drive !== 'sliders') for (const [id, v] of Object.entries(idle.at(clock)) as [keyof Values, number][]) now_[id] = id.startsWith('eye') ? Math.max(now_[id] ?? 0, v) : (now_[id] ?? 0) + v;
      if (!s.playhead && s.gesture) {
        if (s.gesture.count !== playing) {
          before = { ...player.values };
          playing = s.gesture.count;
          played = 0;
        }
        const { at, seconds: length } = gestures[s.gesture.id];
        if (s.gesture.id === 'wave') {
          Object.assign(now_, blendWave(now_, before, waveFor(puppet, played), played));
        } else {
          for (const [id,v] of Object.entries(at(played)) as [keyof Values,number][]) {
            now_[id] = (now_[id] ?? 0) + v;
          }
        }
        if (played >= length) usePuppet.setState({gesture:null});
        played = Math.min(length, played + seconds);
      }
      const view = viewOf(puppet, s.frame), shape = w / h, { left, right } = puppet.header.canvas;
      // On a narrow stage the whole width still fits.
      player.view = { ...view, height: Math.max(view.height, (s.frame === 'body' ? right - left : view.height * 0.8) / shape) };
      player.physics = s.physics && s.playhead?.started !== null; player.values = now_; player.draw(seconds);
    };
    PuppetPlayer.open(canvas, puppet).then((p) => { if (gone) p.dispose(); else player = p; }).catch((e: unknown) => usePuppet.setState({ error: e instanceof Error ? e.message : String(e) }));
    frame = requestAnimationFrame(draw);
    return () => { gone = true; cancelAnimationFrame(frame); player?.dispose(); canvas.remove(); };
  }, [puppet, edition, voice]);
  if (!puppet) return null;
  return (
    <div ref={box} data-testid="puppet-stage" className="absolute inset-0 z-20 bg-[#14121D]"
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); pointer.current = { x: Math.min(1, Math.max(-1, ((e.clientX - r.left) / r.width) * 2 - 1)), y: Math.min(1, Math.max(-1, 1 - ((e.clientY - r.top) / r.height) * 2)) }; }}
      onPointerLeave={() => { pointer.current = null; }} />
  );
};

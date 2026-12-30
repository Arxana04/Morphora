import { blendWave, waveFor, blinkAt, clampValues, ease, parameterIds, durationOf, expressions, Follow, gestures, Idle, PuppetPlayer, readPuppet, samplePerformance, type Values } from '@character-studio/puppet';
import type { CastMember } from './page';

const byId = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as E;
const main = document.querySelector('main')!;
const speed = byId<HTMLSelectElement>('speed');
const mode = byId<HTMLSelectElement>('mode'), scrub = byId<HTMLInputElement>('seek');
const loading = byId('loading'), play = byId<HTMLButtonElement>('play');
const button = (text: string, id: string) => {
  const b = document.createElement('button'); b.textContent = text; b.dataset.id = id; return b;
};
const pressed = (root: string, current: string) => {
  for (const b of byId(root).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === current));
};

async function mount(entry: CastMember) {
  const model = readPuppet(Uint8Array.from(atob(entry.file), (c) => c.charCodeAt(0)));
  const { header } = model;
  const panel = document.createElement('section'), canvas = document.createElement('canvas'), badge = document.createElement('div');
  const tag = document.createElement('div'), title = document.createElement('strong'), detail = document.createElement('span');
  const label = entry.label || header.name, takeLength = entry.take ? durationOf(entry.take) : 0;
  title.textContent = entry.title || header.name;
  detail.textContent = (entry.label ? entry.label + '  ·  ' : '') + model.layers.length + ' layers';
  panel.className = 'panel'; tag.className = 'tag'; badge.append(title, detail); tag.append(document.createElement('i'), badge);
  const capture = button('Save PNG', 'capture');
  capture.className = 'shot'; capture.setAttribute('aria-label', 'Save PNG of ' + header.name);
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', header.name);
  panel.append(tag, canvas, capture); main.append(panel);
  const player = await PuppetPlayer.open(canvas, model);
  const follow = new Follow(), idle = new Idle(42);
  const caption = document.createElement('p');
  caption.textContent = [header.name, entry.label, model.layers.length + ' layers', header.vrmCredit?.authors.join(', ')].filter(Boolean).join(' · ');
  byId('details').append(caption);
  if (header.vrmCredit) {
    const details = document.createElement('details'), summary = document.createElement('summary'), terms = document.createElement('pre');
    summary.textContent = 'Original avatar terms'; terms.textContent = header.vrmCredit.metadata;
    details.append(summary, terms); byId('details').append(details);
  }
  capture.onclick = () => canvas.toBlob((image) => {
    if (!image) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(image);
    a.download = (header.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Puppet') + '.png';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2500);
  });
  const { left, right, top, bottom } = header.canvas;
  const body = entry.body;
  const framing = body ? {
    y: top - (top - bottom) * (body.top + body.bottom) / 2,
    size: (top - bottom) * (body.bottom - body.top) * 1.08,
  } : undefined;
  const [a, b] = header.eyes, [hx, hy] = header.joints[2];
  const unit = Math.max(.72, Math.min(1.4, Math.abs(a[0]-b[0]) / .086 || 1));
  const cy = a[0] === b[0] ? hy + .055 : (a[1]+b[1])/2;
  function resize(view: string) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.min(4096, Math.round(canvas.clientWidth * dpr));
    const height = Math.min(4096, Math.round(canvas.clientHeight * dpr));
    if (!width || !height) return false;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const aspect = width / height;
    const scale = (framing?.size ?? top-bottom)/2;
    player.view = view === 'hands'
      ? { x:hx+0.149*scale, y:cy-0.177*scale, height:Math.max(0.874,1.056/aspect)*scale }
      : view === 'full'
      ? { x: (left+right)/2, y: framing?.y ?? (top+bottom)/2,
          height: framing ? Math.max(framing.size, framing.size/aspect) : Math.max(top-bottom, (right-left)/aspect) * 1.04 }
      : view === 'face'
        ? { x:hx, y:cy, height:.46 * unit * Math.max(1,.84/aspect) }
        : { x:hx, y:cy - (.134 * unit), height:.76 * unit * Math.max(1,.78/aspect) };
    return true;
  }
  return { before: {} as Values, panel, label, entry, player, follow, idle, resize, takeLength, hasArms: header.arms?.some(Boolean) };
}

async function start() {
  const members: CastMember[] = JSON.parse(byId('data').textContent!);
  byId('data').remove();
  const cast = await Promise.all(members.map(mount));
  const length = Math.max(...cast.map((p) => p.takeLength)), period = () => mode.value === 'take' ? length : mode.value === 'hello' ? 4.3 : 8;
  const picker = byId('cast');
  document.title = cast.map((c) => c.entry.title || c.player.puppet.header.name).join(' & ') + ' · Morphora';
  if (cast.length === 1) picker.hidden = true;
  else {
    cast.forEach(({label},i) => picker.append(button(label, String(i))));
    picker.append(button('Both', 'both')); pressed('cast','both');
  }
  if (!length) { mode.querySelector('[value="take"]')!.remove(); mode.value = 'pointer'; }
  byId('expressions').querySelector<HTMLButtonElement>('[data-id="t"]')!.hidden = !cast.every((item) => item.entry.tPose !== undefined);
  byId('expressions').querySelector<HTMLButtonElement>('[data-id="wave"]')!.hidden = !cast.some((item) => item.hasArms);
  const waving = cast.some((item) => item.hasArms);
  if (!waving) {
    mode.querySelector('[value="hello"]')!.remove();
    byId('view').querySelector<HTMLButtonElement>('[data-id="hands"]')!.hidden = true;
  }
  if (waving && members[0]!.greeting) mode.value = 'hello';
  let view = 'full', clock = 0, last = 0, dirty = true, running = true;
  let action = '', actionTime = 0, pointerX = 0, pointerY = 0;
  const chooseView = (id: string) => { view = id; pressed('view',id); dirty = true; };
  const pause = (paused: boolean) => {
    running = !paused; play.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    document.getElementById('glyph')!.setAttribute('d', paused ? 'M5 3l12 7-12 7z' : 'M5 3h3v14H5zm7 0h3v14h-3z');
    dirty = true;
  };
  const clear = () => { action = ''; actionTime = 0; pressed('expressions', ''); };
  const describe = () => {
    byId('hint').textContent = mode.value === 'pointer' ? 'Move across the stage to guide the head and eyes.' :
      mode.value === 'rest' ? 'Still pose. Choose a gesture or switch back to motion.' :
        'Use the space bar to pause. Drag the timeline to inspect a pose.';
  };
  for (const {panel} of cast) {
    panel.onpointermove = (e) => {
      const r = panel.getBoundingClientRect();
      pointerX = (e.clientX - r.left) * 2 / r.width - 1; pointerY = 1 - (e.clientY - r.top) * 2 / r.height;
    };
    panel.onpointerleave = () => { pointerX = 0; pointerY = 0; };
  }
  for (const b of picker.querySelectorAll('button')) b.onclick = () => {
    const id = b.dataset.id!; pressed('cast',id); dirty = true;
    cast.forEach(({panel},i) => { panel.hidden = id !== 'both' && String(i) !== id; });
  };
  for (const b of byId('view').querySelectorAll('button')) b.onclick = () => chooseView(b.dataset.id!);
  for (const b of byId('expressions').querySelectorAll('button')) b.onclick = () => {
    const id = b.dataset.id!;
    if (id === action) { clear(); pause(false); return; }
    for (const item of cast) item.before = { ...item.player.values };
    action = id; actionTime = 0; pressed('expressions',id); pause(id === 't');
    if (id === 't') clock = 0;
    if (id === 't') chooseView('full');
    if (id === 'wave' && view !== 'full') chooseView('hands');
  };
  byId('about').onclick = () => document.querySelector('dialog')!.showModal();
  byId('background').onchange = (e) => { document.body.dataset.bg = (e.target as HTMLSelectElement).value; };
  mode.onchange = () => { clear(); describe(); clock = 0;
    if (mode.value === 'hello') chooseView('hands');
    else if (view === 'hands') chooseView('full');
    pause(mode.value === 'rest'); };
  play.onclick = () => { if (action === 't') clear(); if (mode.value === 'rest') { mode.value = 'idle'; describe(); } pause(running); };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || document.querySelector('dialog')!.open || (e.target as Element)?.matches('button,input,select')) return;
    e.preventDefault(); play.click();
  });
  scrub.oninput = () => { clear(); pause(true); clock = Number(scrub.value)*period(); };
  window.addEventListener('resize', () => { dirty = true; });
  const layout = new ResizeObserver(() => { dirty = true; });
  for (const { panel } of cast) layout.observe(panel);
  document.addEventListener('visibilitychange', () => { last = 0; });
  function draw(now: number) {
    const dt = last && running ? Math.min(.09, (now-last)/1000) * Number(speed.value) : 0;
    last = now;
    if (running || dirty) {
      if (running) { clock = (clock + dt) % period(); actionTime += dt; }
      const gesture = action === 'wave' || action === 'nod' ? gestures[action] : undefined;
      if (action && action !== 't' && actionTime > (gesture?.seconds ?? 1.65)) clear();
      for (const { before, player, entry, follow, idle, panel, resize, takeLength } of cast) {
        if (panel.hidden || !resize(view)) continue;
        let values: Values = { ...entry.pose };
        if (mode.value === 'take' && takeLength && entry.take) {
          values = samplePerformance(entry.take, clock * takeLength / period());
        } else if (mode.value === 'hello') {
          const t = clock-0.22, live = waveFor(player.puppet,t);
          const blink = blinkAt(clock-0.04), wink = ease((t-1.35)/0.13)*(1-ease((t-1.68)/0.19));
          values = { ...live, 'eye.left':blink,'eye.right':Math.max(blink,wink),
            'head.roll':(live['head.roll'] ?? 0) + wink*2.6, 'mouth.smile':0.11+0.94*(live['mouth.smile'] ?? 0),
            'body.breath': 0.42-0.42*Math.cos(clock/period()*2*Math.PI) };
        } else if (mode.value !== 'rest') {
          const idleValues = idle.at(clock);
          for (const [id,v] of Object.entries(idleValues) as [keyof Values,number][]) values[id] = (values[id] ?? 0)+v;
          if (mode.value === 'pointer') Object.assign(values, {
            'head.yaw': 27*pointerX, 'head.pitch': 16*pointerY, 'body.yaw': 6*pointerX, 'gaze.x':pointerX, 'gaze.y':pointerY,
          });
        }
        // Keep the underlying take running. Blend into and out of an action
        // even when the button is pressed in the middle of another pose.
        if (action === 't') values = { 'arm.left': entry.tPose, 'arm.right': entry.tPose };
        else if (action === 'wave') values = blendWave(values,before,waveFor(player.puppet,actionTime),actionTime);
        else if (action) {
          const duration = gesture?.seconds ?? 1.65;
          const frame: Values = gesture ? gesture.at(actionTime) :
            action === 'wink' || action === 'laugh' ? expressions[action].values : {};
          const enter = ease(actionTime/0.2);
          const exit = ease((duration-actionTime)/0.36);
          for (const id of parameterIds) {
            if (frame[id] === undefined) continue;
            const base = values[id] ?? 0;
            const goal = frame[id] ?? (id === 'body.breath' ? base : 0);
            const blended = (before[id] ?? 0)*(1-enter) + goal*enter;
            values[id] = base*(1-exit) + blended*exit;
          }
        }
        player.physics = running;
        player.values = follow.towards(clampValues(values), running && mode.value === 'pointer' && !action ? dt : 10);
        player.draw(dt);
      }
      scrub.value = String(clock/period());
      byId('time').textContent = clock.toFixed(1) + ' / ' + period().toFixed(1) + ' s';
      dirty = false;
    }
    requestAnimationFrame(draw);
  }
  chooseView(mode.value === 'hello' ? 'hands' : 'full'); describe(); pause(matchMedia('(prefers-reduced-motion: reduce)').matches);
  draw(performance.now()); loading.hidden = true;
}

void start().catch((e: unknown) => { loading.textContent = e instanceof Error ? e.message : 'Unable to open this puppet.'; });

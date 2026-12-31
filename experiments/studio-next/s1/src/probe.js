// Injected before the studio starts. Reports through the window title.
(() => {
  if (window.top !== window || window.__probe) return; window.__probe = true;
  try { sessionStorage.setItem('morphora.intro.seen', '1'); } catch {}
  const out = { origin: location.origin, agent: navigator.userAgent, secure: isSecureContext, isolated: self.crossOriginIsolated, sharedMemory: typeof SharedArrayBuffer !== 'undefined', cores: navigator.hardwareConcurrency };
  let draws = 0; for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = WebGL2RenderingContext.prototype[n]; WebGL2RenderingContext.prototype[n] = function (...a) { draws++; return f.apply(this, a); }; }
  const errors = []; const warn = console.error; console.error = (...a) => { errors.push('console ' + a.map(String).join(' ').slice(0, 200)); warn(...a); }; addEventListener('error', (e) => errors.push(String(e.message))); addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const threads = async () => {
    if (!out.sharedMemory) return 'no shared memory';
    // A worker adds 1 to shared WebAssembly memory with an atomic instruction.
    const wasm = Uint8Array.from([0,97,115,109,1,0,0,0,1,4,1,96,0,0,2,9,1,1,101,1,109,2,3,1,1,3,2,1,0,7,5,1,1,102,0,0,10,13,1,11,0,65,0,65,1,254,30,2,0,26,11]);
    const memory = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true });
    const url = URL.createObjectURL(new Blob(['onmessage=async({data:[m,memory]})=>{try{const{instance}=await WebAssembly.instantiate(m,{e:{m:memory}});for(let i=0;i<1000;i++)instance.exports.f();postMessage("ok")}catch(e){postMessage(String(e))}}'], { type: 'text/javascript' }));
    const all = await Promise.all(Array.from({ length: 4 }, () => new Promise((r) => { const w = new Worker(url); w.onmessage = (e) => r(e.data); w.onerror = (e) => r('worker ' + e.message); w.postMessage([wasm, memory]); setTimeout(() => r('timeout'), 5000); })));
    return all.every((a) => a === 'ok') ? new Int32Array(memory.buffer)[0] : all[0];
  };
  const gpu = async () => {
    if (!navigator.gpu) return { present: false };
    try {
      const adapter = await navigator.gpu.requestAdapter(); if (!adapter) return { present: true, adapter: null };
      const device = await adapter.requestDevice(), n = 1 << 20, usage = GPUBufferUsage;
      const buffer = device.createBuffer({ size: n * 4, usage: usage.STORAGE | usage.COPY_SRC }), read = device.createBuffer({ size: n * 4, usage: usage.COPY_DST | usage.MAP_READ });
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: '@group(0) @binding(0) var<storage,read_write> v: array<u32>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i: vec3u) { v[i.x] = i.x * 3u; }' }) } });
      const start = performance.now(), e = device.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipeline); p.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] })); p.dispatchWorkgroups(n / 64); p.end(); e.copyBufferToBuffer(buffer, 0, read, 0, n * 4); device.queue.submit([e.finish()]);
      await read.mapAsync(1); const got = new Uint32Array(read.getMappedRange())[12345];
      return { present: true, adapter: adapter.info?.vendor + ' ' + adapter.info?.architecture, compute: got === 37035, ms: performance.now() - start };
    } catch (e) { return { present: true, error: String(e) }; }
  };
  const frames = (ms) => new Promise((done) => { const t = []; let last = performance.now(); const end = last + ms, tick = (now) => { const n = performance.now(); t.push(n - last); last = n; n < end ? requestAnimationFrame(tick) : done(t); }; requestAnimationFrame(tick); });
  addEventListener('load', async () => {
    try {
      const c = document.createElement('canvas').getContext('webgl2'), info = c?.getExtension('WEBGL_debug_renderer_info'); out.webgl2 = !!c; out.renderer = c && c.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : 7937);
      out.webgpu = await gpu(); out.threads = await threads();
      if (location.hash !== '#/studio') location.hash = '#/studio';
      const find = async (id) => { for (let i = 0; i < 60; i++) { const e = document.querySelector(`[data-testid=${id}]`); if (e && !e.disabled) return e; await wait(250); } throw Error('missing ' + id); };
      (await find('home-create-character')).click(); (await find('choose-archetype-male')).click();
      const began = performance.now(); let stats = ''; for (let i = 0; i < 60 && !/Bones 62/.test(stats); i++) { await wait(250); stats = document.querySelector('[data-testid=render-stats-bar]')?.textContent ?? ''; }
      out.stats = stats; out.loadMs = Math.round(performance.now() - began); await wait(3000);
      // Turn the camera during the measurement, so every frame has to be drawn.
      const canvas = document.querySelector('[data-testid=viewport-container] canvas'), box = canvas.getBoundingClientRect(), send = (type, x) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: box.y + box.height / 2 }));
      out.canvas = [canvas.width, canvas.height]; let x = box.x + box.width / 2; send('pointerdown', x); const drag = setInterval(() => send('pointermove', (x += 2)), 16);
      draws = 0; const t = (await frames(8000)).slice(5).sort((a, b) => a - b); out.frames = { count: t.length, fps: Math.round(10000 / (t.reduce((a, b) => a + b, 0) / t.length)) / 10, median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], worst: t.at(-1), drawsPerFrame: Math.round(10 * draws / t.length) / 10 };
      clearInterval(drag); send('pointerup', x);
      out.visible = document.visibilityState; out.pixels = [innerWidth, innerHeight, devicePixelRatio];
    } catch (e) { errors.push('probe ' + e); out.page = { url: location.href, text: document.body.innerText.slice(0, 200), ids: [...document.querySelectorAll('[data-testid]')].slice(0, 20).map((e) => e.dataset.testid) }; }
    out.errors = errors.slice(0, 5); document.title = 'S1RESULT' + JSON.stringify(out);
  });
})();

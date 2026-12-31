import React, { useEffect, useRef, useState } from 'react';

/** Studio cast artwork with a WebGL liquid reveal. The poster also covers reduced motion. */
export interface ReelSlide {
  id: string;
  label: string;
  poster: string;
  /** Horizontal subject position for portrait crops, from 0 to 1. */
  focus?: number;
  /** Optional clip; slides without one use their poster with a slow push-in. */
  video?: string;
}

const base = import.meta.env.BASE_URL;
const media = (name: string) => `${base}site/hero/${name}`;

export const HERO_SLIDES: ReelSlide[] = [
  { id: 'naruto', focus: 0.78, label: 'Naruto', poster: media('naruto.webp') },
  { id: 'sakura', focus: 0.62, label: 'Sakura', poster: media('sakura.webp') },
  { id: 'kakashi', focus: 0.74, label: 'Kakashi', poster: media('kakashi.webp') },
  { id: 'itachi', focus: 0.64, label: 'Itachi', poster: media('itachi.webp') },
];

/** The first poster at 40 px wide, inlined: the hero is never empty while the picture downloads. */
const FIRST_LOOK =
  'data:image/webp;base64,UklGRjwBAABXRUJQVlA4IDABAACwBwCdASooABcAPxFytFKsJiUiqrgMAYAiCWwAsR9HREdjOzBq9vEA1cgOIfo87zmVFGmOjVAdthpkCn0LXGl0IPer7unAAPIxdB8j6LJFWr03RRDRpqrpyTmt+euvOjAaZSLZN+rjwT742rBD5862Tvel9/PcNx5o/34cIsk4vDVYpbf62mTPWTw+H/VClXkcL9lSwq6eHsB2RQpUDsbAp0Ian6bHHMVDOQbAkM6Bk5Qs5M9m0zlGB0sz++Dx9pb0YxuHE/2xkcV+Qn1ijq8FXcnMVqQ+dMRtWrrVcOnGWneoHZIMficfYJSKB9oUZ8gISCY5fpPqBMgbu62DEty/zLK3Qyg0AQQKpkqwM41/b9nyqLloRrwekD0yy4nP7+cjeBOrs05QWSzdB466TAAA';

const TRANSITION_S = 1.65;
const POSTER_HOLD_S = 8;

const vertex = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

/** Pointer ink: a cheap self-advecting field. RG = velocity, B = ink amount. */
const simFragment = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uPoint;
uniform vec2 uVel;
uniform float uSplat;
uniform float uRadius;
uniform float uAspect;
uniform float uTime;
void main() {
  vec4 here = texture2D(uPrev, vUv);
  vec2 v0 = here.rg * 2.0 - 1.0;
  vec4 adv = texture2D(uPrev, vUv - v0 * 0.012);
  vec2 v = adv.rg * 2.0 - 1.0;
  float ink = adv.b;
  // Curl the flow a little so the trail swirls like liquid.
  float a = sin(vUv.y * 18.0 + uTime * 1.3) * 0.4;
  v = mat2(cos(a * 0.06), -sin(a * 0.06), sin(a * 0.06), cos(a * 0.06)) * v;
  v = sign(v) * max(abs(v) * 0.968 - 0.006, 0.0);
  ink = max(ink - max(ink * 0.045, 0.009), 0.0);
  vec2 d = vUv - uPoint;
  d.x *= uAspect;
  float g = exp(-dot(d, d) / uRadius) * uSplat;
  v = clamp(v + uVel * g, -1.0, 1.0);
  ink = clamp(ink + g, 0.0, 1.0);
  gl_FragColor = vec4(v * 0.5 + 0.5, ink, 1.0);
}`;

const fragment = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA;
uniform sampler2D uB;
uniform vec2 uRes;
uniform vec2 uSizeA;
uniform vec2 uSizeB;
uniform float uP;
uniform float uTime;
uniform vec2 uFocus;
uniform float uZoomA;
uniform float uZoomB;
uniform sampler2D uInk;
uniform vec2 uOrigin;
uniform float uRadial;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return v;
}
// Cover-fit, keeping the subject (right of centre) in frame on tall screens. Vertically the crop
// hangs from near the top, so heads stay in frame on wide screens and during the push-in.
vec2 cover(vec2 uv, vec2 tex, float zoom, float focus) {
  float rs = uRes.x / uRes.y, rt = tex.x / max(tex.y, 1.0);
  vec2 s = (rs > rt ? vec2(1.0, rt / rs) : vec2(rs / rt, 1.0)) / zoom;
  vec2 c = vec2(rs > rt ? 0.5 : mix(0.5, focus, 1.0 - s.x), 1.0 - s.y * 0.5 - (1.0 - s.y) * 0.12);
  return (uv - 0.5) * s + c;
}
vec3 sampleRgb(sampler2D t, vec2 uv, vec2 size, vec2 shift, float zoom, float focus) {
  vec2 a = cover(uv, size, zoom, focus);
  return vec3(texture2D(t, a + shift).r, texture2D(t, a).g, texture2D(t, a - shift).b);
}
void main() {
  vec4 trail = texture2D(uInk, vUv);
  float ink = smoothstep(0.02, 0.85, trail.b);
  // Keep settled areas sharp and skip the multi-octave field between transitions.
  if (uP == 0.0 && ink == 0.0) {
    gl_FragColor = texture2D(uA, cover(vUv, uSizeA, uZoomA, uFocus.x));
    return;
  }

  vec2 aspect = uRes / uRes.y;
  vec2 pos = vUv * aspect;
  vec2 origin = mix(vec2(0.5), uOrigin, uRadial);
  float reach = length(max(origin, 1.0 - origin) * aspect);
  float radius = length((vUv - origin) * aspect) / reach;
  // Two scales of turbulent flow break up the spreading edge into islands.
  vec2 flow = vec2(fbm(pos * 4.4 + uTime * 0.14), fbm(pos * 5.2 - uTime * 0.19 + 8.0)) - 0.5;
  float pool = fbm(pos * 6.5 + flow * 2.4 + uTime * 0.12) - 0.48;
  float progress = 1.0 - pow(1.0 - uP, 1.55);
  float wave = sin(3.141593 * uP);
  float front = radius - progress * 1.12 + wave * (pool * 0.54 + flow.x * 0.24);
  float edge = (1.0 - smoothstep(0.0, 0.24, abs(front))) * min(1.0, wave * 4.0);
  float amount = max(edge, ink * 0.64);
  vec2 refractUv = (flow * 0.18 * amount + (trail.rg - 0.5) * ink * 0.07) / aspect;
  vec2 split = (flow + vec2(0.32, 0.14)) * 0.015 * amount / aspect;
  vec3 a = sampleRgb(uA, vUv + refractUv, uSizeA, split, uZoomA, uFocus.x);
  vec3 b = sampleRgb(uB, vUv - refractUv, uSizeB, -split, uZoomB, uFocus.y);
  float reveal = (1.0 - smoothstep(-0.038, 0.038, front)) * smoothstep(0.0, 0.05, uP);
  vec3 color = mix(a, b, reveal);
  // Thin film interference follows the contour, leaving the rest of the art untouched.
  float phase = 98.0 * front + 14.0 * pool + 6.0 * dot(color, vec3(0.333));
  vec3 spectrum = 0.5 + 0.5 * cos(phase + vec3(0.0, 2.09, 4.19));
  color = mix(color, spectrum, amount * amount * 0.34);
  gl_FragColor = vec4(color, 1.0);
}`;

type Source = HTMLVideoElement | HTMLImageElement;

function sourceSize(s: Source | null): [number, number] {
  if (!s) return [16, 9];
  if (s instanceof HTMLVideoElement) return [s.videoWidth || 16, s.videoHeight || 9];
  return [s.naturalWidth || 16, s.naturalHeight || 9];
}

function ready(s: Source | null) {
  if (!s) return false;
  return s instanceof HTMLVideoElement ? s.readyState >= 2 : s.complete && s.naturalWidth > 0;
}

export const HeroReel: React.FC<{
  slides?: ReelSlide[];
  className?: string;
}> = ({ slides = HERO_SLIDES, className }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const control = useRef<{
    advance: () => void;
    setPaused: (p: boolean) => void;
  } | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [live, setLive] = useState(false);
  const [reduced] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const surface: HTMLElement = canvas.closest('section') ?? canvas;
    const stills = () => {
      const advance = () => setIndex((i) => (i + 1) % slides.length);
      const tap = (e: MouseEvent) => {
        if (!(e.target as Element).closest('a,button,input,[role="button"]')) advance();
      };
      control.current = { advance, setPaused: () => {} };
      surface.addEventListener('click', tap);
      return () => {
        control.current = null;
        surface.removeEventListener('click', tap);
      };
    };
    if (reduced) return stills();
    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    });
    if (!gl) return stills();

    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const useVideo =
      !conn?.saveData &&
      window.matchMedia('(min-width: 640px)').matches &&
      !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"');

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const link = (frag: string) => {
      const pr = gl.createProgram()!;
      gl.attachShader(pr, compile(gl.VERTEX_SHADER, vertex));
      gl.attachShader(pr, compile(gl.FRAGMENT_SHADER, frag));
      gl.bindAttribLocation(pr, 0, 'aPos');
      gl.linkProgram(pr);
      return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
    };
    const prog = link(fragment);
    const sim = link(simFragment);
    if (!prog || !sim) return stills();
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uni = {
      res: u('uRes'),
      sizeA: u('uSizeA'),
      sizeB: u('uSizeB'),
      p: u('uP'),
      time: u('uTime'),
      focus: u('uFocus'),
      zoomA: u('uZoomA'),
      zoomB: u('uZoomB'),
      origin: u('uOrigin'),
      radial: u('uRadial'),
    };
    gl.uniform1i(u('uA'), 0);
    gl.uniform1i(u('uB'), 1);
    gl.uniform1i(u('uInk'), 2);
    const su = (n: string) => gl.getUniformLocation(sim, n);
    const simUni = {
      prev: su('uPrev'),
      point: su('uPoint'),
      vel: su('uVel'),
      splat: su('uSplat'),
      radius: su('uRadius'),
      aspect: su('uAspect'),
      time: su('uTime'),
    };

    const makeTex = (unit: number) => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([7, 6, 11, 255]));
      return t;
    };
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const texA = makeTex(0);
    const texB = makeTex(1);

    // Ink ping-pong targets at a fraction of the canvas size.
    const inkTargets = [0, 1].map(() => {
      const tex = gl.createTexture()!;
      const fbo = gl.createFramebuffer()!;
      return { tex, fbo };
    });
    let inkW = 0;
    let inkH = 0;
    let inkRead = 0;
    const sizeInk = (w: number, h: number) => {
      const iw = Math.max(32, Math.round(w / 4));
      const ih = Math.max(32, Math.round(h / 4));
      if (iw === inkW && ih === inkH) return;
      inkW = iw;
      inkH = ih;
      for (const t of inkTargets) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, iw, ih, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
        gl.clearColor(0.5, 0.5, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };

    // Pointer state, in canvas UV (y up).
    const pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, moved: false, splat: 0, radius: 0.007 };
    let lastMove = 0;
    let clickOrigin: [number, number] = [0.5, 0.5];
    let radial = 0;

    // Per-slide media, created lazily: the poster first, then the clip.
    const retries: number[] = [];
    const posters: Array<HTMLImageElement | null> = slides.map(() => null);
    const videos: Array<HTMLVideoElement | null> = slides.map(() => null);
    const poster = (i: number) => {
      if (!posters[i]) {
        const img = new Image();
        img.decoding = 'async';
        // A dropped connection must not leave a slide empty for the whole visit.
        let tries = 0;
        img.onerror = () => {
          if (tries++ < 3) retries.push(window.setTimeout(() => (img.src = slides[i]!.poster), 700 * 2 ** tries));
        };
        img.src = slides[i]!.poster;
        posters[i] = img;
      }
      return posters[i]!;
    };
    const failed = new Set<number>();
    const video = (i: number) => {
      if (!useVideo || !slides[i]!.video || failed.has(i)) return null;
      if (!videos[i]) {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.crossOrigin = 'anonymous';
        v.setAttribute('muted', '');
        v.src = slides[i]!.video!;
        v.onerror = () => {
          failed.add(i);
          videos[i] = null;
        };
        videos[i] = v;
      }
      return videos[i];
    };
    const source = (i: number): Source => {
      const v = video(i);
      return v && ready(v) ? v : poster(i);
    };

    let cur = 0;
    let next = -1;
    let queuedTap: [number, number] | undefined;
    let transStart = 0;
    const transDur = TRANSITION_S * 1000;
    let slideStart = performance.now();
    let isPaused = false;
    let inView = true;
    let visible = true;
    let frame = 0;
    let shown = false;
    let lastUploadA: Source | null = null;
    let lastUploadB: Source | null = null;
    const startTime = performance.now();

    const playFrom0 = (i: number) => {
      const v = video(i);
      if (!v) return;
      try {
        v.currentTime = 0;
      } catch {
        /* not seekable yet */
      }
      v.play().catch(() => undefined);
    };
    const stop = (i: number) => videos[i]?.pause();

    // The first picture gets the whole connection. The others follow, so a tap never waits on the network.
    const rest = () => slides.forEach((_, i) => poster(i));
    const first = poster(0);
    if (first.complete && first.naturalWidth) rest();
    else first.addEventListener('load', rest, { once: true });
    playFrom0(0);
    video(1 % slides.length);

    const begin = (to: number, now: number, origin?: [number, number]) => {
      if (next !== -1) {
        // Finish the current reveal before answering a second tap, without snapping.
        if (origin) queuedTap = origin;
        return;
      }
      if (to === cur) return;
      next = to;
      radial = origin ? 1 : 0;
      if (origin) clickOrigin = origin;
      transStart = now;
      poster(to);
      playFrom0(to);
    };

    const holdFor = (i: number) => {
      const v = videos[i];
      if (v && v.duration && Number.isFinite(v.duration)) return Math.max(3, v.duration - TRANSITION_S - 0.15);
      return POSTER_HOLD_S;
    };

    const upload = (unit: number, src: Source, isVideo: boolean, last: Source | null) => {
      if (!ready(src)) return last;
      if (!isVideo && src === last) return last;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, unit === 0 ? texA : texB);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return src;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.min(2400, Math.round(canvas.clientWidth * dpr));
      const h = Math.min(1600, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    const tick = (now: number) => {
      frame = 0;
      resize();
      sizeInk(canvas.width, canvas.height);

      // 1. Advance the ink field, splatting where the pointer moved.
      gl.useProgram(sim);
      gl.viewport(0, 0, inkW, inkH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, inkTargets[1 - inkRead]!.fbo);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, inkTargets[inkRead]!.tex);
      gl.uniform1i(simUni.prev, 2);
      gl.uniform2f(simUni.point, pointer.x, pointer.y);
      gl.uniform2f(simUni.vel, pointer.vx, pointer.vy);
      gl.uniform1f(simUni.splat, pointer.splat);
      gl.uniform1f(simUni.radius, pointer.radius);
      gl.uniform1f(simUni.aspect, canvas.width / Math.max(1, canvas.height));
      gl.uniform1f(simUni.time, (now - startTime) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      inkRead = 1 - inkRead;
      pointer.splat = 0;
      pointer.vx *= 0.5;
      pointer.vy *= 0.5;
      pointer.radius = 0.007;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, inkTargets[inkRead]!.tex);
      if (!isPaused) {
        if (next === -1 && (now - slideStart) / 1000 > holdFor(cur)) begin((cur + 1) % slides.length, now);
      }
      let p = 0;
      if (next !== -1) {
        if (!ready(source(next))) transStart = now;
        p = Math.max(0, Math.min(1, (now - transStart) / transDur));
        if (p >= 1) {
          stop(cur);
          cur = next;
          next = -1;
          p = 0;
          slideStart = now;
          if (isPaused) pausedAt = now;
          if (queuedTap) {
            begin((cur + 1) % slides.length, now, queuedTap);
            queuedTap = undefined;
          }
          video((cur + 1) % slides.length);
          setIndex(cur);
        }
      }
      const a = source(cur);
      const b = next === -1 ? a : source(next);
      lastUploadA = upload(0, a, a instanceof HTMLVideoElement, lastUploadA);
      lastUploadB = upload(1, b, b instanceof HTMLVideoElement, lastUploadB);
      const [aw, ah] = sourceSize(a);
      const [bw, bh] = sourceSize(b);
      gl.uniform2f(uni.res, canvas.width, canvas.height);
      gl.uniform2f(uni.sizeA, aw, ah);
      gl.uniform2f(uni.sizeB, bw, bh);
      gl.uniform1f(uni.p, p);
      gl.uniform1f(uni.time, (now - startTime) / 1000);
      gl.uniform2f(uni.focus, slides[cur]!.focus ?? 0.68, slides[next === -1 ? cur : next]!.focus ?? 0.68);
      gl.uniform2f(uni.origin, clickOrigin[0], clickOrigin[1]);
      gl.uniform1f(uni.radial, radial);
      // Stills drift in slowly; clips already carry their own camera move.
      const kb = (src: Source, since: number) =>
        src instanceof HTMLVideoElement ? 1 : 1 + 0.035 * Math.min(1, Math.max(0, since) / 9000);
      gl.uniform1f(uni.zoomA, kb(a, now - slideStart));
      gl.uniform1f(uni.zoomB, kb(b, next === -1 ? now - slideStart : now - transStart));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!shown && ready(a)) {
        shown = true;
        setLive(true);
      }
      if (progressRef.current) {
        const prog = next === -1 ? Math.min(1, progressSec(now) / holdFor(cur)) : 1;
        progressRef.current.style.setProperty('--reel-p', prog.toFixed(3));
      }
      if (visible) frame = requestAnimationFrame(tick);
    };

    let pausedAt = 0;
    const progressSec = (now: number) => ((isPaused ? pausedAt : now) - slideStart) / 1000;

    control.current = {
      advance: () => begin((cur + 1) % slides.length, performance.now(), [0.5, 0.5]),
      setPaused: (pz) => {
        isPaused = pz;
        const now = performance.now();
        if (pz) {
          pausedAt = now;
          videos[cur]?.pause();
        } else {
          slideStart += now - pausedAt;
          videos[cur]?.play().catch(() => undefined);
        }
      },
    };

    const wake = () => {
      if (!frame && visible) frame = requestAnimationFrame(tick);
    };

    // The whole hero is the surface: the copy and buttons sit above the canvas.
    const toUv = (e: PointerEvent | MouseEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / Math.max(1, r.width), 1 - (e.clientY - r.top) / Math.max(1, r.height)];
    };
    const onMove = (e: PointerEvent) => {
      const [x, y] = toUv(e);
      const now = performance.now();
      const dt = Math.max(8, now - (lastMove || now - 16));
      lastMove = now;
      const dx = x - pointer.x;
      const dy = y - pointer.y;
      pointer.x = x;
      pointer.y = y;
      if (!pointer.moved) {
        pointer.moved = true;
        return;
      }
      const speed = Math.hypot(dx, dy) / dt;
      pointer.vx = Math.max(-1, Math.min(1, (dx / dt) * 60));
      pointer.vy = Math.max(-1, Math.min(1, (dy / dt) * 60));
      pointer.splat = Math.min(1, pointer.splat + 0.16 + speed * 55);
    };
    const onLeave = () => {
      pointer.moved = false;
    };
    // Use click so a touch scroll never advances the artwork.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if ((e.target as Element | null)?.closest('a,button,input,[role="button"]')) return;
      const [x, y] = toUv(e);
      pointer.x = x;
      pointer.y = y;
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.splat = 1;
      pointer.radius = 0.012;
      begin((cur + 1) % slides.length, performance.now(), [x, y]);
    };
    surface.addEventListener('pointermove', onMove);
    surface.addEventListener('pointerleave', onLeave);
    surface.addEventListener('click', onClick);
    const io = new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting;
      visible = inView && !document.hidden;
      if (visible) {
        if (!isPaused) videos[cur]?.play().catch(() => undefined);
        wake();
      } else {
        videos.forEach((v) => v?.pause());
      }
    });
    io.observe(canvas);
    const onVis = () => {
      visible = inView && !document.hidden;
      if (visible) wake();
    };
    document.addEventListener('visibilitychange', onVis);
    // The poster underneath takes over if the browser drops the GPU context.
    const onLost = () => {
      visible = false;
      cancelAnimationFrame(frame);
      setLive(false);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    wake();

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      surface.removeEventListener('pointermove', onMove);
      surface.removeEventListener('pointerleave', onLeave);
      surface.removeEventListener('click', onClick);
      canvas.removeEventListener('webglcontextlost', onLost);
      first.removeEventListener('load', rest);
      retries.forEach((t) => window.clearTimeout(t));
      control.current = null;
      videos.forEach((v) => {
        if (!v) return;
        v.pause();
        v.removeAttribute('src');
        v.load();
      });
      gl.deleteTexture(texA);
      gl.deleteTexture(texB);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteProgram(sim);
      inkTargets.forEach((t) => {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fbo);
      });
    };
  }, [reduced, slides]);

  const togglePause = () => {
    setPaused((p) => {
      control.current?.setPaused(!p);
      return !p;
    });
  };

  return (
    <>
      <div className={className}>
        {/* Poster underneath: what shows before WebGL is ready, without it, or with reduced motion. */}
        <div
          aria-hidden="true"
          data-testid="hero-first-look"
          className="absolute inset-0 bg-cover"
          style={{ backgroundImage: `url("${FIRST_LOOK}")`, backgroundPosition: `${(slides[0]!.focus ?? 0.68) * 100}% 12%` }}
        />
        <img
          src={slides[index]!.poster}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          style={{ objectPosition: `${(slides[index]!.focus ?? 0.68) * 100}% 12%` }}
          className={`hero-reel-poster absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${live ? 'opacity-0' : 'opacity-100'}`}
        />
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          data-testid="hero-reel"
          className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${live ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      <div ref={progressRef} className="contents">
        {live && (
          <button
            type="button"
            onClick={togglePause}
            className="sr-only z-20 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-[#120b22] focus:not-sr-only focus:absolute focus:bottom-6 focus:right-6"
          >
            {paused ? 'Play the background animation' : 'Pause the background animation'}
          </button>
        )}
        <button
          type="button"
          onClick={() => control.current?.advance()}
          className="sr-only z-20 rounded-full bg-white px-4 py-2 text-sm text-[#272038] focus:not-sr-only focus:absolute focus:bottom-6 focus:right-6"
        >
          Next artwork
        </button>
        <p className="sr-only" aria-live="polite">
          {slides[index]!.label}
        </p>
      </div>
    </>
  );
};

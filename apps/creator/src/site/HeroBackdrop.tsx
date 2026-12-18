import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Procedural night skyline in the Morphora palette: drifting magenta/violet
 * haze, three parallax layers of towers with lit windows, fog and film grain.
 * One shader drawn as two layers so the hero wordmark can sit between the sky
 * and the nearest towers — no image assets. Pauses off-screen and renders a
 * single still frame when the user prefers reduced motion.
 */
const fragment = /* glsl */ `
  precision highp float;
  uniform vec2 uRes;      // canvas size in device pixels
  uniform float uFrac;    // share of the hero's height this canvas covers (from the bottom)
  uniform float uLayer;   // 0 = sky + distant city, 1 = near towers + fog (transparent elsewhere)
  uniform float uTime;
  uniform float uScroll;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // One layer of towers. Returns (coverage, window light) at uv.
  vec2 skyline(vec2 uv, float width, float base, float range, float seed, float shift) {
    float x = uv.x / width + shift;
    float id = floor(x);
    float local = fract(x);
    float h = base + range * pow(hash(id + seed), 1.6);
    float isSpire = step(0.86, hash(id * 3.1 + seed)) * step(abs(local - 0.5), 0.06);
    float gap = step(0.06, local) * step(local, 0.94);
    float body = max(step(uv.y, h) * gap, step(uv.y, h + 0.08 * range) * isSpire);
    vec2 cell = vec2(local * 7.0, uv.y / (width * 0.16));
    vec2 cid = floor(cell);
    vec2 cf = fract(cell);
    float window = step(0.25, cf.x) * step(cf.x, 0.75) * step(0.3, cf.y) * step(cf.y, 0.7);
    float lit = step(0.72, hash2(cid + id * 17.0 + seed));
    lit *= 0.65 + 0.35 * sin(uTime * 0.6 + hash2(cid * 1.7 + id) * 40.0);
    return vec2(body, body * window * lit * step(uv.y, h - 0.01));
  }

  void main() {
    // Work in the whole hero's coordinates so both layers line up exactly.
    vec2 uv = vec2(vUv.x, vUv.y * uFrac);
    float heroH = uRes.y / max(uFrac, 0.001);
    float aspect = uRes.x / max(heroH, 1.0);
    vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);
    float horizon = 0.08 + uScroll * 0.05;
    vec2 sUv = vec2(p.x + 3.0, uv.y - horizon);
    float grain = (hash2(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.035;
    float vignette = 1.0 - 0.55 * pow(length((uv - vec2(0.5, 0.55)) * vec2(1.1, 1.3)), 2.2);
    float fog = smoothstep(0.32, 0.0, uv.y - horizon * 0.5);

    if (uLayer < 0.5) {
      // Sky: near-black top, deep violet toward the horizon.
      vec3 col = mix(vec3(0.09, 0.03, 0.16), vec3(0.015, 0.012, 0.03), smoothstep(0.2, 1.0, uv.y));
      float t = uTime * 0.05;
      vec2 m = vec2(0.21 * aspect + 0.18 * sin(t * 1.3), 0.46 + 0.06 * cos(t));
      vec2 v = vec2(-0.22 * aspect + 0.12 * cos(t * 0.9), 0.64 + 0.05 * sin(t * 1.1));
      float gm = exp(-pow(length((p - m) * vec2(0.9, 1.4)), 2.0) * 3.2);
      float gv = exp(-pow(length((p - v) * vec2(1.0, 1.2)), 2.0) * 3.5);
      col += vec3(0.88, 0.16, 0.86) * gm * 0.95;
      col += vec3(0.36, 0.22, 1.0) * gv * 0.75;

      vec3 haze = vec3(0.32, 0.12, 0.46);
      vec2 far = skyline(sUv, 0.055, 0.12, 0.22, 3.0, uTime * 0.002 + uScroll * 0.2);
      vec2 mid = skyline(sUv, 0.085, 0.06, 0.28, 11.0, uTime * 0.004 + uScroll * 0.45);
      col = mix(col, mix(haze, vec3(0.12, 0.05, 0.2), 0.35), far.x * 0.75);
      col += vec3(0.95, 0.55, 1.0) * far.y * 0.25;
      col = mix(col, vec3(0.07, 0.03, 0.12), mid.x * 0.92);
      col += vec3(0.75, 0.45, 1.0) * mid.y * 0.55;
      col = mix(col, vec3(0.42, 0.12, 0.5), fog * 0.3);
      col *= vignette;
      gl_FragColor = vec4(max(col + grain, 0.0), 1.0);
      return;
    }

    // Foreground: near towers stand in front of the wordmark, wrapped in fog.
    vec2 near = skyline(sUv, 0.13, -0.02, 0.22, 29.0, uTime * 0.006 + uScroll * 0.8);
    vec3 tower = vec3(0.025, 0.015, 0.045) + vec3(1.0, 0.42, 0.92) * near.y * 0.8;
    float a = near.x;
    vec3 rgb = tower * a;                       // premultiplied
    float f = fog * 0.5;
    rgb = rgb * (1.0 - f) + vec3(0.42, 0.12, 0.5) * f;
    a = a + f * (1.0 - a);
    vec3 street = vec3(0.9, 0.2, 0.85) * exp(-uv.y * 9.0) * 0.2;
    rgb += street;
    a = max(a, clamp(length(street) * 1.5, 0.0, 1.0));
    rgb *= vignette;
    rgb += grain * a;
    gl_FragColor = vec4(max(rgb, 0.0), a);
  }
`;

interface HeroBackdropProps {
  className?: string;
  /** `back`: sky and distant city. `front`: near towers and fog on a transparent canvas. */
  layer?: 'back' | 'front';
  /** Share of the hero's height the canvas covers, measured from the bottom (front layer). */
  heightFraction?: number;
}

export const HeroBackdrop: React.FC<HeroBackdropProps> = ({ className, layer = 'back', heightFraction = 1 }) => {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: layer === 'front', premultipliedAlpha: true, powerPreference: 'low-power' });
    } catch {
      return; // No WebGL: the CSS gradient behind the canvas stays visible.
    }
    // Adaptive quality: start sharp, step the resolution down on slow devices.
    let pixelRatio = Math.min(window.devicePixelRatio, 1.5);
    renderer.setPixelRatio(pixelRatio);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.className = 'block h-full w-full';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const uniforms = {
      uRes: { value: new THREE.Vector2(1, 1) },
      uFrac: { value: heightFraction },
      uLayer: { value: layer === 'front' ? 1 : 0 },
      uTime: { value: 8 },
      uScroll: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: fragment,
      depthTest: false,
      depthWrite: false,
      transparent: layer === 'front',
      premultipliedAlpha: true,
    });
    if (layer === 'front') renderer.setClearColor(0x000000, 0);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    scene.add(quad);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // The landing page scrolls inside its own container, not the window.
    const scroller: HTMLElement | Window = host.closest<HTMLElement>('.site') ?? window;
    const scrollTop = () => (scroller instanceof Window ? scroller.scrollY : scroller.scrollTop);
    let visible = true;
    let frame = 0;
    const started = performance.now();
    let sampleStart = 0;
    let samples = 0;
    let skipEvery = 1; // 2 = render every other frame once resolution is at its floor
    let tickCount = 0;

    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      renderer.setSize(Math.max(1, width), Math.max(1, height), false);
      uniforms.uRes.value.set(width * renderer.getPixelRatio(), height * renderer.getPixelRatio());
      if (reduceMotion.matches) renderer.render(scene, camera);
    };
    const adapt = (now: number) => {
      if (samples === 0) sampleStart = now;
      samples++;
      // Decide after ~half a second, or 20 frames, whichever comes first.
      if (samples < 3 || (samples < 20 && now - sampleStart < 500)) return;
      const frameMs = (now - sampleStart) / (samples - 1);
      samples = 0;
      if (frameMs < 26) return; // ~40 fps or better: keep the current quality
      if (pixelRatio > 0.5) {
        pixelRatio = Math.max(0.5, pixelRatio * 0.7);
        renderer.setPixelRatio(pixelRatio);
        resize();
      } else {
        skipEvery = 2;
      }
    };
    const tick = (now: number) => {
      frame = 0;
      if (!visible) return;
      if (!reduceMotion.matches) frame = requestAnimationFrame(tick);
      adapt(now);
      if (++tickCount % skipEvery !== 0) return;
      uniforms.uTime.value = 8 + (performance.now() - started) / 1000;
      uniforms.uScroll.value = Math.min(1, scrollTop() / Math.max(1, window.innerHeight));
      renderer.render(scene, camera);
    };
    const kick = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const io = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      samples = 0; // frames while hidden don't count
      if (visible) kick();
    });
    io.observe(host);
    const onScroll = () => {
      if (reduceMotion.matches) return;
      kick();
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    resize();
    kick();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      io.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      quad.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [layer, heightFraction]);

  return (
    <div
      ref={hostRef}
      className={className}
      style={
        layer === 'back'
          ? { background: 'radial-gradient(60% 55% at 65% 45%, #7d1a86 0%, #2a0f4d 45%, #07060b 100%)' }
          : undefined
      }
    />
  );
};

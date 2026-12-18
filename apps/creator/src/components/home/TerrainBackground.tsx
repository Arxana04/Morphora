import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import posterUrl from '../../assets/morphora-hero-bg.jpg';

/**
 * Live wireframe terrain behind the studio home menu: rolling dunes drawn as an
 * anti-aliased grid, fading into the night, with crests catching the brand's
 * violet-to-magenta light and slow drifting motes. Resolution-independent, so it
 * stays crisp on any screen. Falls back to the still poster without WebGL, renders
 * one still frame for reduced motion, and pauses while hidden or off screen.
 */

const terrainVertex = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying float vHeight;
  varying float vDepth;

  // Cheap value noise: smooth, tileable enough for distant dunes.
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }

  float height(vec2 p) {
    float t = uTime * 0.05;
    float h = 0.0;
    // Long swells rolling toward the viewer.
    h += sin(p.x * 0.11 + t * 2.0) * 1.6;
    h += sin(p.y * 0.07 - t * 1.4 + p.x * 0.03) * 2.2;
    // Detail that drifts slowly so the surface breathes.
    h += (noise(p * 0.08 + vec2(t, -t * 0.6)) - 0.5) * 3.4;
    h += (noise(p * 0.22 - vec2(t * 0.7, t)) - 0.5) * 0.9;
    // Rise toward the horizon and the right, like the original dunes.
    h += smoothstep(-10.0, -60.0, p.y) * 5.0 + smoothstep(-5.0, 30.0, p.x) * 2.5;
    return h;
  }

  void main() {
    vec3 pos = position;
    pos.y = height(pos.xz);
    vHeight = pos.y;
    vec4 world = modelMatrix * vec4(pos, 1.0);
    vWorld = world.xyz;
    vec4 view = viewMatrix * world;
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

const terrainFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFog;
  varying vec3 vWorld;
  varying float vHeight;
  varying float vDepth;

  float gridLine(vec2 coord) {
    vec2 g = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  void main() {
    vec2 cell = vWorld.xz / 2.2;
    float line = gridLine(cell);
    float crest = smoothstep(0.5, 6.5, vHeight);

    // Dark violet body, lifted on crests so the dunes read as volumes.
    vec3 base = mix(vec3(0.045, 0.030, 0.085), vec3(0.150, 0.075, 0.260), crest);
    vec3 violet = vec3(0.486, 0.361, 1.0);   // #7C5CFF
    vec3 magenta = vec3(0.878, 0.251, 0.984); // #E040FB
    // A slow band of light travels across the field.
    float pulse = 0.5 + 0.5 * sin(vWorld.x * 0.05 - vWorld.z * 0.03 - uTime * 0.35);
    vec3 lineColor = mix(violet, magenta, crest * 0.7 + pulse * 0.25);
    float lineStrength = line * (0.22 + 0.55 * crest + 0.25 * pulse);

    // Light from behind the dunes (the glow on the horizon) gives them volume.
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (n.y < 0.0) n = -n;
    float rim = pow(clamp(dot(n, normalize(vec3(0.35, 0.55, -1.0))), 0.0, 1.0), 1.5);
    float shade = 0.55 + 0.45 * clamp(n.y, 0.0, 1.0);

    vec3 color = base * shade + lineColor * lineStrength + mix(violet, magenta, 0.35) * rim * 0.22;
    // Distance fog: the far field dissolves into the sky glow instead of ending in a hard ridge.
    float fog = smoothstep(14.0, 95.0, vDepth);
    color = mix(color, uFog, fog * 0.6);
    gl_FragColor = vec4(color, 1.0 - smoothstep(45.0, 110.0, vDepth));
  }
`;

const moteVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y += mod(uTime * (0.15 + aSeed * 0.25) + aSeed * 20.0, 14.0);
    p.x += sin(uTime * 0.2 + aSeed * 6.28) * 1.5;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = (2.0 + aSeed * 3.0) * uPixelRatio * (24.0 / -view.z);
    vAlpha = (0.35 + 0.65 * sin(uTime * 0.8 + aSeed * 40.0) * 0.5 + 0.5) * smoothstep(90.0, 20.0, -view.z);
  }
`;

const moteFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vAlpha;
    gl_FragColor = vec4(vec3(0.78, 0.70, 1.0), a * 0.55);
  }
`;

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export const TerrainBackground: React.FC<{ className?: string }> = ({ className = '' }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!hasWebGL()) {
      setFallback(true);
      return;
    }

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFallback(true);
      return;
    }
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.className = 'absolute inset-0 h-full w-full';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 200);
    camera.position.set(0, 7.5, 22);
    camera.lookAt(6, 3.2, -20);

    const fog = new THREE.Color('#0c0817');
    const terrainMaterial = new THREE.ShaderMaterial({
      vertexShader: terrainVertex,
      fragmentShader: terrainFragment,
      uniforms: { uTime: { value: 0 }, uFog: { value: fog } },
      transparent: true,
    });
    const terrainGeometry = new THREE.PlaneGeometry(220, 160, 220, 160);
    terrainGeometry.rotateX(-Math.PI / 2);
    terrainGeometry.translate(0, 0, -50);
    scene.add(new THREE.Mesh(terrainGeometry, terrainMaterial));

    const count = 140;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 4;
      positions[i * 3 + 2] = -Math.random() * 80 + 10;
      seeds[i] = Math.random();
    }
    const moteGeometry = new THREE.BufferGeometry();
    moteGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    moteGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const moteMaterial = new THREE.ShaderMaterial({
      vertexShader: moteVertex,
      fragmentShader: moteFragment,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.Points(moteGeometry, moteMaterial));

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the horizon framing on tall phones.
      camera.fov = w / h < 1 ? 68 : 52;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    // Gentle parallax toward the pointer.
    const target = { x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      target.x = e.clientX / window.innerWidth - 0.5;
      target.y = e.clientY / window.innerHeight - 0.5;
    };
    if (!reduced) window.addEventListener('pointermove', onPointer, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
    });
    io.observe(host);

    const clock = new THREE.Clock();
    let frame = 0;
    const render = () => {
      const t = reduced ? 8 : clock.getElapsedTime() + 8;
      terrainMaterial.uniforms.uTime!.value = t;
      moteMaterial.uniforms.uTime!.value = t;
      camera.position.x += (target.x * 2.2 - camera.position.x) * 0.03;
      camera.position.y += (7.5 - target.y * 1.2 - camera.position.y) * 0.03;
      camera.lookAt(6, 3.2, -20);
      renderer.render(scene, camera);
    };
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (visible && document.visibilityState === 'visible') render();
    };
    if (reduced) render();
    else loop();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointer);
      terrainGeometry.dispose();
      terrainMaterial.dispose();
      moteGeometry.dispose();
      moteMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div ref={hostRef} aria-hidden="true" data-testid="home-terrain" className={`pointer-events-none absolute inset-0 ${className}`}>
      {/* Night sky with a soft brand glow above the horizon, behind the transparent canvas. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 45% at 62% 48%, rgba(124,92,255,0.28), transparent 70%), radial-gradient(40% 30% at 85% 40%, rgba(224,64,251,0.16), transparent 70%), linear-gradient(180deg, #07060b 0%, #0c0817 55%, #0c0817 100%)',
        }}
      />
      {fallback && <img src={posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
};

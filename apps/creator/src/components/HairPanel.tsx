import React, { useState } from 'react';
import type { HairAnimation } from '@character-studio/character-assembler';

const defaults = {
  enabled: true,
  automatic: true,
  gravity: true,
  colliders: false,
  chains: false,
  angle: 105,
  elevation: 0,
  intensity: 0.18,
  stiffness: 1,
  damping: 1,
  steady: false,
};

/** Settings live as long as the hair does, so leaving the section keeps them. */
const chosen = new WeakMap<HairAnimation, typeof defaults>();

export function HairPanel({ hair }: { hair: HairAnimation }) {
  const [state, setState] = useState(chosen.get(hair) ?? defaults);
  function change(patch: Partial<typeof defaults>, reset = false) {
    const next = { ...state, ...patch };
    setState(next);
    chosen.set(hair, next);
    if (reset) hair.reset();
    hair.enabled = next.enabled;
    hair.gravity = next.gravity;
    hair.stiffness = next.stiffness;
    hair.damping = next.damping;
    hair.showChains(next.chains);
    hair.showColliders(next.colliders);
    const wind = hair.preview;
    wind.automatic = next.automatic;
    wind.intensity = next.intensity;
    wind.direction.setFromSphericalCoords(
      1,
      ((90 - next.elevation) * Math.PI) / 180,
      (next.angle * Math.PI) / 180,
    );
    wind.ambient.copy(wind.direction).multiplyScalar(next.steady ? next.intensity : 0);
  }
  function toggle(
    key: 'enabled' | 'automatic' | 'gravity' | 'colliders' | 'chains' | 'steady',
    label: string,
  ) {
    return (
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={state[key]}
          onChange={(e) => change({ [key]: e.target.checked })}
        />
        {label}
      </label>
    );
  }
  function slider(
    key: 'angle' | 'elevation' | 'intensity' | 'stiffness' | 'damping',
    label: string,
    min: number,
    max: number,
    step: number,
  ) {
    return (
      <label>
        {label} · {step === 1 ? state[key] + '°' : Math.round(state[key] * 100) + '%'}
        <input
          className="block w-full"
          type="range"
          min={min}
          max={max}
          step={step}
          value={state[key]}
          onChange={(e) => change({ [key]: +e.target.value })}
        />
      </label>
    );
  }
  return (
    <details data-testid="hair-physics" className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] text-xs text-[var(--ink)]">
      <summary className="cursor-pointer px-3 py-2 font-medium">Hair animation</summary>
      <div className="grid gap-2 px-3 pb-3 accent-[#7C5CFF]">
        {toggle('enabled', 'Enable hair animation')}
        {toggle('automatic', 'Automatic breezes')}
        <button
          type="button"
          disabled={!state.enabled}
          className="rounded bg-[#58478C] py-2 text-white cursor-pointer disabled:opacity-50"
          onClick={() => hair.preview.trigger()}
        >
          Trigger breeze
        </button>
        {toggle('steady', 'Continuous wind')}
        {slider('angle', 'Direction', -180, 180, 1)}
        {slider('elevation', 'Elevation', -90, 90, 1)}
        {slider('intensity', 'Intensity', 0, 1, 0.01)}
        <details>
          <summary className="cursor-pointer py-1">Physics and diagnostics</summary>
          <div className="grid gap-2 py-2">
            {slider('stiffness', 'Stiffness', 0.5, 2, 0.05)}
            {slider('damping', 'Damping', 0.5, 2, 0.05)}
            {toggle('gravity', 'Gravity')}
            {toggle('colliders', 'Show collision spheres')}
            {toggle('chains', 'Show spring chains')}
          </div>
        </details>
        <button type="button" className="text-[var(--accent)] cursor-pointer" onClick={() => change(defaults, true)}>
          Reset hair simulation
        </button>
      </div>
    </details>
  );
}

import { brush } from '../animeModels/bobBrush';
import React from 'react';
import { controls, palette, sections } from '../animeModels/sakuraBob';
import { useCreatorStore } from '../store/useCreatorStore';

export function BobPanel() {
  React.useEffect(
    () => () => {
      brush.tool = 'Off';
      brush.section = 'Front';
    },
    [],
  );
  const settings = useCreatorStore((s) => s.config?.slots.hair?.bob) ?? {};
  const set = useCreatorStore((s) => s.setBob);
  const [section, select] = React.useState('Front');
  const [draft, change] = React.useState<Record<string, number>>({});
  const slider = (key: string) => (
    <label key={key} className="flex justify-between items-center">
      {key}
      <input
        type="range"
        min="-1"
        max="1"
        step=".05"
        className="w-24"
        value={draft[key] ?? Number(settings[key] ?? 0)}
        onChange={(e) => change({ [key]: Number(e.target.value) })}
        onPointerUp={() => commit(key)}
        onKeyUp={() => commit(key)}
        onBlur={() => commit(key)}
      />
    </label>
  );
  function commit(key: string) {
    if (draft[key] === undefined) return;
    set({ ...settings, ...draft });
    change({});
  }
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          brush.tool = 'Off';
          const tool = e.currentTarget.querySelectorAll('select')[1];
          if (tool) tool.value = 'Off';
        }
      }}
      className="space-y-2 text-xs p-2 rounded border border-[#403a51]"
    >
      <summary className="cursor-pointer">Layered Bob</summary>
      {controls.map(slider)}
      {Object.entries(palette).map(([key, value]) => (
        <label key={key} className="flex justify-between">
          {key}
          <input
            type="color"
            value={String(settings[key] ?? value)}
            onChange={(e) => set({ ...settings, [key]: e.target.value })}
          />
        </label>
      ))}
      <select
        className="bg-[#302938]"
        value={section}
        onChange={(e) => {
          brush.section = e.target.value;
          select(e.target.value);
        }}
      >
        {sections.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
      <label className="flex justify-between">
        Sculpt
        <select className="bg-[#302938]" onChange={(e) => (brush.tool = e.target.value)}>
          {['Off', 'Push', 'Pull', 'Smooth', 'Grab'].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        Radius (mm){' '}
        <input
          type="range"
          min={5}
          max={55}
          defaultValue={brush.radius}
          onChange={(e) => (brush.radius = Number(e.target.value))}
        />
      </label>
      <label className="block">
        <input type="checkbox" defaultChecked={brush.mirror} onChange={(e) => (brush.mirror = e.target.checked)} />{' '}
        Symmetry
      </label>
      <p>Click the selected section to sculpt. Drag for Grab.</p>
      {slider(section + ' width')}
      {slider(section + ' length')}
      <button
        onClick={() =>
          set(Object.fromEntries(Object.entries(settings).filter(([key]) => !key.startsWith(section + ' '))))
        }
      >
        Reset section
      </button>
      <button className="block" onClick={() => set({})}>
        Reset bob
      </button>
    </details>
  );
}

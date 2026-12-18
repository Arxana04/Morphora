import React from 'react';
import {
  ArrowUpDown,
  Brush,
  CircleDot,
  Crosshair,
  Expand,
  Hand,
  Layers2,
  Minimize2,
  MousePointer,
  Move,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Ruler,
  Shrink,
  Slash,
  Sparkles,
} from 'lucide-react';
import { useSculptStore } from './useSculptStore';
import type { SculptToolId } from './types';

const SCULPT_TOOLS: Array<{
  id: SculptToolId;
  label: string;
  tip: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'select', label: 'Select', tip: 'Select vertices, edges, faces, or regions (Q)', icon: MousePointer },
  { id: 'grab', label: 'Grab', tip: 'Grab and drag geometry smoothly (G)', icon: Hand },
  { id: 'move', label: 'Move', tip: 'Incremental directional move brush (M)', icon: Move },
  { id: 'inflate', label: 'Inflate', tip: 'Inflate volume along surface normals (I)', icon: Expand },
  { id: 'deflate', label: 'Deflate', tip: 'Deflate volume inward along normals (D)', icon: Shrink },
  { id: 'smooth', label: 'Smooth', tip: 'Volume-aware Taubin smooth (S)', icon: Sparkles },
  { id: 'relax', label: 'Relax', tip: 'Tangential topology relaxation (R)', icon: Layers2 },
  { id: 'flatten', label: 'Flatten', tip: 'Flatten surface toward local fitted plane (F)', icon: ArrowUpDown },
  { id: 'pinch', label: 'Pinch', tip: 'Pinch vertices toward brush center (P)', icon: Minimize2 },
  { id: 'crease', label: 'Crease', tip: 'Carve controlled anatomical crease (C)', icon: Slash },
  { id: 'vertexEdit', label: 'Vertex', tip: 'Numerical XYZ vertex edit', icon: Crosshair },
  { id: 'proportional', label: 'Proport', tip: 'Proportional editing on selected vertices (O)', icon: CircleDot },
  { id: 'mask', label: 'Mask', tip: 'Paint or erase protection mask (K)', icon: Brush },
  { id: 'restore', label: 'Restore', tip: 'Restore brushed region toward reference (T)', icon: RotateCcw },
  { id: 'measure', label: 'Measure', tip: 'Measure distance & surface displacement in mm', icon: Ruler },
];

export const SculptToolbar: React.FC = () => {
  const open = useSculptStore((s) => s.leftToolbarOpen);
  const activeTool = useSculptStore((s) => s.activeTool);
  const set = useSculptStore((s) => s.set);

  if (!open) {
    return (
      <div className="shrink-0 h-full border-r border-[#30333E] bg-[#171920] p-1 flex flex-col items-center">
        <button
          type="button"
          title="Expand Sculpt Tools"
          onClick={() => set({ leftToolbarOpen: true })}
          className="p-1.5 rounded border border-[#30333E] bg-[#1D2029] text-[#B5A2F4] hover:border-[#9275E8] cursor-pointer"
        >
          <PanelLeftOpen className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <aside
      data-testid="sculpt-left-toolbar"
      className="w-16 shrink-0 h-full border-r border-[#30333E] bg-[#171920] flex flex-col items-center py-2 px-1 gap-1 overflow-y-auto select-none"
    >
      <div className="w-full flex items-center justify-between px-1 pb-1 border-b border-[#30333E]/70">
        <span className="text-[9px] font-semibold uppercase tracking-wider text-[#9296A5]">Tools</span>
        <button
          type="button"
          title="Collapse Tools"
          onClick={() => set({ leftToolbarOpen: false })}
          className="p-0.5 rounded text-[#9296A5] hover:text-[#F1F1F5] cursor-pointer"
        >
          <PanelLeftClose className="w-3 h-3" />
        </button>
      </div>

      {SCULPT_TOOLS.map((tool) => {
        const Icon = tool.icon;
        const active = activeTool === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            data-testid={`sculpt-tool-${tool.id}`}
            title={tool.tip}
            onClick={() => {
              const nextTab =
                tool.id === 'select' || tool.id === 'vertexEdit' || tool.id === 'proportional'
                  ? 'selection'
                  : 'tool';
              set({ activeTool: tool.id, activeTab: nextTab });
            }}
            className={`w-full flex flex-col items-center gap-0.5 py-1.5 px-1 rounded border text-[9px] transition-colors cursor-pointer ${
              active
                ? 'bg-[#9275E8]/25 border-[#9275E8] text-[#F1F1F5]'
                : 'bg-transparent border-transparent text-[#9296A5] hover:bg-[#1D2029] hover:text-[#F1F1F5]'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#B5A2F4]' : ''}`} />
            <span className="truncate max-w-full">{tool.label}</span>
          </button>
        );
      })}
    </aside>
  );
};

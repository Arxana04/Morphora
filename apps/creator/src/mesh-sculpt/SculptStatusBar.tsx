import React from 'react';
import { useCreatorStore } from '../store/useCreatorStore';
import { useSculptStore } from './useSculptStore';

export const SculptStatusBar: React.FC = () => {
  const config = useCreatorStore((s) => s.config);
  const fps = useCreatorStore((s) => s.renderStats.fps);

  const activeTool = useSculptStore((s) => s.activeTool);
  const vertexCount = useSculptStore((s) => s.vertexCount);
  const selectedVertexCount = useSculptStore((s) => s.selectedVertexCount);
  const layers = useSculptStore((s) => s.layers);
  const activeLayerId = useSculptStore((s) => s.activeLayerId);
  const revision = useSculptStore((s) => s.revision);
  const hasUnsavedChanges = useSculptStore((s) => s.hasUnsavedChanges);
  const validationReport = useSculptStore((s) => s.validationReport);
  const lastStrokeMs = useSculptStore((s) => s.lastStrokeMs);

  const activeLayerName = layers.find((l) => l.id === activeLayerId)?.name ?? 'None';
  const valStatus = validationReport?.status ?? 'green';
  const valColor =
    valStatus === 'red'
      ? 'text-red-400'
      : valStatus === 'yellow'
        ? 'text-amber-300'
        : 'text-emerald-400';

  return (
    <footer
      data-testid="sculpt-status-bar"
      className="shrink-0 h-7 border-t border-[#2A2638] bg-[#14131D] px-3 flex items-center justify-between gap-4 text-[10px] font-mono text-[#A19CB5] select-none overflow-x-auto"
    >
      <div className="flex items-center gap-3 shrink-0">
        <span>
          Char: <strong className="text-[#F5F3FB]">{config.name}</strong>
        </span>
        <span>
          Preset: <strong className="text-[#B4A2FF]">{config.body.preset}</strong>
        </span>
        <span>
          Tool: <strong className="text-[#F5F3FB]">{activeTool}</strong>
        </span>
        <span>
          Verts: <strong className="text-[#F5F3FB]">{vertexCount.toLocaleString()}</strong>
        </span>
        <span>
          Sel: <strong className="text-[#ffd166]">{selectedVertexCount}</strong>
        </span>
        <span>
          Layer: <strong className="text-[#B4A2FF]">{activeLayerName}</strong>
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span>
          Rev: <strong className="text-[#F5F3FB]">r{revision}</strong>
        </span>
        <span>
          {hasUnsavedChanges ? (
            <strong className="text-amber-300">Unsaved</strong>
          ) : (
            <span className="text-emerald-400">Clean</span>
          )}
        </span>
        <span>
          Valid: <strong className={valColor}>{valStatus.toUpperCase()}</strong>
        </span>
        <span>
          Perf: <strong className="text-[#F5F3FB]">{fps} FPS</strong>
          {lastStrokeMs > 0 ? ` (${lastStrokeMs.toFixed(1)} ms)` : ''}
        </span>
      </div>
    </footer>
  );
};

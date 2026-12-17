import React from 'react';
import { useSculptStore } from './useSculptStore';

interface SculptViewportOverlayProps {
  selectionOverlay: {
    box: { x0: number; y0: number; x1: number; y1: number } | null;
    lasso: Array<[number, number]>;
  };
}

export const SculptViewportOverlay: React.FC<SculptViewportOverlayProps> = ({ selectionOverlay }) => {
  const beforeAfterMode = useSculptStore((s) => s.beforeAfterMode);
  const beforeAfterSplitRatio = useSculptStore((s) => s.beforeAfterSplitRatio);
  const set = useSculptStore((s) => s.set);
  const activeTool = useSculptStore((s) => s.activeTool);
  const measureReadout = useSculptStore((s) => s.measureReadout);
  const statusBanner = useSculptStore((s) => s.statusBanner);
  const provenance = useSculptStore((s) => s.session?.provenance);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Box Selection Rectangle */}
      {selectionOverlay.box && (
        <div
          className="absolute border border-[#B5A2F4] bg-[#9275E8]/15"
          style={{
            left: Math.min(selectionOverlay.box.x0, selectionOverlay.box.x1),
            top: Math.min(selectionOverlay.box.y0, selectionOverlay.box.y1),
            width: Math.abs(selectionOverlay.box.x1 - selectionOverlay.box.x0),
            height: Math.abs(selectionOverlay.box.y1 - selectionOverlay.box.y0),
          }}
        />
      )}

      {/* Lasso Selection Polygon */}
      {selectionOverlay.lasso.length > 1 && (
        <svg className="absolute inset-0 w-full h-full">
          <polyline
            fill="rgba(146, 117, 232, 0.14)"
            stroke="#B5A2F4"
            strokeWidth="1.5"
            strokeDasharray="4 3"
            points={selectionOverlay.lasso.map(([x, y]) => `${x},${y}`).join(' ')}
          />
        </svg>
      )}

      {/* Before / After Split Screen Divider */}
      {beforeAfterMode === 'split' && (
        <>
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#B5A2F4]/80"
            style={{ left: `${beforeAfterSplitRatio * 100}%` }}
          />
          <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded border border-[#30333E] bg-[#171920]/95 px-2.5 py-1 text-[10px]">
            <span className="text-[#9296A5]">Original</span>
            <input
              type="range"
              aria-label="Before and after split divider"
              min={0.1}
              max={0.9}
              step={0.01}
              value={beforeAfterSplitRatio}
              onChange={(e) => set({ beforeAfterSplitRatio: Number(e.target.value) })}
              className="w-28 studio-slider"
            />
            <span className="text-[#B5A2F4]">Edited</span>
          </div>
        </>
      )}

      {/* Measure Readout HUD */}
      {activeTool === 'measure' && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 rounded border border-[#30333E] bg-[#171920]/90 px-3 py-1.5 text-[11px] text-[#F1F1F5] backdrop-blur-sm">
          {measureReadout.distanceMm !== null ? (
            <div className="flex items-center gap-3 font-mono">
              <span>
                Caliper: <strong className="text-[#45f0ff]">{measureReadout.distanceMm.toFixed(2)} mm</strong>
              </span>
              {measureReadout.surfaceDisplacementMm !== null && (
                <span>
                  Surface Δ: <strong className="text-[#B5A2F4]">{measureReadout.surfaceDisplacementMm.toFixed(2)} mm</strong>
                </span>
              )}
            </div>
          ) : (
            <span className="text-[#9296A5]">
              {measureReadout.pointA ? 'Click second surface point to measure distance' : 'Click two points on the body to measure distance (mm)'}
            </span>
          )}
        </div>
      )}

      {/* Provenance Warning for incomplete base bodies */}
      {provenance?.hasMissingAnatomy && (
        <div className="absolute top-14 right-3 max-w-xs rounded border border-amber-500/40 bg-[#171920]/92 px-2.5 py-1.5 text-[10px] text-amber-200">
          <div className="font-semibold text-amber-300">{provenance.provenanceLabel}</div>
          <div className="text-amber-200/80 mt-0.5">{provenance.missingRegionsNote}</div>
        </div>
      )}

      {/* Transient Status Banner */}
      {statusBanner && (
        <div className="pointer-events-auto absolute bottom-12 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded border border-[#9275E8]/60 bg-[#171920]/95 px-3 py-1.5 text-[11px] text-[#F1F1F5] shadow-lg">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => set({ statusBanner: null })}
            className="text-[#B5A2F4] hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};

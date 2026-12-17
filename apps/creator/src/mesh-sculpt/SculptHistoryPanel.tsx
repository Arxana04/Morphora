import React from 'react';
import { History, X } from 'lucide-react';
import { useSculptStore } from './useSculptStore';

export const SculptHistoryPanel: React.FC = () => {
  const show = useSculptStore((s) => s.showHistoryPanel);
  const session = useSculptStore((s) => s.session);
  const entries = useSculptStore((s) => s.historyEntries);
  const cursor = useSculptStore((s) => s.historyCursor);
  const maxEntries = useSculptStore((s) => s.historyMaxEntries);
  const historyBytes = useSculptStore((s) => s.historyBytes);
  const set = useSculptStore((s) => s.set);
  const syncFromSession = useSculptStore((s) => s.syncFromSession);

  if (!show || !session) return null;

  const jumpTo = (targetIndex: number) => {
    if (session.jumpToHistory(targetIndex)) {
      syncFromSession(session);
    }
  };

  return (
    <div
      data-testid="sculpt-history-panel"
      className="w-60 shrink-0 h-full border-r border-[#30333E] bg-[#171920] flex flex-col text-[11px] select-none"
    >
      <div className="px-2.5 py-2 border-b border-[#30333E] flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-[#F1F1F5]">
          <History className="w-3.5 h-3.5 text-[#B5A2F4]" />
          <span>History ({entries.length}/{maxEntries})</span>
        </div>
        <button
          type="button"
          onClick={() => set({ showHistoryPanel: false })}
          className="text-[#9296A5] hover:text-[#F1F1F5] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-2.5 py-1 border-b border-[#30333E]/70 text-[10px] font-mono text-[#9296A5]">
        Memory: {(historyBytes / 1024).toFixed(1)} KB
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        <button
          type="button"
          onClick={() => jumpTo(-1)}
          className={`w-full px-2 py-1 rounded text-left text-[10px] cursor-pointer ${
            cursor === -1
              ? 'bg-[#9275E8]/25 border border-[#9275E8] text-[#F1F1F5]'
              : 'hover:bg-[#1D2029] text-[#9296A5]'
          }`}
        >
          Session Initial State
        </button>

        {entries.map((entry) => {
          const isActive = entry.index === cursor;
          const isFuture = entry.index > cursor;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => jumpTo(entry.index)}
              className={`w-full px-2 py-1 rounded text-left text-[10px] flex items-center justify-between gap-2 cursor-pointer ${
                isActive
                  ? 'bg-[#9275E8]/25 border border-[#9275E8] text-[#F1F1F5]'
                  : isFuture
                    ? 'opacity-45 hover:opacity-80 hover:bg-[#1D2029] text-[#9296A5]'
                    : 'hover:bg-[#1D2029] text-[#F1F1F5]/90'
              }`}
            >
              <span className="truncate">{entry.label}</span>
              <span className="font-mono text-[9px] text-[#9296A5] shrink-0">
                {entry.affectedVertexCount > 0 ? `${entry.affectedVertexCount}v` : entry.kind}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

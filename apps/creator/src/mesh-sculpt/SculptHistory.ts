import type { SculptHistoryMetaEntry, SculptLayerData } from './types';

export interface EditorState {
  params: Record<string, number>;
  weights: import('./SkinWeightAdaptation').SkinWeightCorrectionEntry[];
  rig: Record<string, [number, number, number]>;
  anatomyId: string;
  mask?: Float32Array;
}

export type HistoryDeltaCommand =
  | {
      kind: 'layerDelta';
      beforeParams?: Record<string, number>;
      afterParams?: Record<string, number>;
      layerId: string;
      indices: Uint32Array;
      before: Float32Array;
      after: Float32Array;
    }
  | {
      kind: 'maskDelta';
      indices: Uint32Array;
      before: Float32Array;
      after: Float32Array;
    }
  | {
      kind: 'layerStackSnapshot';
      beforeState?: EditorState;
      afterState?: EditorState;
      beforeLayers: SculptLayerData[];
      beforeActiveId: string;
      afterLayers: SculptLayerData[];
      afterActiveId: string;
    }
  | {
      kind: 'rigCorrection';
      before: Record<string, [number, number, number]>;
      after: Record<string, [number, number, number]>;
    }
  | {
      kind: 'compound';
      commands: HistoryDeltaCommand[];
    };

export interface SculptHistoryEntry {
  id: string;
  label: string;
  kind: string;
  timestamp: number;
  command: HistoryDeltaCommand;
  affectedVertexCount: number;
  approxBytes: number;
}

function estimateCommandBytes(cmd: HistoryDeltaCommand): { verts: number; bytes: number } {
  switch (cmd.kind) {
    case 'layerDelta':
    case 'maskDelta':
      return {
        verts: cmd.indices.length,
        bytes: cmd.indices.byteLength + cmd.before.byteLength + cmd.after.byteLength + 64,
      };
    case 'layerStackSnapshot': {
      let bytes = 256 + JSON.stringify([cmd.beforeState, cmd.afterState]).length * 2;
      let verts = 0;
      for (const l of cmd.beforeLayers) {
        bytes += l.deltas.byteLength;
        verts = Math.max(verts, Math.floor(l.deltas.length / 3));
      }
      for (const l of cmd.afterLayers) {
        bytes += l.deltas.byteLength;
      }
      return { verts, bytes };
    }
    case 'rigCorrection':
      return { verts: 0, bytes: 512 };
    case 'compound': {
      let verts = 0;
      let bytes = 64;
      for (const c of cmd.commands) {
        const sub = estimateCommandBytes(c);
        verts += sub.verts;
        bytes += sub.bytes;
      }
      return { verts, bytes };
    }
  }
}

let histSeq = 1;

/**
 * Memory-efficient transactional Undo/Redo history for Mesh Sculpt.
 * Stores sparse affected vertex indices and deltas (targeting 100+ normal operations
 * within a bounded memory budget), plus full snapshots for reset/layer-stack ops.
 */
export class SculptHistory {
  readonly maxEntries: number;
  readonly maxMemoryBytes: number;
  private entries: SculptHistoryEntry[] = [];
  /** Index of the last applied entry (-1 means at initial session state) */
  private cursor = -1;

  constructor(maxEntries = 150, maxMemoryBytes = 48 * 1024 * 1024) {
    this.maxEntries = maxEntries;
    this.maxMemoryBytes = maxMemoryBytes;
  }

  canUndo(): boolean {
    return this.cursor >= 0;
  }

  canRedo(): boolean {
    return this.cursor < this.entries.length - 1;
  }

  getCursor(): number {
    return this.cursor;
  }

  getRetainedCount(): number {
    return this.entries.length;
  }

  getEstimatedBytes(): number {
    let total = 0;
    for (const e of this.entries) total += e.approxBytes;
    return total;
  }

  push(label: string, kind: string, command: HistoryDeltaCommand): SculptHistoryEntry {
    // Discard redo branch on new edit after undo
    if (this.cursor < this.entries.length - 1) {
      this.entries.splice(this.cursor + 1);
    }

    const { verts, bytes } = estimateCommandBytes(command);
    const entry: SculptHistoryEntry = {
      id: `hist_${Date.now().toString(36)}_${(histSeq++).toString(36)}`,
      label,
      kind,
      timestamp: Date.now(),
      command,
      affectedVertexCount: verts,
      approxBytes: bytes,
    };
    this.entries.push(entry);
    this.cursor = this.entries.length - 1;

    // Enforce entry count & memory budget by evicting oldest entries
    while (
      this.entries.length > 1 &&
      (this.entries.length > this.maxEntries || this.getEstimatedBytes() > this.maxMemoryBytes)
    ) {
      this.entries.shift();
      this.cursor = Math.max(-1, this.cursor - 1);
    }

    return entry;
  }

  stepUndo(): SculptHistoryEntry | null {
    if (!this.canUndo()) return null;
    const entry = this.entries[this.cursor]!;
    this.cursor -= 1;
    return entry;
  }

  stepRedo(): SculptHistoryEntry | null {
    if (!this.canRedo()) return null;
    this.cursor += 1;
    return this.entries[this.cursor]!;
  }

  /**
   * Returns list of entries to undo/redo to reach `targetCursor` (-1 = initial state).
   */
  planJumpTo(targetCursor: number): { direction: 'undo' | 'redo' | 'none'; steps: SculptHistoryEntry[] } {
    const clamped = Math.max(-1, Math.min(this.entries.length - 1, targetCursor));
    if (clamped === this.cursor) return { direction: 'none', steps: [] };
    if (clamped < this.cursor) {
      const steps: SculptHistoryEntry[] = [];
      for (let i = this.cursor; i > clamped; i--) {
        steps.push(this.entries[i]!);
      }
      this.cursor = clamped;
      return { direction: 'undo', steps };
    } else {
      const steps: SculptHistoryEntry[] = [];
      for (let i = this.cursor + 1; i <= clamped; i++) {
        steps.push(this.entries[i]!);
      }
      this.cursor = clamped;
      return { direction: 'redo', steps };
    }
  }

  getMetadataList(): SculptHistoryMetaEntry[] {
    return this.entries.map((e, index) => ({
      index,
      id: e.id,
      label: e.label,
      kind: e.kind,
      timestamp: e.timestamp,
      affectedVertexCount: e.affectedVertexCount,
      approxBytes: e.approxBytes,
    }));
  }

  clear(): void {
    this.entries = [];
    this.cursor = -1;
  }
}

/**
 * Helper to build a sparse layerDelta command from a pre-stroke delta buffer and post-stroke delta buffer.
 */
export function buildSparseLayerDeltaCommand(
  layerId: string,
  beforeFullDeltas: Float32Array,
  afterFullDeltas: Float32Array,
  candidateVertices?: Iterable<number>,
): HistoryDeltaCommand | null {
  const changed: number[] = [];
  if (candidateVertices) {
    const seen = new Set<number>();
    for (const vi of candidateVertices) {
      if (seen.has(vi)) continue;
      seen.add(vi);
      const o = vi * 3;
      const dx = Math.abs((afterFullDeltas[o] ?? 0) - (beforeFullDeltas[o] ?? 0));
      const dy = Math.abs((afterFullDeltas[o + 1] ?? 0) - (beforeFullDeltas[o + 1] ?? 0));
      const dz = Math.abs((afterFullDeltas[o + 2] ?? 0) - (beforeFullDeltas[o + 2] ?? 0));
      if (dx > 0 || dy > 0 || dz > 0) {
        changed.push(vi);
      }
    }
  } else {
    const vCount = Math.floor(afterFullDeltas.length / 3);
    for (let vi = 0; vi < vCount; vi++) {
      const o = vi * 3;
      const dx = Math.abs((afterFullDeltas[o] ?? 0) - (beforeFullDeltas[o] ?? 0));
      const dy = Math.abs((afterFullDeltas[o + 1] ?? 0) - (beforeFullDeltas[o + 1] ?? 0));
      const dz = Math.abs((afterFullDeltas[o + 2] ?? 0) - (beforeFullDeltas[o + 2] ?? 0));
      if (dx > 0 || dy > 0 || dz > 0) {
        changed.push(vi);
      }
    }
  }

  if (changed.length === 0) return null;
  const indices = new Uint32Array(changed);
  const before = new Float32Array(changed.length * 3);
  const after = new Float32Array(changed.length * 3);
  for (let k = 0; k < changed.length; k++) {
    const vi = changed[k]!;
    const o = vi * 3;
    before[k * 3] = beforeFullDeltas[o] ?? 0;
    before[k * 3 + 1] = beforeFullDeltas[o + 1] ?? 0;
    before[k * 3 + 2] = beforeFullDeltas[o + 2] ?? 0;
    after[k * 3] = afterFullDeltas[o] ?? 0;
    after[k * 3 + 1] = afterFullDeltas[o + 1] ?? 0;
    after[k * 3 + 2] = afterFullDeltas[o + 2] ?? 0;
  }

  return {
    kind: 'layerDelta',
    layerId,
    indices,
    before,
    after,
  };
}

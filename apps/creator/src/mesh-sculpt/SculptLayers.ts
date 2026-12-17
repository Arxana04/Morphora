import type { SculptLayerData, SculptLayerSummary, SerializedSculptLayer } from './types';

let layerSeq = 1;

export function createLayerId(): string {
  return `layer_${Date.now().toString(36)}_${(layerSeq++).toString(36)}`;
}

/**
 * Manages the non-destructive layered deformation stack.
 * Each layer holds bind-space vertex deltas relative to the original body geometry.
 */
export class SculptLayerStack {
  readonly vertexCount: number;
  private layers: SculptLayerData[] = [];
  private activeLayerId: string;

  constructor(vertexCount: number, initialName = 'Custom Sculpt') {
    this.vertexCount = vertexCount;
    const baseLayer: SculptLayerData = {
      id: createLayerId(),
      name: initialName,
      visible: true,
      enabled: true,
      strength: 1.0,
      locked: false,
      symmetryEnabled: true,
      deltas: new Float32Array(vertexCount * 3),
    };
    this.layers.push(baseLayer);
    this.activeLayerId = baseLayer.id;
  }

  getLayers(): readonly SculptLayerData[] {
    return this.layers;
  }

  getActiveLayerId(): string {
    return this.activeLayerId;
  }

  getActiveLayer(): SculptLayerData | null {
    return this.layers.find((l) => l.id === this.activeLayerId) ?? this.layers[0] ?? null;
  }

  setActiveLayer(id: string): boolean {
    if (!this.layers.some((l) => l.id === id)) return false;
    this.activeLayerId = id;
    return true;
  }

  getLayerById(id: string): SculptLayerData | null {
    return this.layers.find((l) => l.id === id) ?? null;
  }

  addLayer(name?: string, options?: { symmetryEnabled?: boolean; strength?: number }): SculptLayerData {
    const layer: SculptLayerData = {
      id: createLayerId(),
      name: name?.trim() || `Layer ${this.layers.length + 1}`,
      visible: true,
      enabled: true,
      strength: options?.strength ?? 1.0,
      locked: false,
      symmetryEnabled: options?.symmetryEnabled ?? true,
      deltas: new Float32Array(this.vertexCount * 3),
    };
    this.layers.push(layer);
    this.activeLayerId = layer.id;
    return layer;
  }

  duplicateLayer(id: string): SculptLayerData | null {
    const src = this.getLayerById(id);
    if (!src) return null;
    const copy: SculptLayerData = {
      id: createLayerId(),
      name: `${src.name} Copy`,
      visible: src.visible,
      enabled: src.enabled,
      strength: src.strength,
      locked: false,
      symmetryEnabled: src.symmetryEnabled,
      deltas: new Float32Array(src.deltas),
    };
    const idx = this.layers.findIndex((l) => l.id === id);
    this.layers.splice(idx + 1, 0, copy);
    this.activeLayerId = copy.id;
    return copy;
  }

  renameLayer(id: string, name: string): boolean {
    const layer = this.getLayerById(id);
    if (!layer || !name.trim()) return false;
    layer.name = name.trim().slice(0, 64);
    return true;
  }

  deleteLayer(id: string): boolean {
    if (this.layers.length <= 1) return false;
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx < 0) return false;
    this.layers.splice(idx, 1);
    if (this.activeLayerId === id) {
      this.activeLayerId = this.layers[Math.max(0, idx - 1)]!.id;
    }
    return true;
  }

  reorderLayer(id: string, direction: 'up' | 'down'): boolean {
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx < 0) return false;
    const target = direction === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= this.layers.length) return false;
    const [item] = this.layers.splice(idx, 1);
    this.layers.splice(target, 0, item!);
    return true;
  }

  resetLayer(id: string): boolean {
    const layer = this.getLayerById(id);
    if (!layer || layer.locked) return false;
    layer.deltas.fill(0);
    return true;
  }

  resetAllLayers(): void {
    for (const l of this.layers) {
      l.deltas.fill(0);
    }
  }

  setLayerProps(
    id: string,
    patch: Partial<Pick<SculptLayerData, 'visible' | 'enabled' | 'strength' | 'locked' | 'symmetryEnabled'>>,
  ): boolean {
    const layer = this.getLayerById(id);
    if (!layer) return false;
    if (patch.visible !== undefined) layer.visible = patch.visible;
    if (patch.enabled !== undefined) layer.enabled = patch.enabled;
    if (patch.strength !== undefined) layer.strength = Math.max(0, Math.min(1.5, patch.strength));
    if (patch.locked !== undefined) layer.locked = patch.locked;
    if (patch.symmetryEnabled !== undefined) layer.symmetryEnabled = patch.symmetryEnabled;
    return true;
  }

  /**
   * Captures a deep snapshot of all layers (for full reset undo / preset restore).
   */
  cloneAllLayers(): SculptLayerData[] {
    return this.layers.map((l) => ({
      ...l,
      deltas: new Float32Array(l.deltas),
    }));
  }

  replaceAllLayers(nextLayers: SculptLayerData[], activeId?: string): void {
    if (nextLayers.length === 0) {
      this.layers = [
        {
          id: createLayerId(),
          name: 'Custom Sculpt',
          visible: true,
          enabled: true,
          strength: 1.0,
          locked: false,
          symmetryEnabled: true,
          deltas: new Float32Array(this.vertexCount * 3),
        },
      ];
      this.activeLayerId = this.layers[0]!.id;
      return;
    }
    this.layers = nextLayers.map((l) => ({
      ...l,
      deltas: l.deltas.length === this.vertexCount * 3 ? new Float32Array(l.deltas) : new Float32Array(this.vertexCount * 3),
    }));
    this.activeLayerId =
      activeId && this.layers.some((l) => l.id === activeId)
        ? activeId
        : this.layers[this.layers.length - 1]!.id;
  }

  /**
   * Sums all active layers EXCEPT `excludeLayerId` (used by Restore -> Layer Input).
   */
  computeSumExcludingLayer(excludeLayerId: string, out?: Float32Array): Float32Array {
    const target = out && out.length === this.vertexCount * 3 ? out : new Float32Array(this.vertexCount * 3);
    target.fill(0);
    for (const layer of this.layers) {
      if (layer.id === excludeLayerId) continue;
      if (!layer.visible || !layer.enabled || Math.abs(layer.strength) < 1e-6) continue;
      const s = layer.strength;
      const d = layer.deltas;
      for (let i = 0; i < this.vertexCount * 3; i++) {
        target[i] = target[i]! + d[i]! * s;
      }
    }
    return target;
  }

  getSummaries(): SculptLayerSummary[] {
    return this.layers.map((l) => {
      let activeVertexCount = 0;
      let maxSq = 0;
      for (let i = 0; i < this.vertexCount; i++) {
        const dx = l.deltas[i * 3]!;
        const dy = l.deltas[i * 3 + 1]!;
        const dz = l.deltas[i * 3 + 2]!;
        const sq = dx * dx + dy * dy + dz * dz;
        if (sq > 1e-12) {
          activeVertexCount++;
          if (sq > maxSq) maxSq = sq;
        }
      }
      return {
        id: l.id,
        name: l.name,
        visible: l.visible,
        enabled: l.enabled,
        strength: l.strength,
        locked: l.locked,
        symmetryEnabled: l.symmetryEnabled,
        activeVertexCount,
        maxDisplacementMm: Number((Math.sqrt(maxSq) * 1000).toFixed(2)),
      };
    });
  }

  serializeSparse(): SerializedSculptLayer[] {
    return this.layers.map((l) => {
      const indices: number[] = [];
      const deltas: number[] = [];
      for (let i = 0; i < this.vertexCount; i++) {
        const dx = l.deltas[i * 3]!;
        const dy = l.deltas[i * 3 + 1]!;
        const dz = l.deltas[i * 3 + 2]!;
        if (dx !== 0 || dy !== 0 || dz !== 0) {
          indices.push(i);
          deltas.push(dx, dy, dz);
        }
      }
      return {
        id: l.id,
        name: l.name,
        visible: l.visible,
        enabled: l.enabled,
        strength: l.strength,
        locked: l.locked,
        symmetryEnabled: l.symmetryEnabled,
        indices,
        deltas,
      };
    });
  }

  deserializeSparse(serialized: SerializedSculptLayer[]): void {
    if (!serialized.length || new Set(serialized.map((l) => l.id)).size !== serialized.length)
      throw Error('Invalid sculpt layer identities');
    const next: SculptLayerData[] = serialized.map((s) => {
      if (
        !s.id ||
        !Number.isFinite(s.strength) ||
        s.indices.length * 3 !== s.deltas.length ||
        new Set(s.indices).size !== s.indices.length ||
        !s.indices.every((i) => Number.isInteger(i) && i >= 0 && i < this.vertexCount) ||
        !s.deltas.every((d) => Number.isFinite(Math.fround(d)))
      )
        throw Error('Invalid sculpt layer data');
      const deltas = new Float32Array(this.vertexCount * 3);
      for (let k = 0; k < s.indices.length; k++) {
        const vi = s.indices[k]!;
        if (vi >= 0 && vi < this.vertexCount) {
          deltas[vi * 3] = s.deltas[k * 3] ?? 0;
          deltas[vi * 3 + 1] = s.deltas[k * 3 + 1] ?? 0;
          deltas[vi * 3 + 2] = s.deltas[k * 3 + 2] ?? 0;
        }
      }
      return {
        id: s.id || createLayerId(),
        name: s.name || 'Sculpt Layer',
        visible: s.visible,
        enabled: s.enabled,
        strength: s.strength,
        locked: s.locked,
        symmetryEnabled: s.symmetryEnabled,
        deltas,
      };
    });
    this.replaceAllLayers(next);
  }
}

import { sculptRest } from './adapter.js';
import type { Mesh } from 'three';
import { readMorphora, recordBindLayers } from './adapter.js';
import { revision, type BodyState, type Edit } from './state.js';

/** Structural interface for the development editor. Keep all history in the editor. */
export interface SculptSessionPort {
  instance: Parameters<typeof readMorphora>[0];
  bodyMesh: Mesh;
  geometry: { topologyFingerprint: string };
  revisionMgr: { getRevision(): number };
  buildAppliedSnapshot(): {
    sourceAssetId: string;
    sourceAssetVersion: string;
    topologyFingerprint: string;
    rigCorrections: Record<string, [number, number, number]>;
    layers: {
      id: string;
      name: string;
      visible: boolean;
      enabled: boolean;
      strength: number;
      symmetryEnabled: boolean;
      indices: number[];
      deltas: number[];
    }[];
  };
  undo(): boolean;
  redo(): boolean;
  performReset(options: { scope: 'originalCharacter' }): boolean;
}

/** Call after a transaction. Never reapply the editor's bind deltas to evaluated positions. */
export class SculptBridge {
  private readonly reference: string;
  constructor(
    private readonly session: SculptSessionPort,
    private publish: (event: Edit, state: BodyState) => void,
  ) {
    this.reference = revision(readMorphora(session.instance, 'rest', true)).shape;
  }
  capture(event: Edit = 'committed') {
    const { session } = this;
    const ticket = session.revisionMgr.getRevision();
    const snapshot = session.buildAppliedSnapshot();
    const base = readMorphora(session.instance, 'rest', true);
    const source = sculptRest(session.bodyMesh, session.instance.bodyReference?.sources.get(session.bodyMesh));
    if (
      !source ||
      base.primitives.length !== 1 ||
      snapshot.sourceAssetId !== base.descriptor.bodyId ||
      snapshot.sourceAssetVersion !== base.descriptor.bodyRevision ||
      snapshot.topologyFingerprint !== session.geometry.topologyFingerprint ||
      this.reference !== revision(base).shape
    )
      throw Error('Sculpt capture requires the original body, topology and preset');
    const original = source.getAttribute('position');
    const expected = new Float32Array(original.count * 3);
    for (let i = 0; i < expected.length; i++)
      expected[i] = original.getComponent(Math.floor(i / 3), i % 3);
    for (const layer of snapshot.layers) {
      if (
        !Number.isFinite(layer.strength) ||
        layer.deltas.length !== layer.indices.length * 3 ||
        new Set(layer.indices).size !== layer.indices.length
      )
        throw Error('Invalid editor layer ' + layer.id);
      layer.indices.forEach((i, k) => {
        if (!Number.isInteger(i) || i < 0 || i >= original.count) throw Error('Invalid editor mapping');
        for (let c = 0; c < 3; c++) {
          const d = layer.deltas[3 * k + c]!;
          if (!Number.isFinite(d)) throw Error('Invalid editor displacement');
          if (layer.visible && layer.enabled && Math.abs(layer.strength) >= 1e-6)
            expected[3 * i + c] = expected[3 * i + c]! + layer.strength * d;
        }
      });
    }
    const attr = session.bodyMesh.geometry.getAttribute('position');
    // Reproduce the editor’s Float32 accumulation, including sub-micrometre edits.
    if (!expected.every((v, i) => v === attr.getComponent(Math.floor(i / 3), i % 3)))
      throw Error('Editor layers and rendered skin differ');
    recordBindLayers(session.bodyMesh.geometry, snapshot.layers);
    const state = readMorphora(session.instance);
    if (
      Object.keys(snapshot.rigCorrections).length &&
      state.rig === base.rig &&
      JSON.stringify(state.joints) === JSON.stringify(base.joints)
    )
      throw Error('Structural rig corrections did not reach the rest capture');
    if (ticket !== session.revisionMgr.getRevision()) throw Error('Stale editor transaction');
    this.publish(event, state);
    return {
      state,
      reference: this.reference,
      ticket,
      space: 'bind-local' as const,
      layers: snapshot.layers,
    };
  }
  undo() {
    return this.session.undo() ? this.capture('undone') : null;
  }
  redo() {
    return this.session.redo() ? this.capture('redone') : null;
  }
  reset() {
    return this.session.performReset({ scope: 'originalCharacter' }) ? this.capture('reset') : null;
  }
}

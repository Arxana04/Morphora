// Connects the soft-tissue settings in force to the character in the viewport. The gate is asked again on every change
// of the character or of what is known about it, so motion stops the moment a character no longer qualifies.
import type { Object3D } from 'three';
import { create } from 'zustand';
import { useDocument } from '../document/documentStore';
import { physicsAvailable, tissueAccessNow, tissueNow } from '../document/tissueGate';
import { getEngine } from '../engine';
import { useCreatorStore } from '../store/useCreatorStore';
import { drawnRegions, SoftTissue, type DrawnRegion, type RegionSettings, type TissueMap, type TissueReading } from './softTissue';

export const useTissueView = create<{ running: boolean; map: TissueMap }>(() => ({ running: false, map: 'off' }));

let root: Object3D | null = null, scene: Object3D | undefined, view: SoftTissue | null = null, visit = 0;

/** Nothing unless the gate allows it, the studio offers it and it is turned on. */
function wanted(): RegionSettings | null {
  if (!physicsAvailable() || !tissueAccessNow().allowed) return null;
  const { enabled, regions } = tissueNow();
  if (!enabled) return null;
  const drawn: RegionSettings = {};
  for (const name of drawnRegions) if (regions[name]) drawn[name] = regions[name];
  return Object.keys(drawn).length ? drawn : null;
}

function stop() {
  view?.dispose(); view = null;
  if (useTissueView.getState().running) useTissueView.setState({ running: false });
}

export function refreshTissue() {
  const settings = root && scene ? wanted() : null, turn = ++visit;
  if (!settings) return stop();
  const { map } = useTissueView.getState();
  if (view) return view.configure(settings, map);
  void getEngine().then((engine) => {
    if (turn !== visit || !root || !scene || view) return;
    // Asked again: the answer may have changed while the engine was loading.
    const now = wanted();
    if (!now) return;
    view = new SoftTissue(root, engine, scene);
    view.configure(now, useTissueView.getState().map);
    useTissueView.setState({ running: true });
  });
}

export function bindTissue(next: Object3D | null, stage?: Object3D) {
  stop();
  root = next; scene = stage;
  refreshTissue();
}
export const moveTissue = (seconds: number) => view?.update(seconds);
export const readTissue = (): TissueReading[] => view?.readings ?? [];
export const liftOf = (region: DrawnRegion) => view?.lift(region) ?? 0;

useCreatorStore.subscribe((state, before) => { if (state.config !== before.config) refreshTissue(); });
useDocument.subscribe(refreshTissue);
useTissueView.subscribe((state, before) => { if (state.map !== before.map) refreshTissue(); });

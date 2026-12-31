import {regions,type Region} from './QuadRevision';
import { SculptAnalysis } from './SculptAnalysis';
import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bone,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Shirt,
  Sliders,
  Clapperboard,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import { ANATOMICAL_REGIONS } from '../anatomy/anatomicalRegions';
import { DEBUG_POSES } from '../anatomy/DeformationInspector';
import { useCreatorStore } from '../store/useCreatorStore';
import { ANATOMICAL_CONTROLS } from './AnatomicalDeformer';
import { listSculptPresets } from './SculptPersistence';
import { useSculptStore } from './useSculptStore';
import type {
  AnatomicalRegionControlGroup,
  AxisConstraint,
  BrushFalloffType,
  ClothingPreviewStyle,
  GarmentFitMode,
  RestoreReferenceKind,
  SculptCameraAngle,
  SculptInspectorTab,
  SculptSelectionMode,
} from './types';

const TABS: Array<{ id: SculptInspectorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'tool', label: 'Tool', icon: Wrench },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'anatomy', label: 'Anatomy', icon: Sliders },
  { id: 'selection', label: 'Select', icon: Activity },
  { id: 'rig', label: 'Rig/Wt', icon: Bone },
  { id: 'clothing', label: 'Cloth', icon: Shirt },
  { id: 'animation', label: 'Anim', icon: Clapperboard },
  { id: 'validation', label: 'Valid', icon: ShieldAlert },
];

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
  testId?: string;
  onPointerDown?: () => void;
  onPointerUp?: () => void;
}> = ({ testId, label, value, min, max, step, unit = '', onChange, onPointerDown, onPointerUp }) => (
  <label className="block space-y-0.5 text-[10px]">
    <div className="flex justify-between text-[#A19CB5]">
      <span className="truncate">{label}</span>
      <span className="font-mono text-[#F5F3FB]">
        {value.toFixed(step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      data-testid={testId}
      onKeyUp={onPointerUp}
      onBlur={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full studio-slider"
    />
  </label>
);

export const SculptInspector: React.FC = () => {
  const s = useSculptStore();
  const config = useCreatorStore((st) => st.config);
  const cameraProjection = useCreatorStore((st) => st.cameraProjection);
  const setCameraProjection = useCreatorStore((st) => st.setCameraProjection);
  const session = s.session;
  const [selected,setSelected]=useState<Region[]>(['chest','abdomen','shoulder']);
  const [level,setLevel]=useState<1|2>(1);

  const [anatomyGroup, setAnatomyGroup] = useState<AnatomicalRegionControlGroup>('shouldersTorso');
  const [numericDelta, setNumericDelta] = useState<[string, string, string]>(['0', '0', '0']);
  const [newLayerName, setNewLayerName] = useState('');
  const [renameLayerId, setRenameLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [bookmarkName, setBookmarkName] = useState('');

  useEffect(() => {
    if (!session) return;
    void listSculptPresets(session.instance.config.body.assetId).then((presets) => {
      s.set({ savedPresets: presets });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, s.hasUnsavedChanges]);

  if (!s.inspectorOpen) {
    return (
      <div className="shrink-0 h-full border-l border-[#2A2638] bg-[#0F0D16] py-2 px-1 flex flex-col items-center gap-2">
        <button
          type="button"
          title="Expand Sculpt Inspector"
          onClick={() => s.set({ inspectorOpen: true })}
          className="p-1.5 rounded border border-[#2A2638] bg-[#17141F] text-[#B4A2FF] hover:border-[#7C5CFF] cursor-pointer"
        >
          <PanelRightOpen className="w-3.5 h-3.5" />
        </button>
        <span className="[writing-mode:vertical-rl] text-[10px] tracking-widest uppercase text-[#A19CB5]">
          Sculpt Inspector
        </span>
      </div>
    );
  }

  return (
    <aside
      data-testid="sculpt-right-inspector"
      className="w-[336px] shrink-0 h-full border-l border-[#2A2638] bg-[#0F0D16] text-[#F5F3FB] flex flex-col overflow-hidden select-none"
    >
      {/* Header */}
      <div className="px-2.5 py-2 border-b border-[#2A2638] flex items-center justify-between bg-[#14131D]">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#F5F3FB]">
            Sculpt Inspector
          </div>
          <div className="text-[9px] text-[#A19CB5] truncate">
            {session?.provenance.provenanceLabel ?? config.body.assetId}
          </div>
        </div>
        <button
          type="button"
          title="Collapse Inspector"
          onClick={() => s.set({ inspectorOpen: false })}
          className="p-1 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] cursor-pointer"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      {session && <SculptAnalysis session={session} ticket={s.revision}/>}
      {/* Tabs */}
      <div className="grid grid-cols-4 gap-0.5 p-1 border-b border-[#2A2638] bg-[#07060b]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = s.activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`sculpt-tab-${t.id}`}
              onClick={() => s.set({ activeTab: t.id })}
              className={`flex flex-col items-center gap-0.5 py-1 rounded text-[9px] cursor-pointer ${
                active
                  ? 'bg-[#7C5CFF]/25 text-[#B4A2FF] border border-[#7C5CFF]/60'
                  : 'text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#17141F] border border-transparent'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-[11px]">
        {/* ================= TOOL TAB ================= */}
        {s.activeTab === 'tool' && (
          <>
            <section className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-[#B4A2FF]">
                <span>Brush Settings ({s.activeTool})</span>
                <span className="font-mono text-[#A19CB5]">{(s.brush.radius * 1000).toFixed(0)} mm</span>
              </div>

              <SliderRow
                label="Brush Radius"
                value={s.brush.radius * 1000}
                min={5}
                max={300}
                step={1}
                unit=" mm"
                onChange={(v) => s.setBrush({ radius: v / 1000 })}
              />
              <SliderRow
                label="Strength"
                value={s.brush.strength}
                min={0.02}
                max={1.0}
                step={0.01}
                onChange={(v) => s.setBrush({ strength: v })}
              />
              <SliderRow
                label="Hardness"
                value={s.brush.hardness}
                min={0}
                max={0.9}
                step={0.05}
                onChange={(v) => s.setBrush({ hardness: v })}
              />
              <SliderRow
                label="Spacing"
                value={s.brush.spacing}
                min={0.05}
                max={0.6}
                step={0.01}
                onChange={(v) => s.setBrush({ spacing: v })}
              />

              <label className="block space-y-1 text-[10px]">
                <span className="text-[#A19CB5]">Falloff Curve</span>
                <select
                  value={s.brush.falloff}
                  onChange={(e) => s.setBrush({ falloff: e.target.value as BrushFalloffType })}
                  className="w-full bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 text-[10px]"
                >
                  <option value="smooth">Smooth</option>
                  <option value="linear">Linear</option>
                  <option value="sharp">Sharp</option>
                  <option value="spherical">Spherical</option>
                  <option value="constant">Constant</option>
                </select>
              </label>

              <label className="block space-y-1 text-[10px]">
                <span className="text-[#A19CB5]">Axis Constraint</span>
                <select
                  value={s.brush.axisConstraint}
                  onChange={(e) => s.setBrush({ axisConstraint: e.target.value as AxisConstraint })}
                  className="w-full bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 text-[10px]"
                >
                  <option value="free">Free</option>
                  <option value="normal">Normal Direction</option>
                  <option value="x">Lock X (Lateral)</option>
                  <option value="y">Lock Y (Vertical)</option>
                  <option value="z">Lock Z (Depth)</option>
                </select>
              </label>

              {s.activeTool === 'restore' && (
                <label className="block space-y-1 text-[10px]">
                  <span className="text-[#A19CB5]">Restore Reference</span>
                  <select
                    value={s.restoreTarget}
                    onChange={(e) => s.set({ restoreTarget: e.target.value as RestoreReferenceKind })}
                    className="w-full bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 text-[10px]"
                  >
                    <option value="original">Original Approved Body</option>
                    <option value="sessionStart">Session Starting Body</option>
                    <option value="savedPreset">Previous Saved Preset</option>
                    <option value="layerInput">Current Layer Undeformed Input</option>
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.brush.inverted} onChange={(e) => s.setBrush({ inverted: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Invert Brush</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.brush.precisionMode} onChange={(e) => s.setBrush({ precisionMode: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Precision (0.2×)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.brush.frontFacingOnly} onChange={(e) => s.setBrush({ frontFacingOnly: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Front-Facing Only</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.brush.connectedOnly} onChange={(e) => s.setBrush({ connectedOnly: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Surface-Connected</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.brush.pressureSensitivity} onChange={(e) => s.setBrush({ pressureSensitivity: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Pen Pressure</span>
                </label>
              </div>
            </section>

            {/* Symmetry Controls */}
            <section className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Symmetry</div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.symmetry.enabled} onChange={(e) => s.setSymmetry({ enabled: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Live X-Mirror</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.symmetry.centerlineLock} onChange={(e) => s.setSymmetry({ centerlineLock: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Centerline Lock</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.showSymmetryOverlay} onChange={(e) => s.set({ showSymmetryOverlay: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Symmetry Error Map</span>
                </label>
              </div>
              <SliderRow
                label="Mirror Tolerance"
                value={s.symmetry.toleranceMm}
                min={1}
                max={20}
                step={0.5}
                unit=" mm"
                onChange={(v) => {
                  s.setSymmetry({ toleranceMm: v });
                  session?.symmetry.setToleranceMm(v);
                }}
              />
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => { if (session?.applySymmetryTransfer('leftToRight')) s.syncFromSession(session); }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] hover:border-[#7C5CFF] text-[10px] cursor-pointer"
                >
                  L → R
                </button>
                <button
                  type="button"
                  onClick={() => { if (session?.applySymmetryTransfer('rightToLeft')) s.syncFromSession(session); }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] hover:border-[#7C5CFF] text-[10px] cursor-pointer"
                >
                  R → L
                </button>
                <button
                  type="button"
                  onClick={() => { if (session?.applySymmetryTransfer('average')) s.syncFromSession(session); }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] hover:border-[#7C5CFF] text-[10px] cursor-pointer"
                >
                  Average
                </button>
              </div>
            </section>

            {/* Mask & Protection */}
            <section className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-[#B4A2FF]">
                <span>Mask & Region Protection</span>
                <label className="flex items-center gap-1 font-normal normal-case text-[#A19CB5] cursor-pointer">
                  <input type="checkbox" checked={s.showMaskOverlay} onChange={(e) => s.set({ showMaskOverlay: e.target.checked })} className="accent-[#7C5CFF]" />
                  Show
                </label>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button type="button" onClick={() => { session?.applyMaskOperation('clear'); if (session) s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] cursor-pointer">Clear</button>
                <button type="button" onClick={() => { session?.applyMaskOperation('invert'); if (session) s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] cursor-pointer">Invert</button>
                <button type="button" onClick={() => { session?.applyMaskOperation('feather'); if (session) s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] cursor-pointer">Feather</button>
                <button type="button" onClick={() => { session?.applyMaskOperation('lockSelected'); if (session) s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] cursor-pointer">Lock Sel</button>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                {(
                  [
                    ['protectEyes', 'Protect Eyes'],
                    ['protectEyelids', 'Protect Eyelids'],
                    ['protectLips', 'Protect Lips'],
                    ['protectFacialBoundaries', 'Facial Bounds'],
                    ['protectNeckSeams', 'Neck Seams'],
                    ['protectHands', 'Protect Hands'],
                    ['protectFingers', 'Protect Fingers'],
                    ['protectFeet', 'Protect Feet'],
                    ['protectJointCenters', 'Joint Centers'],
                    ['protectAttachments', 'Attachments'],
                    ['protectUvSeams', 'UV Seams'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s.maskProtection[key]}
                      onChange={(e) => {
                        const next = { ...s.maskProtection, [key]: e.target.checked };
                        s.setMaskProtection({ [key]: e.target.checked });
                        session?.applyMaskOperation('protectSettings', next);
                      }}
                      className="accent-[#7C5CFF]"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                ))}
              </div>
            </section>

            {/* Camera & Temporary Visibility */}
            <section className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <label className="flex items-center justify-between text-[10px] bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 cursor-pointer">
                <span className="text-[#F5F3FB]">Keep Original Character (Show Skin Color)</span>
                <input
                  type="checkbox"
                  data-testid="sculpt-inspector-keep-original"
                  checked={s.keepOriginalSkin}
                  onChange={(e) => s.set({ keepOriginalSkin: e.target.checked })}
                  className="accent-[#7C5CFF]"
                />
              </label>

              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Temporary Hide (Non-Destructive)</div>
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                {(
                  [
                    ['hideHair', 'Hide Hair'],
                    ['hideUpperClothing', 'Hide Top'],
                    ['hideLowerClothing', 'Hide Bottom'],
                    ['hideFootwear', 'Hide Shoes'],
                    ['hideAccessories', 'Hide Acc'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={s[k]} onChange={(e) => s.set({ [k]: e.target.checked })} className="accent-[#7C5CFF]" />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>

              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF] pt-1">Camera & Framing</div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'],
                    ['top', 'Top'], ['bottom', 'Bottom'], ['frontThreeQuarter', '3/4 F'], ['rearThreeQuarter', '3/4 R'],
                  ] as Array<[SculptCameraAngle, string]>
                ).map(([ang, lbl]) => (
                  <button
                    key={ang}
                    type="button"
                    onClick={() => s.triggerCamera({ kind: 'angle', angle: ang })}
                    className="py-1 rounded border border-[#2A2638] bg-[#07060b] hover:border-[#7C5CFF] text-[10px] cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button type="button" onClick={() => setCameraProjection(cameraProjection === 'perspective' ? 'orthographic' : 'perspective', { persist: false })} className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer">
                  {cameraProjection === 'perspective' ? 'Persp' : 'Ortho'}
                </button>
                <button type="button" onClick={() => s.triggerCamera({ kind: 'focusSelected' })} disabled={s.selectedVertexCount === 0} className="py-1 rounded border border-[#2A2638] bg-[#07060b] disabled:opacity-40 cursor-pointer">
                  Focus Sel
                </button>
                <button type="button" onClick={() => s.triggerCamera({ kind: 'frameCharacter' })} className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer">
                  Frame All
                </button>
              </div>
              <div className="flex items-center justify-between text-[10px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={s.cameraLocked} onChange={(e) => s.set({ cameraLocked: e.target.checked })} className="accent-[#7C5CFF]" />
                  <span>Lock Camera Orbit</span>
                </label>
                <span className="text-[#A19CB5]">Deform max: {s.maxDisplacementMm} mm</span>
              </div>
              <SliderRow
                label="Near Clipping Plane"
                value={s.cameraNearPlane}
                min={0.005}
                max={0.2}
                step={0.005}
                unit=" m"
                onChange={(v) => s.set({ cameraNearPlane: v })}
              />
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="Bookmark name..."
                  value={bookmarkName}
                  onChange={(e) => setBookmarkName(e.target.value)}
                  className="flex-1 bg-[#07060b] border border-[#2A2638] rounded px-1.5 py-0.5 text-[10px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    s.addCameraBookmark({
                      id: `bm_${Date.now()}`,
                      name: bookmarkName.trim() || `View ${s.cameraBookmarks.length + 1}`,
                      position: [0, 1.0, 2.5],
                      target: [0, 0.9, 0],
                      projection: cameraProjection,
                      fov: 38,
                      zoom: 240,
                    });
                    setBookmarkName('');
                  }}
                  className="px-2 py-0.5 rounded border border-[#2A2638] bg-[#07060b] text-[10px] cursor-pointer"
                >
                  Save View
                </button>
              </div>
              {s.cameraBookmarks.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {s.cameraBookmarks.map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => s.triggerCamera({ kind: 'bookmark', bookmark: bm })}
                      className="px-1.5 py-0.5 rounded bg-[#07060b] border border-[#2A2638] text-[9px] text-[#B4A2FF] cursor-pointer"
                    >
                      {bm.name}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* ================= LAYERS TAB ================= */}
        {s.activeTab === 'layers' && session && (
          <section className="space-y-2">
            <div className="flex gap-1">
              <input
                type="text"
                placeholder="New layer name..."
                value={newLayerName}
                onChange={(e) => setNewLayerName(e.target.value)}
                className="flex-1 bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 text-[10px]"
              />
              <button
                type="button"
                data-testid="sculpt-add-layer-btn"
                onClick={() => {
                  session.editLayers('Add layer', () => session.layers.addLayer(newLayerName || undefined));
                  setNewLayerName('');
                  s.syncFromSession(session);
                }}
                className="px-2 py-1 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>

            <div className="space-y-1.5">
              {s.layers.map((layer, idx) => {
                const isActive = layer.id === s.activeLayerId;
                return (
                  <div
                    key={layer.id}
                    data-testid={`sculpt-layer-${layer.id}`}
                    className={`rounded border p-2 space-y-1.5 ${
                      isActive ? 'border-[#7C5CFF] bg-[#7C5CFF]/15' : 'border-[#2A2638] bg-[#17141F]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      {renameLayerId === layer.id ? (
                        <input
                          type="text"
                          value={renameDraft}
                          autoFocus
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => {
                            session.editLayers('Rename layer', () => session.layers.renameLayer(layer.id, renameDraft));
                            setRenameLayerId(null);
                            s.syncFromSession(session);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              session.editLayers('Rename layer', () =>
                                session.layers.renameLayer(layer.id, renameDraft),
                              );
                              setRenameLayerId(null);
                              s.syncFromSession(session);
                            }
                          }}
                          className="flex-1 bg-[#07060b] border border-[#7C5CFF] rounded px-1.5 py-0.5 text-[10px]"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            session.layers.setActiveLayer(layer.id);
                            s.syncFromSession(session);
                          }}
                          onDoubleClick={() => {
                            setRenameLayerId(layer.id);
                            setRenameDraft(layer.name);
                          }}
                          className="flex-1 text-left font-medium truncate cursor-pointer"
                          title="Click to select, double-click to rename"
                        >
                          {layer.name}
                        </button>
                      )}

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          title="Toggle visibility"
                          onClick={() => {
                            session.editLayers('Edit layer', () =>
                              session.layers.setLayerProps(layer.id, { visible: !layer.visible }),
                            );
                            s.syncFromSession(session);
                          }}
                          className="p-1 rounded hover:bg-[#2A2638] cursor-pointer"
                        >
                          {layer.visible ? <Eye className="w-3 h-3 text-[#B4A2FF]" /> : <EyeOff className="w-3 h-3 text-[#A19CB5]" />}
                        </button>
                        <button
                          type="button"
                          title="Lock / Unlock layer"
                          onClick={() => {
                            session.editLayers('Edit layer', () =>
                              session.layers.setLayerProps(layer.id, { locked: !layer.locked }),
                            );
                            s.syncFromSession(session);
                          }}
                          className="p-1 rounded hover:bg-[#2A2638] cursor-pointer"
                        >
                          {layer.locked ? <Lock className="w-3 h-3 text-amber-300" /> : <Unlock className="w-3 h-3 text-[#A19CB5]" />}
                        </button>
                        <button
                          type="button"
                          title="Duplicate layer"
                          onClick={() => {
                            session.editLayers('Duplicate layer', () => session.layers.duplicateLayer(layer.id));
                            s.syncFromSession(session);
                          }}
                          className="p-1 rounded hover:bg-[#2A2638] cursor-pointer"
                        >
                          <Copy className="w-3 h-3 text-[#A19CB5]" />
                        </button>
                        <button
                          type="button"
                          title="Delete layer"
                          disabled={s.layers.length <= 1}
                          onClick={() => {
                            session.editLayers('Delete layer', () => session.layers.deleteLayer(layer.id));
                            s.syncFromSession(session);
                          }}
                          className="p-1 rounded hover:bg-[#2A2638] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 text-red-300" />
                        </button>
                      </div>
                    </div>

                    <SliderRow
                      label={`Strength (${layer.activeVertexCount} verts · max ${layer.maxDisplacementMm} mm)`}
                      value={layer.strength}
                      min={0}
                      max={1.5}
                      step={0.05}
                      onChange={(v) => {
                        session.editLayers('Edit layer', () => session.layers.setLayerProps(layer.id, { strength: v }));
                        s.syncFromSession(session);
                      }}
                    />

                    <div className="flex items-center justify-between text-[9px] text-[#A19CB5]">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={layer.symmetryEnabled}
                          onChange={(e) => {
                            session.editLayers('Edit layer', () =>
                              session.layers.setLayerProps(layer.id, { symmetryEnabled: e.target.checked }),
                            );
                            s.syncFromSession(session);
                          }}
                          className="accent-[#7C5CFF]"
                        />
                        <span>Symmetry Enabled</span>
                      </label>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            session.editLayers('Reorder layer', () => session.layers.reorderLayer(layer.id, 'up'));
                            s.syncFromSession(session);
                          }}
                          className="px-1 border border-[#2A2638] rounded disabled:opacity-30 cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === s.layers.length - 1}
                          onClick={() => {
                            session.editLayers('Reorder layer', () => session.layers.reorderLayer(layer.id, 'down'));
                            s.syncFromSession(session);
                          }}
                          className="px-1 border border-[#2A2638] rounded disabled:opacity-30 cursor-pointer"
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ================= ANATOMY REGION EDITOR TAB ================= */}
        {s.activeTab === 'anatomy' && session && (
          <section className="space-y-2.5">
            <details className="rounded border border-white/10 p-2">
            <summary>Quad refinement · {session.geometry.vertexCount.toLocaleString()} vertices</summary>
            {session.geometry.sourceGeometry.userData.sculptRevision ?
              <p>Refined level {session.geometry.sourceGeometry.userData.sculptRevision.level}. Discard to return to the applied version.</p> :
              <>
              <div className="grid grid-cols-2 gap-1 py-2">{regions.map(r=><label key={r}><input type="checkbox" checked={selected.includes(r)} onChange={()=>setSelected(selected.includes(r)?selected.filter(a=>a!==r):[...selected,r])}/> {r}</label>)}</div>
              <select aria-label="Refinement level" value={level} onChange={e=>setLevel(e.target.value==='1'?1:2)}><option value="1">1 · Refined</option><option value="2">2 · Detailed</option></select>
              <p>Starts a new undo history. Layers and masks transfer. Save a preset first to retain the original edits.</p>
              <button disabled={!selected.length} onClick={()=>{try{s.set({candidate:session.refineSnapshot({level,regions:selected})})}catch(error){s.set({statusBanner:String(error)})}}}>Create candidate</button>
              </>}
            </details>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['headFace', 'Head/Face'],
                  ['neck', 'Neck'],
                  ['shouldersTorso', 'Shoulders'],
                  ['arms', 'Arms'],
                  ['torsoWaist', 'Torso'],
                  ['pelvisLegs', 'Pelvis/Legs'],
                ] as Array<[AnatomicalRegionControlGroup, string]>
              ).map(([gid, label]) => (
                <button
                  key={gid}
                  type="button"
                  onClick={() => setAnatomyGroup(gid)}
                  className={`py-1 px-1.5 rounded border text-[10px] cursor-pointer ${
                    anatomyGroup === gid
                      ? 'bg-[#7C5CFF] text-[#07060b] font-semibold border-[#B4A2FF]'
                      : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {ANATOMICAL_CONTROLS.filter((c) => c.group === anatomyGroup).map((ctrl) => {
                const val = s.anatomicalParams[ctrl.id] ?? 0;
                return (
                  <div key={ctrl.id} className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-medium text-[#F5F3FB]">{ctrl.label}</span>
                      <span
                        className={`px-1 rounded text-[8px] uppercase ${
                          ctrl.classification === 'structural'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {ctrl.classification}
                      </span>
                    </div>
                    <SliderRow
                      testId={`sculpt-param-${ctrl.id}`}
                      label={ctrl.description}
                      value={val}
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      unit={` ${ctrl.unit}`}
                      onPointerDown={() => session.beginAnatomicalDrag()}
                      onPointerUp={() => {
                        session.commitAnatomicalDrag(ctrl.label);
                        s.syncFromSession(session);
                      }}
                      onChange={(next) => {
                        session.setAnatomicalParam(ctrl.id, next, false);
                        s.syncFromSession(session);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ================= SELECTION & PROPORTIONAL EDIT TAB ================= */}
        {s.activeTab === 'selection' && session && (
          <section className="space-y-2.5">
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Selection Mode</div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['vertex', 'Vertex'],
                    ['edge', 'Edge'],
                    ['face', 'Face'],
                    ['brush', 'Brush'],
                    ['box', 'Box'],
                    ['lasso', 'Lasso'],
                    ['connected', 'Shell'],
                    ['region', 'Region'],
                  ] as Array<[SculptSelectionMode, string]>
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => s.set({ activeTool: 'select', selectionMode: m })}
                    className={`py-1 rounded border text-[10px] cursor-pointer ${
                      s.selectionMode === m
                        ? 'bg-[#7C5CFF]/30 border-[#7C5CFF] text-[#B4A2FF]'
                        : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 gap-1 text-[10px]">
                <button type="button" onClick={() => { session.selection.expand(); s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer">Expand</button>
                <button type="button" onClick={() => { session.selection.shrink(); s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer">Shrink</button>
                <button type="button" onClick={() => { session.selection.invert(); s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer">Invert</button>
                <button type="button" onClick={() => { session.selection.clear(); s.syncFromSession(session); }} className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer">Clear</button>
              </div>
            </div>

            {/* Region Selection */}
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-1.5">
              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Select by Anatomical Region</div>
              <div className="grid grid-cols-3 gap-1 max-h-36 overflow-y-auto">
                {ANATOMICAL_REGIONS.map((reg) => (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => {
                      const bonePos = new Map<string, import('three').Vector3>();
                      for (const b of session.instance.allBones) {
                        bonePos.set(b.name, b.getWorldPosition(new (session.bodyMesh.position.constructor as typeof import('three').Vector3)()));
                      }
                      session.selection.selectByAnatomicalRegion(reg.id, bonePos, false);
                      s.set({ selectedRegion: reg.id });
                      s.syncFromSession(session);
                    }}
                    className={`px-1.5 py-1 rounded border text-[9px] truncate cursor-pointer ${
                      s.selectedRegion === reg.id ? 'border-[#7C5CFF] bg-[#7C5CFF]/20' : 'border-[#2A2638] bg-[#07060b]'
                    }`}
                  >
                    {reg.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Numerical XYZ & Proportional Move */}
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold uppercase text-[#B4A2FF]">Selected Vertices ({s.selectedVertexCount})</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = s.selectionSpace === 'character' ? 'local' : 'character';
                    s.set({
                      selectionSpace: next,
                      selectionCentroid: session.selection.getSelectionCentroid(next),
                    });
                  }}
                  className="text-[9px] text-[#B4A2FF] underline cursor-pointer"
                >
                  Space: {s.selectionSpace}
                </button>
              </div>

              {s.selectionCentroid ? (
                <div className="font-mono text-[10px] text-[#A19CB5] bg-[#07060b] p-1.5 rounded border border-[#2A2638]">
                  Center: X={s.selectionCentroid[0].toFixed(4)}m · Y={s.selectionCentroid[1].toFixed(4)}m · Z={s.selectionCentroid[2].toFixed(4)}m
                </div>
              ) : (
                <div className="text-[10px] text-[#A19CB5]">No vertices selected.</div>
              )}

              <SliderRow
                label="Proportional Radius"
                value={s.proportionalRadius * 1000}
                min={0}
                max={250}
                step={2}
                unit=" mm"
                onChange={(v) => s.set({ proportionalRadius: v / 1000 })}
              />

              <div className="grid grid-cols-3 gap-1.5">
                {(['X (mm)', 'Y (mm)', 'Z (mm)'] as const).map((lbl, idx) => (
                  <label key={lbl} className="text-[9px] text-[#A19CB5] space-y-0.5">
                    <span>{lbl}</span>
                    <input
                      type="number"
                      step={0.5}
                      value={numericDelta[idx]}
                      onChange={(e) => {
                        const next: [string, string, string] = [...numericDelta] as [string, string, string];
                        next[idx] = e.target.value;
                        setNumericDelta(next);
                      }}
                      className="w-full bg-[#07060b] border border-[#2A2638] rounded px-1.5 py-1 font-mono text-[10px] text-[#F5F3FB]"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={s.selectedVertexCount === 0}
                onClick={() => {
                  const dx = (parseFloat(numericDelta[0]) || 0) / 1000;
                  const dy = (parseFloat(numericDelta[1]) || 0) / 1000;
                  const dz = (parseFloat(numericDelta[2]) || 0) / 1000;
                  if (dx === 0 && dy === 0 && dz === 0) return;
                  session.applyProportionalMove({
                    deltaCharacterSpace: [dx, dy, dz],
                    radiusMeters: s.proportionalRadius,
                    falloff: s.proportionalFalloff,
                    hardness: s.brush.hardness,
                    connectedOnly: s.brush.connectedOnly,
                    symmetry: s.symmetry,
                  });
                  s.syncFromSession(session);
                }}
                className="w-full py-1 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] disabled:opacity-40 cursor-pointer"
              >
                Apply Offset to Selection
              </button>
            </div>
          </section>
        )}

        {/* ================= RIG & SKIN WEIGHTS TAB ================= */}
        {s.activeTab === 'rig' && session && (
          <section className="space-y-2.5">
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold uppercase text-[#B4A2FF]">Skeleton Adaptation</span>
                <span className="font-mono text-amber-300">{s.rigStatus?.classification ?? 'surface'}</span>
              </div>
              <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
                <input type="checkbox" checked={s.showJointPreview} onChange={(e) => s.set({ showJointPreview: e.target.checked })} className="accent-[#7C5CFF]" />
                <span>Show Joint Preview (Cyan=Orig, Amber=Proposed)</span>
              </label>

              {s.rigStatus && s.rigStatus.proposals.length > 0 ? (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {s.rigStatus.proposals.map((p) => (
                    <div key={p.boneName} className="flex items-center justify-between text-[10px] bg-[#07060b] px-2 py-1 rounded border border-[#2A2638]">
                      <span>{p.boneName}</span>
                      <span className="font-mono text-amber-300">Δ {p.deltaMm} mm</span>
                    </div>
                  ))}
                  <button
                    type="button"
                    data-testid="sculpt-commit-rig-btn"
                    onClick={() => {
                      session.commitRigProposals();
                      s.syncFromSession(session);
                    }}
                    className="w-full py-1 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] cursor-pointer"
                  >
                    Commit Skeleton Joint Adaptation
                  </button>
                </div>
              ) : (
                <div className="text-[10px] text-[#A19CB5]">
                  Surface edits preserve original joint centers. Adjust a structural anatomy slider (e.g. Shoulder Width, Arm Length, Leg Length) to preview joint adaptation.
                </div>
              )}
            </div>

            {/* Skin Weight Tools */}
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Skin Weight Adaptation</div>
              <label className="block space-y-1 text-[10px]">
                <span className="text-[#A19CB5]">Target Bone</span>
                <select
                  value={s.selectedWeightBone ?? ''}
                  onChange={(e) => s.set({ selectedWeightBone: e.target.value })}
                  className="w-full bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 text-[10px]"
                >
                  {session.instance.allBones.map((b) => (
                    <option key={b.name} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </label>

              <SliderRow
                label="Paint Weight Target"
                value={s.weightBrushTarget}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => s.set({ weightBrushTarget: v })}
              />

              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <button
                  type="button"
                  disabled={s.selectedVertexCount === 0 || !s.selectedWeightBone}
                  onClick={() => {
                    if (!s.selectedWeightBone) return;
                    session.editLayers('Assign weights', () =>
                      session.weightAdaptation.paintBoneWeight(
                        session.selection.getSelectedVertexIndices(),
                        s.selectedWeightBone!,
                        s.weightBrushTarget,
                        0.65,
                        s.symmetry.enabled,
                      ),
                    );
                    s.syncFromSession(session);
                  }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] disabled:opacity-40 cursor-pointer"
                >
                  Assign to Sel
                </button>
                <button
                  type="button"
                  disabled={s.selectedVertexCount === 0}
                  onClick={() => {
                    session.editLayers('Smooth weights', () =>
                      session.weightAdaptation.smoothWeights(session.selection.getSelectedVertexIndices(), 0.5),
                    );
                    s.syncFromSession(session);
                  }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] disabled:opacity-40 cursor-pointer"
                >
                  Smooth Sel Weights
                </button>
                <button
                  type="button"
                  onClick={() => {
                    session.editLayers('Normalize weights', () =>
                      session.weightAdaptation.normalizeWeights(
                        s.selectedVertexCount > 0 ? session.selection.getSelectedVertexIndices() : undefined,
                      ),
                    );
                    s.syncFromSession(session);
                  }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] cursor-pointer"
                >
                  Normalize Weights
                </button>
                <button
                  type="button"
                  onClick={() => {
                    session.editLayers('Restore weights', () => session.weightAdaptation.restoreOriginalWeights());
                    s.syncFromSession(session);
                  }}
                  className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-amber-200 cursor-pointer"
                >
                  Restore Orig Weights
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ================= CLOTHING / CLOTHENGINE TAB ================= */}
        {s.activeTab === 'clothing' && session && (
          <section className="space-y-2.5">
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Clothing Preview Style</div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['full', 'Full Clothing'],
                    ['transparent', 'Transparent'],
                    ['wireframe', 'Wireframe'],
                    ['bodyUnder', 'Body Underneath'],
                    ['clearance', 'Clearance Heatmap'],
                    ['collision', 'Collision Check'],
                  ] as Array<[ClothingPreviewStyle, string]>
                ).map(([stId, lbl]) => (
                  <button
                    key={stId}
                    type="button"
                    onClick={() => s.set({ viewportMode: 'clothing', clothingPreviewStyle: stId })}
                    className={`py-1 rounded border text-[10px] cursor-pointer ${
                      s.viewportMode === 'clothing' && s.clothingPreviewStyle === stId
                        ? 'bg-[#7C5CFF] text-[#07060b] font-semibold border-[#B4A2FF]'
                        : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold uppercase text-[#B4A2FF]">ClothEngine Fitting Modes</span>
                {s.garmentFitStatus?.stale && (
                  <span className="text-amber-300 font-mono">Stale</span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['live', 'Live Fit'],
                    ['recalculate', 'Recalculate'],
                    ['validate', 'Validate Fit'],
                  ] as Array<[GarmentFitMode, string]>
                ).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`sculpt-fit-${mode}`}
                    onClick={() => {
                      s.set({ garmentFitMode: mode });
                      void session.fitGarments(mode).then(() => s.syncFromSession(session));
                    }}
                    className="py-1.5 rounded bg-[#7C5CFF]/25 border border-[#7C5CFF] hover:bg-[#7C5CFF]/40 text-[10px] font-medium cursor-pointer flex items-center justify-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> {lbl}
                  </button>
                ))}
              </div>

              {s.garmentFitStatus?.entries.map((entry) => (
                <div key={entry.meshName} className="rounded border border-[#2A2638] bg-[#07060b] p-2 space-y-1 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#F5F3FB] truncate">{entry.meshName}</span>
                    <span className={entry.supported ? 'text-emerald-300' : 'text-amber-300'}>
                      {entry.supported ? entry.modeApplied : 'Unsupported'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 font-mono text-[9px] text-[#A19CB5]">
                    <span>Min: {entry.minClearanceMm}mm</span>
                    <span>Mean: {entry.meanClearanceMm}mm</span>
                    <span>Pen: {entry.penetrationCount}</span>
                  </div>
                  {entry.warnings.map((w, i) => (
                    <div key={i} className="text-[9px] text-amber-300">• {w}</div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ================= ANIMATION VALIDATION TAB ================= */}
        {s.activeTab === 'animation' && session && (
          <section className="space-y-2.5">
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold uppercase text-[#B4A2FF]">Diagnostic Pose Set</span>
                <button
                  type="button"
                  onClick={() => s.set({ testPose: 'original', testAnimClip: '', testAnimPlaying: false })}
                  className="text-[#B4A2FF] underline cursor-pointer"
                >
                  Return to Edit Pose
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto">
                {DEBUG_POSES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`sculpt-pose-${p.id}`}
                    onClick={() => s.set({ testPose: p.id, testAnimClip: '', testAnimPlaying: false })}
                    className={`px-2 py-1 rounded border text-left text-[10px] cursor-pointer ${
                      s.testPose === p.id && !s.testAnimClip
                        ? 'bg-[#7C5CFF]/25 border-[#7C5CFF] text-[#F5F3FB]'
                        : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {config.body.assetId === 'body_male_alex_v2' && (
              <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
                <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Test Animation Clips (Alex v2)</div>
                <div className="grid grid-cols-3 gap-1">
                  {['Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump'].map((clip) => (
                    <button
                      key={clip}
                      type="button"
                      onClick={() => s.set({ testAnimClip: clip, testAnimPlaying: true, testAnimSeek: 0 })}
                      className={`py-1 rounded border text-[10px] cursor-pointer ${
                        s.testAnimClip === clip
                          ? 'bg-[#7C5CFF] text-[#07060b] font-semibold'
                          : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'
                      }`}
                    >
                      {clip.replace('_Forward', '')}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!s.testAnimClip}
                    onClick={() => s.set({ testAnimPlaying: !s.testAnimPlaying })}
                    className="px-2 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" /> {s.testAnimPlaying ? 'Pause' : 'Play'}
                  </button>
                  <SliderRow
                    label="Speed"
                    value={s.testAnimSpeed}
                    min={0.2}
                    max={1.5}
                    step={0.1}
                    unit="×"
                    onChange={(v) => s.set({ testAnimSpeed: v })}
                  />
                </div>
              </div>
            )}
          </section>
        )}

        {/* ================= VALIDATION & PRESETS TAB ================= */}
        {s.activeTab === 'validation' && session && (
          <section className="space-y-2.5">
            {s.validationReport && (
              <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase text-[#B4A2FF]">Validation Status</span>
                  <span
                    data-testid="sculpt-validation-badge"
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase flex items-center gap-1 ${
                      s.validationReport.status === 'red'
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                        : s.validationReport.status === 'yellow'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    }`}
                  >
                    {s.validationReport.status === 'green' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <AlertTriangle className="w-3 h-3" />
                    )}
                    {s.validationReport.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 font-mono text-[9px] text-[#A19CB5] bg-[#07060b] p-1.5 rounded border border-[#2A2638]">
                  <span>Collapsed: {s.validationReport.collapsedTriangles}</span>
                  <span>Flipped: {s.validationReport.flippedFaces}</span>
                  <span>Seam splits: {s.validationReport.seamSplits}</span>
                  <span>Spikes: {s.validationReport.spikeVertices}</span>
                  <span>Max stretch: {s.validationReport.maxStretchRatio}×</span>
                  <span>Min comp: {s.validationReport.minCompressionRatio}×</span>
                </div>

                {s.validationReport.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`rounded border p-1.5 text-[10px] ${
                      issue.level === 'red'
                        ? 'border-red-500/40 bg-red-500/10 text-red-200'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    {issue.message}
                  </div>
                ))}
              </div>
            )}

            {/* Saved Presets for active asset */}
            <div className="rounded border border-[#2A2638] bg-[#17141F]/70 p-2 space-y-1.5">
              <div className="text-[10px] font-semibold uppercase text-[#B4A2FF]">
                Saved Presets ({s.savedPresets.length})
              </div>
              {s.savedPresets.length === 0 ? (
                <div className="text-[10px] text-[#A19CB5]">No saved presets for {config.body.assetId} yet.</div>
              ) : (
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {s.savedPresets.map((preset) => (
                    <div
                      key={preset.presetId}
                      className="flex items-center justify-between gap-2 rounded border border-[#2A2638] bg-[#07060b] px-2 py-1 text-[10px]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[#F5F3FB]">{preset.name}</div>
                        <div className="text-[9px] text-[#A19CB5]">{preset.kind} · {preset.validationStatus}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            session.loadPreset(preset);
                            s.syncFromSession(session);
                            s.set({ statusBanner: `Loaded preset "${preset.name}".` });
                          } catch (err) {
                            s.set({ statusBanner: err instanceof Error ? err.message : 'Incompatible preset.' });
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-[#7C5CFF]/25 border border-[#7C5CFF] text-[#B4A2FF] cursor-pointer"
                      >
                        Load
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};

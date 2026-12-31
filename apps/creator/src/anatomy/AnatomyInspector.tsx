import React, { useMemo, useState } from 'react';
import type { CharacterInstance } from '@character-studio/character-assembler';
import {
  Activity,
  AlertTriangle,
  Bone,
  Camera,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Ruler,
  Scissors,
  Search,
  Shirt,
  Sliders,
  Clapperboard,
  Trash2,
  X,
} from 'lucide-react';
import { BodyAnalysis } from './BodyAnalysis';
import { ANATOMICAL_REGIONS } from './anatomicalRegions';
import { DEBUG_POSES } from './DeformationInspector';
import { buildDiagnosticJsonReport, triggerDownloadBlob } from './DiagnosticReportExporter';
import { categorizeMesh, collectCharacterMeshes } from './deformedMesh';
import { auditSkinWeights, inspectVertexWeights } from './SkinWeightVisualizer';
import { useCreatorStore } from '../store/useCreatorStore';
import type {
  AnatomyCameraAngle,
  AnatomyFocusPreset,
  AnatomyTab,
  CrossSectionOrientation,
  CrossSectionPresetId,
  MeshCategory,
  NormalDisplayMode,
  SkinWeightMode,
  VisualizationMode,
} from './types';
import { useAnatomyStore } from './useAnatomyStore';
import { useMotion } from '../runtime/alexMotion';

interface AnatomyInspectorProps {
  instance: CharacterInstance | null;
  cameraProjection: 'perspective' | 'orthographic';
  setCameraProjection: (p: 'perspective' | 'orthographic') => void;
}

const TABS: Array<{ id: AnatomyTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'cloth', label: 'Cloth', icon: Ruler },
  { id: 'display', label: 'Display', icon: Eye },
  { id: 'anatomy', label: 'Anatomy', icon: Layers },
  { id: 'measurements', label: 'Measure', icon: Ruler },
  { id: 'geometry', label: 'Geometry', icon: Scissors },
  { id: 'skeleton', label: 'Skeleton', icon: Bone },
  { id: 'weights', label: 'Weights', icon: Activity },
  { id: 'morphs', label: 'Morphs', icon: Sliders },
  { id: 'clothing', label: 'Clothing', icon: Shirt },
  { id: 'animation', label: 'Anim', icon: Clapperboard },
  { id: 'diagnostics', label: 'Diag', icon: AlertTriangle },
];

const VIS_MODES: Array<{ id: VisualizationMode; label: string; tip: string }> = [
  { id: 'original', label: 'Original', tip: 'Unmodified Morphora rendering' },
  { id: 'clay', label: 'Solid Clay', tip: 'Neutral matte grey surface, no textures or rim light' },
  { id: 'wireframe', label: 'Wireframe', tip: 'Actual triangulated topology overlay' },
  { id: 'skeleton', label: 'Skeleton', tip: 'Translucent body with bones & selected bone influence' },
  { id: 'xray', label: 'X-Ray', tip: 'Independent per-category opacity layers' },
  { id: 'weights', label: 'Weights', tip: 'Skin-weight influence heatmap (blue -> red)' },
  { id: 'normals', label: 'Normals', tip: 'World normals, facing check, inverted & degenerate faces' },
  { id: 'regions', label: 'Regions', tip: 'Approximate 27 anatomical region bands' },
  { id: 'symmetry', label: 'Symmetry', tip: 'Left-right mirrored surface error heatmap' },
  { id: 'clothing', label: 'Clearance', tip: 'Garment-to-body distance heatmap' },
  { id: 'deformation', label: 'Stretch', tip: 'Edge stretch/compression vs neutral pose' },
  { id: 'morphDisplacement', label: 'Morph Δ', tip: 'Displacement magnitude vs zeroed morphs' },
];

const Section: React.FC<{
  title: string;
  defaultOpen?: boolean;
  badge?: string;
  children: React.ReactNode;
}> = ({ title, defaultOpen = true, badge, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded border border-[#2A2638] bg-[#17141F]/70">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#B4A2FF] hover:bg-[#2A2638]/40 cursor-pointer"
      >
        <span className="flex items-center gap-1">
          {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          {title}
        </span>
        {badge && <span className="font-mono text-[9px] text-[#A19CB5] font-normal normal-case">{badge}</span>}
      </button>
      {open && <div className="px-2 pb-2 pt-1 space-y-2 border-t border-[#2A2638]/60">{children}</div>}
    </div>
  );
};

const SliderLine: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
  title?: string;
}> = ({ label, value, min, max, step, unit = '', onChange, title }) => (
  <label className="block space-y-0.5 text-[10px]" title={title}>
    <div className="flex justify-between text-[#A19CB5]">
      <span className="truncate">{label}</span>
      <span className="font-mono text-[#F5F3FB]">{value.toFixed(step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0)}{unit}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full studio-slider"
    />
  </label>
);

const CheckLine: React.FC<{
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  note?: string;
  disabled?: boolean;
}> = ({ label, checked, onChange, note, disabled }) => (
  <label className={`flex items-center justify-between gap-2 text-[10px] ${disabled ? 'opacity-45' : 'cursor-pointer'}`} title={note}>
    <span className="text-[#F5F3FB] truncate">{label}</span>
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className="accent-[#7C5CFF]"
    />
  </label>
);

const ConfidenceTag: React.FC<{ level: 'exact' | 'derived' | 'estimated' | 'unavailable' }> = ({ level }) => {
  const styles: Record<typeof level, string> = {
    exact: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    derived: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    estimated: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    unavailable: 'bg-[#2A2638]/60 text-[#A19CB5] border-[#2A2638]',
  };
  return (
    <span className={`px-1 rounded border text-[8px] uppercase ${styles[level]}`}>
      {level}
    </span>
  );
};

export const AnatomyInspector: React.FC<AnatomyInspectorProps> = ({
  instance,
  cameraProjection,
  setCameraProjection,
}) => {
  const s = useAnatomyStore();
  const motion = useMotion();
  const [issueSeverityFilter, setIssueSeverityFilter] = useState<'all' | 'error' | 'warning' | 'info'>('all');

  const presentCategories = useMemo(() => {
    const set = new Set<MeshCategory>();
    if (instance) {
      for (const m of collectCharacterMeshes(instance.object3D)) set.add(categorizeMesh(m));
    }
    return set;
  }, [instance, s.meshStats]);

  const filteredBones = useMemo(() => {
    const q = s.boneSearch.trim().toLowerCase();
    return s.bones.filter((b) => !q || b.name.toLowerCase().includes(q));
  }, [s.bones, s.boneSearch]);

  const filteredMeshes = useMemo(() => {
    const q = s.meshSearch.trim().toLowerCase();
    return s.meshStats.filter((m) => !q || m.meshName.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  }, [s.meshStats, s.meshSearch]);

  const selectedBone = useMemo(
    () => s.bones.find((b) => b.name === s.selectedBoneName) ?? null,
    [s.bones, s.selectedBoneName],
  );

  const vertexWeightDetail = useMemo(() => {
    if (!instance || s.inspectedVertexIndex === null) return null;
    const meshes = collectCharacterMeshes(instance.object3D);
    const target = meshes.find((m) => m.name === s.selectedMeshName) ?? meshes[0];
    return target ? inspectVertexWeights(target, s.inspectedVertexIndex) : null;
  }, [instance, s.inspectedVertexIndex, s.selectedMeshName]);

  const handleExportJson = () => {
    if (!instance) return;
    const json = buildDiagnosticJsonReport({ instance, anatomy: useAnatomyStore.getState() });
    const safeName = instance.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'character';
    triggerDownloadBlob(new Blob([json], { type: 'application/json' }), `${safeName}_anatomy_report.json`);
  };

  if (!s.inspectorOpen) {
    return (
      <div className="shrink-0 h-full flex flex-col items-center border-l border-[#2A2638] bg-[#0F0D16] py-2 px-1 gap-2">
        <button
          type="button"
          title="Expand Anatomy View Inspector"
          onClick={() => s.set({ inspectorOpen: true })}
          className="p-1.5 rounded border border-[#2A2638] bg-[#17141F] text-[#B4A2FF] hover:border-[#7C5CFF] cursor-pointer"
        >
          <PanelRightOpen className="w-3.5 h-3.5" />
        </button>
        <span className="[writing-mode:vertical-rl] text-[10px] tracking-widest uppercase text-[#A19CB5]">
          Anatomy View
        </span>
      </div>
    );
  }

  return (
    <aside
      data-testid="anatomy-inspector"
      className="w-[348px] shrink-0 h-full border-l border-[#2A2638] bg-[#0F0D16] text-[#F5F3FB] flex flex-col overflow-hidden select-none"
    >
      {/* Header */}
      <div className="px-2.5 py-2 border-b border-[#2A2638] flex items-center justify-between gap-2 bg-[#14131D]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#7C5CFF]" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F5F3FB]">
              Anatomy View
            </span>
            <span className="px-1 rounded bg-[#7C5CFF]/20 text-[9px] text-[#B4A2FF] font-mono">DEV</span>
          </div>
          <div className="text-[9px] text-[#A19CB5] truncate">
            {instance?.config.body.assetId ?? 'No character'} · Shift+A
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Clear All Overlays"
            data-testid="anatomy-clear-all"
            onClick={() => s.clearAllOverlays()}
            className="px-1.5 py-1 rounded border border-[#2A2638] bg-[#17141F] text-[9px] text-[#F5F3FB] hover:border-[#7C5CFF] flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3 text-[#B4A2FF]" /> Clear
          </button>
          <button
            type="button"
            title="Collapse Panel"
            onClick={() => s.set({ inspectorOpen: false })}
            className="p-1 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] cursor-pointer"
          >
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Exit Anatomy View (Shift+A)"
            onClick={() => s.setEnabled(false)}
            className="p-1 rounded text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#2A2638] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inspection tabs */}
      <div className="grid grid-cols-5 gap-0.5 p-1 border-b border-[#2A2638] bg-[#07060b]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = s.activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`anatomy-tab-${t.id}`}
              onClick={() => s.set({ activeTab: t.id })}
              className={`flex flex-col items-center gap-0.5 py-1 rounded text-[9px] cursor-pointer transition-colors ${
                active
                  ? 'bg-[#7C5CFF]/25 text-[#B4A2FF] border border-[#7C5CFF]/60'
                  : 'text-[#A19CB5] hover:text-[#F5F3FB] hover:bg-[#17141F] border border-transparent'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body content */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2 text-[11px]">
        {s.activeTab === 'cloth' && instance && <BodyAnalysis key={instance.object3D.uuid} instance={instance} />}
        {/* ================= 1. DISPLAY ================= */}
        {s.activeTab === 'display' && (
          <>
            <Section title="Visualization Mode" badge={s.mode}>
              <div className="grid grid-cols-3 gap-1">
                {VIS_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    title={m.tip}
                    data-testid={`anatomy-mode-${m.id}`}
                    onClick={() => s.set({ mode: m.id })}
                    className={`px-1.5 py-1 rounded border text-[10px] cursor-pointer truncate ${
                      s.mode === m.id
                        ? 'bg-[#7C5CFF] text-[#07060b] font-semibold border-[#B4A2FF]'
                        : 'bg-[#07060b] text-[#F5F3FB] border-[#2A2638] hover:border-[#7C5CFF]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </Section>

            {s.mode === 'clay' && (
              <Section title="Solid Clay Lighting">
                <SliderLine label="Azimuth" value={s.clayLightAzimuth} min={-180} max={180} step={1} unit="°" onChange={(v) => s.set({ clayLightAzimuth: v })} />
                <SliderLine label="Elevation" value={s.clayLightElevation} min={-15} max={85} step={1} unit="°" onChange={(v) => s.set({ clayLightElevation: v })} />
                <SliderLine label="Intensity" value={s.clayLightIntensity} min={0.3} max={3.0} step={0.05} onChange={(v) => s.set({ clayLightIntensity: v })} />
                <CheckLine label="Vertex Cavity AO (approx)" checked={s.clayAOEnabled} onChange={(v) => s.set({ clayAOEnabled: v })} />
              </Section>
            )}

            {s.mode === 'wireframe' && (
              <Section title="Wireframe Topology" badge="Triangulated (glTF)">
                <div className="grid grid-cols-2 gap-1">
                  {(['overSolid', 'wireframeOnly'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => s.set({ wireframeStyle: st })}
                      className={`py-1 rounded border text-[10px] cursor-pointer ${s.wireframeStyle === st ? 'bg-[#7C5CFF]/30 border-[#7C5CFF] text-[#B4A2FF]' : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'}`}
                    >
                      {st === 'overSolid' ? 'Over Solid' : 'Wire Only'}
                    </button>
                  ))}
                </div>
                <SliderLine label="Line thickness" value={s.wireframeThickness} min={0.5} max={3.0} step={0.05} onChange={(v) => s.set({ wireframeThickness: v })} />
                <SliderLine label="Line opacity" value={s.wireframeOpacity} min={0.1} max={1.0} step={0.05} onChange={(v) => s.set({ wireframeOpacity: v })} />
                <CheckLine label="Front-facing edges only" checked={s.wireframeFrontOnly} onChange={(v) => s.set({ wireframeFrontOnly: v })} />
                <CheckLine label="Show hidden (back) edges" checked={s.wireframeShowHiddenEdges} onChange={(v) => s.set({ wireframeShowHiddenEdges: v })} />
                <CheckLine label="Show vertices (click for edge loop)" checked={s.wireframeShowVertices} onChange={(v) => s.set({ wireframeShowVertices: v })} />
                {s.wireframeShowVertices && (
                  <SliderLine label="Vertex size" value={s.wireframeVertexSize} min={1.5} max={8} step={0.5} unit="px" onChange={(v) => s.set({ wireframeVertexSize: v })} />
                )}
                {s.wireframeEdgeLoopVertex !== null && (
                  <div className="flex items-center justify-between text-[10px] text-[#45f0ff]">
                    <span>Edge loop seed: v{s.wireframeEdgeLoopVertex}</span>
                    <button type="button" onClick={() => s.set({ wireframeEdgeLoopVertex: null })} className="underline cursor-pointer">Clear</button>
                  </div>
                )}
                <p className="text-[9px] text-[#A19CB5]">
                  Displays actual imported triangulated glTF geometry; no native quad topology metadata embedded.
                </p>
              </Section>
            )}

            {s.mode === 'xray' && (
              <Section title="X-Ray Opacity Layers">
                <SliderLine label="Body" value={s.xrayOpacity.body} min={0} max={1} step={0.02} onChange={(v) => s.setXRayOpacity('body', v)} />
                <SliderLine label="Skeleton" value={s.xrayOpacity.skeleton} min={0} max={1} step={0.02} onChange={(v) => s.setXRayOpacity('skeleton', v)} />
                <SliderLine label="Clothing" value={s.xrayOpacity.clothing} min={0} max={1} step={0.02} onChange={(v) => s.setXRayOpacity('clothing', v)} />
                <SliderLine label="Hair" value={s.xrayOpacity.hair} min={0} max={1} step={0.02} onChange={(v) => s.setXRayOpacity('hair', v)} />
                <SliderLine label="Accessories" value={s.xrayOpacity.accessories} min={0} max={1} step={0.02} onChange={(v) => s.setXRayOpacity('accessories', v)} />
                <SliderLine label="Eyes" value={s.xrayOpacity.eyes} min={0} max={1} step={0.02} onChange={(v) => s.setXRayOpacity('eyes', v)} />
                {!presentCategories.has('eyes') && (
                  <p className="text-[9px] text-amber-300/80">
                    No separate eye mesh in this asset (eyes are painted on the body portrait atlas).
                  </p>
                )}
              </Section>
            )}

            <Section title="Surface Normals" defaultOpen={s.mode === 'normals'}>
              <div className="grid grid-cols-2 gap-1">
                {([
                  ['shaded', 'RGB Normals'],
                  ['facing', 'Front / Back'],
                  ['inverted', 'Inverted'],
                  ['degenerate', 'Degenerate'],
                ] as Array<[NormalDisplayMode, string]>).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => s.set({ mode: 'normals', normalDisplayMode: id })}
                    className={`py-1 rounded border text-[10px] cursor-pointer ${s.mode === 'normals' && s.normalDisplayMode === id ? 'bg-[#7C5CFF]/30 border-[#7C5CFF] text-[#B4A2FF]' : 'bg-[#07060b] border-[#2A2638] text-[#A19CB5]'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <CheckLine label="Vertex normal vectors" checked={s.showVertexNormals} onChange={(v) => s.set({ showVertexNormals: v })} />
              <CheckLine label="Face normal vectors" checked={s.showFaceNormals} onChange={(v) => s.set({ showFaceNormals: v })} />
              <CheckLine label="Hard edges" checked={s.showHardEdges} onChange={(v) => s.set({ showHardEdges: v })} />
              <SliderLine label="Normal length" value={s.normalLength} min={0.005} max={0.08} step={0.005} unit="m" onChange={(v) => s.set({ normalLength: v })} />
              <SliderLine label="Hard-edge angle" value={s.hardEdgeAngleDeg} min={15} max={120} step={1} unit="°" onChange={(v) => s.set({ hardEdgeAngleDeg: v })} />
            </Section>

            <Section title="Camera Presets & Export">
              <div className="grid grid-cols-4 gap-1">
                {([
                  ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'],
                  ['top', 'Top'], ['bottom', 'Bottom'], ['frontThreeQuarter', '3/4 F'], ['rearThreeQuarter', '3/4 R'],
                ] as Array<[AnatomyCameraAngle, string]>).map(([id, lbl]) => (
                  <button key={id} type="button" onClick={() => s.triggerCameraAngle(id)} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] hover:border-[#7C5CFF] cursor-pointer">
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {([
                  ['head', 'Head'], ['face', 'Face'], ['jaw', 'Jaw'], ['ears', 'Ears'],
                  ['neck', 'Neck'], ['shoulders', 'Shldr'], ['chest', 'Chest'], ['waist', 'Waist'],
                  ['hips', 'Hips'], ['hands', 'Hands'], ['knees', 'Knees'], ['feet', 'Feet'],
                ] as Array<[AnatomyFocusPreset, string]>).map(([id, lbl]) => (
                  <button key={id} type="button" onClick={() => s.triggerCameraFocus(id)} className="py-1 rounded border border-[#2A2638] bg-[#0F0D16] text-[9px] text-[#B4A2FF] hover:border-[#7C5CFF] cursor-pointer">
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() =>
                    useCreatorStore
                      .getState()
                      .setCameraProjection(cameraProjection === 'perspective' ? 'orthographic' : 'perspective', { persist: false })
                  }
                  className="flex-1 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] hover:border-[#7C5CFF] cursor-pointer"
                >
                  Proj: {cameraProjection === 'perspective' ? 'Perspective' : 'Orthographic'}
                </button>
                <button
                  type="button"
                  onClick={() => s.triggerCameraReset()}
                  className="px-2 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] hover:border-[#7C5CFF] flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
              <CheckLine label="Lock camera rotation" checked={s.cameraLockRotation} onChange={(v) => s.set({ cameraLockRotation: v })} />
              <CheckLine label="Auto-rotate" checked={s.cameraAutoRotate} onChange={(v) => s.set({ cameraAutoRotate: v })} />
              {s.cameraAutoRotate && (
                <SliderLine label="Rotation speed" value={s.cameraAutoRotateSpeed} min={0.2} max={6} step={0.2} onChange={(v) => s.set({ cameraAutoRotateSpeed: v })} />
              )}
              {cameraProjection === 'perspective' && (
                <SliderLine label="FOV" value={s.cameraFov} min={18} max={75} step={1} unit="°" onChange={(v) => s.set({ cameraFov: v })} />
              )}
              <div className="grid grid-cols-2 gap-1">
                <button type="button" onClick={() => s.triggerScreenshot(true)} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] hover:border-[#7C5CFF] flex items-center justify-center gap-1 cursor-pointer">
                  <Camera className="w-3 h-3" /> PNG (Overlays)
                </button>
                <button type="button" onClick={() => s.triggerScreenshot(false)} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] hover:border-[#7C5CFF] flex items-center justify-center gap-1 cursor-pointer">
                  <Camera className="w-3 h-3" /> PNG (Clean)
                </button>
              </div>
              <button type="button" onClick={() => s.triggerSixAngleExport(true)} className="w-full py-1 rounded bg-[#7C5CFF]/25 border border-[#7C5CFF] text-[#B4A2FF] text-[10px] hover:bg-[#7C5CFF]/35 flex items-center justify-center gap-1 cursor-pointer">
                <Download className="w-3 h-3" /> Export 6-Angle Ortho Sheet
              </button>
            </Section>
          </>
        )}

        {/* ================= 2. ANATOMY ================= */}
        {s.activeTab === 'anatomy' && (
          <>
            <Section title="Anatomical Landmarks" badge={`${s.landmarks.length}`}>
              <CheckLine label="Show landmarks" checked={s.showLandmarks} onChange={(v) => s.set({ showLandmarks: v })} />
              <CheckLine label="Show labels" checked={s.showLandmarkLabels} onChange={(v) => s.set({ showLandmarkLabels: v })} />
              <CheckLine label="Skeletal joints (cyan ◆)" checked={s.showLandmarkJoints} onChange={(v) => s.set({ showLandmarkJoints: v })} />
              <CheckLine label="Surface landmarks (amber ●)" checked={s.showLandmarkSurface} onChange={(v) => s.set({ showLandmarkSurface: v })} />
              <div className="max-h-40 overflow-y-auto space-y-0.5 pr-1">
                {s.landmarks.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => s.triggerFocusPoint(lm.position, 0.42)}
                    className="w-full flex items-center justify-between px-1.5 py-0.5 rounded hover:bg-[#2A2638]/50 text-[10px] cursor-pointer"
                  >
                    <span className="flex items-center gap-1 truncate">
                      <span className={`inline-block w-1.5 h-1.5 rounded-full ${lm.kind === 'joint' ? 'bg-cyan-400' : 'bg-amber-400'}`} />
                      {lm.label}
                    </span>
                    <ConfidenceTag level={lm.confidence} />
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Proportion Guides">
              <CheckLine label="Show proportion guides" checked={s.showProportionGuides} onChange={(v) => s.set({ showProportionGuides: v })} />
              <SliderLine label="Reference head-to-body ratio" value={s.guideHeadUnits} min={4.5} max={9.5} step={0.5} unit=" heads" onChange={(v) => s.set({ guideHeadUnits: v })} title="Supports anime stylized proportions (does not modify mesh)" />
              <CheckLine label="Vertical centreline" checked={s.guideShowCenterline} onChange={(v) => s.set({ guideShowCenterline: v })} />
              <CheckLine label="Horizontal guide & head lines" checked={s.guideShowHorizontalLines} onChange={(v) => s.set({ guideShowHorizontalLines: v })} />
              <CheckLine label="Left-right symmetry plane" checked={s.guideShowSymmetryPlane} onChange={(v) => s.set({ guideShowSymmetryPlane: v })} />
              <CheckLine label="Ground plane" checked={s.guideShowGroundPlane} onChange={(v) => s.set({ guideShowGroundPlane: v })} />
              <CheckLine label="Measurement grid" checked={s.guideShowGrid} onChange={(v) => s.set({ guideShowGrid: v })} />
              {s.guideShowGrid && (
                <SliderLine label="Grid spacing" value={s.guideGridSpacingCm} min={2} max={25} step={1} unit=" cm" onChange={(v) => s.set({ guideGridSpacingCm: v })} />
              )}
              <p className="text-[9px] text-[#A19CB5]">Guide-only comparison; stylized anime proportions are never altered automatically.</p>
            </Section>

            <Section title="Anatomical Regions (27)" badge="approximate">
              <div className="flex gap-1">
                <button type="button" onClick={() => s.set({ mode: 'regions' })} className={`flex-1 py-1 rounded border text-[10px] cursor-pointer ${s.mode === 'regions' ? 'bg-[#7C5CFF] text-[#07060b] font-semibold' : 'bg-[#07060b] border-[#2A2638]'}`}>
                  Show Region Map
                </button>
                <button type="button" onClick={() => s.set({ selectedRegion: null })} className="px-2 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] cursor-pointer">
                  All
                </button>
              </div>
              <p className="text-[9px] text-amber-300/80">
                No authored region masks in GLB; regions are approximated from live bone influences + spatial bounds.
              </p>
              <div className="grid grid-cols-2 gap-1 max-h-56 overflow-y-auto pr-1">
                {ANATOMICAL_REGIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => s.set({ mode: 'regions', selectedRegion: s.selectedRegion === r.id ? null : r.id })}
                    className={`flex items-center gap-1.5 px-1.5 py-1 rounded border text-[9px] cursor-pointer ${
                      s.selectedRegion === r.id ? 'border-[#B4A2FF] bg-[#7C5CFF]/25' : 'border-[#2A2638] bg-[#07060b]'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: r.color }} />
                    <span className="truncate">{r.label}</span>
                  </button>
                ))}
              </div>
            </Section>
          </>
        )}

        {/* ================= 3. MEASUREMENTS ================= */}
        {s.activeTab === 'measurements' && (
          <>
            <button
              type="button"
              onClick={() => s.set({ measurementRefreshNonce: s.measurementRefreshNonce + 1 })}
              className="w-full py-1.5 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] cursor-pointer"
            >
              Recalculate Live Measurements
            </button>

            {s.coordinateReport && (
              <Section title="Coordinate Conventions" badge={s.coordinateReport.matchesHumanoidV1 ? 'humanoid_v1 ✓' : 'Check'}>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
                  <span className="text-[#A19CB5]">Units</span><span className="font-mono text-right">{s.coordinateReport.units}</span>
                  <span className="text-[#A19CB5]">Up</span><span className="font-mono text-right">{s.coordinateReport.upAxis}</span>
                  <span className="text-[#A19CB5]">Forward</span><span className="font-mono text-right">{s.coordinateReport.forwardAxis}</span>
                  <span className="text-[#A19CB5]">Left</span><span className="font-mono text-right">{s.coordinateReport.leftAxis}</span>
                  <span className="text-[#A19CB5]">Root min.y</span><span className="font-mono text-right">{(s.coordinateReport.rootY * 100).toFixed(2)} cm</span>
                  <span className="text-[#A19CB5]">Rest pose</span><span className="font-mono text-right">{s.coordinateReport.detectedPose}</span>
                  {s.coordinateReport.armAngleFromHorizontalDeg !== null && (
                    <><span className="text-[#A19CB5]">Arm angle</span><span className="font-mono text-right">{s.coordinateReport.armAngleFromHorizontalDeg.toFixed(1)}°</span></>
                  )}
                </div>
                {s.coordinateReport.notes.map((n, i) => (
                  <p key={i} className="text-[9px] text-amber-300">{n}</p>
                ))}
              </Section>
            )}

            {(['general', 'circumference', 'facial'] as const).map((cat) => (
              <Section
                key={cat}
                title={cat === 'general' ? 'General Measurements' : cat === 'circumference' ? 'Cross-Section Circumferences' : 'Facial Measurements'}
              >
                <div className="space-y-1">
                  {s.measurements.filter((m) => m.category === cat).map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-1 text-[10px] border-b border-[#2A2638]/30 pb-0.5" title={m.note ?? m.method}>
                      <span className="text-[#F5F3FB] truncate">{m.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[#B4A2FF]">
                          {m.ratio !== undefined
                            ? `${m.ratio}`
                            : m.valueCm !== null
                              ? `${m.valueCm} cm / ${m.valueMm} mm`
                              : 'N/A'}
                        </span>
                        <ConfidenceTag level={m.confidence} />
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            ))}
          </>
        )}

        {/* ================= 4. GEOMETRY ================= */}
        {s.activeTab === 'geometry' && (
          <>
            <Section title="Cross-Section Inspector">
              <CheckLine label="Enable clipping plane" checked={s.crossSectionEnabled} onChange={(v) => s.set({ crossSectionEnabled: v })} />
              <CheckLine label="Show intersection outline" checked={s.crossSectionShowOutline} onChange={(v) => s.set({ crossSectionShowOutline: v })} />
              <div className="grid grid-cols-4 gap-1">
                {(['horizontal', 'sagittal', 'coronal', 'custom'] as CrossSectionOrientation[]).map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => s.set({ crossSectionEnabled: true, crossSectionOrientation: o })}
                    className={`py-1 rounded border text-[9px] capitalize cursor-pointer ${s.crossSectionOrientation === o ? 'bg-[#7C5CFF]/30 border-[#7C5CFF] text-[#B4A2FF]' : 'bg-[#07060b] border-[#2A2638]'}`}
                  >
                    {o}
                  </button>
                ))}
              </div>
              <SliderLine label="Plane position" value={s.crossSectionOffset} min={-0.6} max={2.0} step={0.005} unit=" m" onChange={(v) => s.set({ crossSectionOffset: v })} />
              {s.crossSectionOrientation === 'custom' && (
                <>
                  <SliderLine label="Pitch" value={s.crossSectionPitchDeg} min={-90} max={90} step={1} unit="°" onChange={(v) => s.set({ crossSectionPitchDeg: v })} />
                  <SliderLine label="Yaw" value={s.crossSectionYawDeg} min={-180} max={180} step={1} unit="°" onChange={(v) => s.set({ crossSectionYawDeg: v })} />
                </>
              )}
              <CheckLine label="Invert clipping direction" checked={s.crossSectionInvert} onChange={(v) => s.set({ crossSectionInvert: v })} />
              <div className="grid grid-cols-3 gap-1">
                {(['skull', 'jaw', 'neck', 'shoulders', 'chest', 'waist', 'hips', 'upperArms', 'thighs'] as CrossSectionPresetId[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => s.applyCrossSectionPreset(p, instance?.config.body.height ?? 1.7)}
                    className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[9px] capitalize hover:border-[#7C5CFF] cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
              {s.crossSectionMetrics && (
                <div className="rounded bg-[#07060b] p-1.5 font-mono text-[9px] space-y-0.5 border border-[#2A2638]">
                  <div>Circ: <span className="text-emerald-300">{s.crossSectionMetrics.primaryCircumferenceCm ?? '—'} cm</span></div>
                  <div>W × D: <span className="text-[#B4A2FF]">{s.crossSectionMetrics.primaryWidthCm ?? '—'} × {s.crossSectionMetrics.primaryDepthCm ?? '—'} cm</span></div>
                  {s.crossSectionMetrics.clothingGapMm !== null && (
                    <div>Approx garment gap: <span className="text-amber-300">{s.crossSectionMetrics.clothingGapMm} mm</span></div>
                  )}
                  <div className="text-[#A19CB5]">{s.crossSectionMetrics.byMesh.length} sliced meshes ({s.crossSectionMetrics.segments} segs)</div>
                </div>
              )}
            </Section>

            <Section title="Meshes" badge={`${s.meshStats.length} · ${s.drawCallsSnapshot} draws`}>
              <div className="relative">
                <Search className="w-3 h-3 absolute left-1.5 top-1.5 text-[#A19CB5]" />
                <input
                  value={s.meshSearch}
                  onChange={(e) => s.set({ meshSearch: e.target.value })}
                  placeholder="Search meshes..."
                  className="w-full pl-6 pr-2 py-1 rounded bg-[#07060b] border border-[#2A2638] text-[10px]"
                />
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1">
                {filteredMeshes.map((m) => {
                  const hidden = Boolean(s.hiddenMeshes[m.meshName]);
                  const sel = s.selectedMeshName === m.meshName;
                  return (
                    <div
                      key={m.meshName}
                      className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded border text-[9px] ${sel ? 'border-[#7C5CFF] bg-[#7C5CFF]/15' : 'border-[#2A2638] bg-[#07060b]'}`}
                    >
                      <button
                        type="button"
                        onClick={() => s.set({ selectedMeshName: m.meshName })}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-[#F5F3FB] truncate">{m.meshName}</div>
                        <div className="font-mono text-[#A19CB5]">
                          {m.vertexCount.toLocaleString()}v · {m.triangleCount.toLocaleString()}t · {m.uvSetCount}uv · {m.morphTargetCount}m
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => s.setMeshHidden(m.meshName, !hidden)}
                        className="p-1 text-[#A19CB5] hover:text-[#F5F3FB] cursor-pointer"
                      >
                        {hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Section>

            <Section title="Mesh Quality Checks" badge={`${s.diagnosticsIssues.length} items`}>
              <button
                type="button"
                data-testid="anatomy-run-diagnostics"
                onClick={() => s.set({ diagnosticsNonce: s.diagnosticsNonce + 1 })}
                className="w-full py-1.5 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] cursor-pointer"
              >
                Run Geometry Diagnostics ({s.selectedMeshName ?? 'All'})
              </button>
              <div className="flex items-center justify-between gap-1">
                <CheckLine label="Highlight on model" checked={s.showIssueHighlights} onChange={(v) => s.set({ showIssueHighlights: v })} />
                <select
                  value={issueSeverityFilter}
                  onChange={(e) => setIssueSeverityFilter(e.target.value as typeof issueSeverityFilter)}
                  className="bg-[#07060b] border border-[#2A2638] rounded px-1 py-0.5 text-[9px]"
                >
                  <option value="all">All</option>
                  <option value="error">Error</option>
                  <option value="warning">Warning</option>
                  <option value="info">Info</option>
                </select>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1">
                {s.diagnosticsIssues
                  .filter((i) => issueSeverityFilter === 'all' || i.severity === issueSeverityFilter)
                  .map((issue) => (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => {
                        s.set({ selectedIssueId: issue.id, showIssueHighlights: true });
                        if (issue.focusPoint) s.triggerFocusPoint(issue.focusPoint, 0.45);
                      }}
                      className={`w-full text-left p-1.5 rounded border text-[9px] cursor-pointer ${
                        issue.severity === 'error'
                          ? 'border-red-500/40 bg-red-500/10'
                          : issue.severity === 'warning'
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-[#2A2638] bg-[#07060b]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[#F5F3FB] truncate">{issue.title}</span>
                        <span className="uppercase font-mono text-[8px]">{issue.severity}</span>
                      </div>
                      <div className="text-[#A19CB5] mt-0.5">{issue.description}</div>
                    </button>
                  ))}
                {s.diagnosticsIssues.length === 0 && (
                  <p className="text-[9px] text-[#A19CB5]">Click "Run Geometry Diagnostics" to inspect live deformed geometry.</p>
                )}
              </div>
            </Section>
          </>
        )}

        {/* ================= 5. SKELETON ================= */}
        {s.activeTab === 'skeleton' && (
          <>
            <Section title="Skeleton Display" badge={`${s.bones.length} bones`}>
              <CheckLine label="Show skeleton overlay" checked={s.showSkeletonOverlay} onChange={(v) => s.set({ showSkeletonOverlay: v })} />
              <CheckLine label="Bone name labels" checked={s.showBoneNames} onChange={(v) => s.set({ showBoneNames: v })} />
              <CheckLine label="Local XYZ axes" checked={s.showBoneAxes} onChange={(v) => s.set({ showBoneAxes: v })} />
              <CheckLine label="Bind-pose ghost skeleton" checked={s.showBindPoseGhost} onChange={(v) => s.set({ showBindPoseGhost: v })} />
              <CheckLine label="Depth test (occlude behind body)" checked={s.skeletonDepthTest} onChange={(v) => s.set({ skeletonDepthTest: v })} />
              <button
                type="button"
                onClick={() => s.set({ mode: s.mode === 'skeleton' ? 'original' : 'skeleton', showSkeletonOverlay: true })}
                className="w-full py-1 rounded border border-[#7C5CFF] bg-[#7C5CFF]/20 text-[#B4A2FF] text-[10px] cursor-pointer"
              >
                {s.mode === 'skeleton' ? 'Return to Original Shading' : 'Activate Skeleton Mode'}
              </button>
            </Section>

            {selectedBone && (
              <Section title={`Selected: ${selectedBone.name}`}>
                <div className="font-mono text-[9px] space-y-0.5">
                  <div>Parent: <span className="text-[#B4A2FF]">{selectedBone.parentName ?? 'none (root)'}</span></div>
                  <div>World Pos: {selectedBone.worldPosition.map((v) => v.toFixed(3)).join(', ')} m</div>
                  <div>Local Rot: {selectedBone.localEulerDeg.map((v) => v.toFixed(1) + '°').join(', ')}</div>
                  <div>Quat: {selectedBone.localQuaternion.map((v) => v.toFixed(3)).join(', ')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => s.triggerFocusPoint(selectedBone.worldPosition, 0.5)}
                  className="w-full py-1 rounded border border-[#2A2638] bg-[#07060b] text-[10px] hover:border-[#7C5CFF] cursor-pointer"
                >
                  Focus Camera on Joint
                </button>
              </Section>
            )}

            <Section title="Bone Hierarchy">
              <div className="relative">
                <Search className="w-3 h-3 absolute left-1.5 top-1.5 text-[#A19CB5]" />
                <input
                  value={s.boneSearch}
                  onChange={(e) => s.set({ boneSearch: e.target.value })}
                  placeholder="Search bones..."
                  className="w-full pl-6 pr-2 py-1 rounded bg-[#07060b] border border-[#2A2638] text-[10px]"
                />
              </div>
              <div className="max-h-64 overflow-y-auto space-y-0.5 font-mono text-[9px]">
                {filteredBones.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => s.set({ selectedBoneName: b.name, selectedWeightBone: b.name })}
                    style={{ paddingLeft: `${Math.min(60, b.depth * 8 + 6)}px` }}
                    className={`w-full text-left py-0.5 pr-1 rounded flex items-center justify-between cursor-pointer ${
                      s.selectedBoneName === b.name ? 'bg-[#7C5CFF]/30 text-[#ffbd59]' : b.isHumanoidCore ? 'text-[#F5F3FB] hover:bg-[#2A2638]/40' : 'text-[#A19CB5] hover:bg-[#2A2638]/40'
                    }`}
                  >
                    <span className="truncate">{b.name}</span>
                    {b.isHumanoidCore && <span className="text-[8px] text-[#B4A2FF]">core</span>}
                  </button>
                ))}
              </div>
            </Section>
          </>
        )}

        {/* ================= 6. WEIGHTS ================= */}
        {s.activeTab === 'weights' && (
          <>
            <Section title="Skin Weight Heatmap">
              <button
                type="button"
                onClick={() => {
                  const target = instance ? collectCharacterMeshes(instance.object3D).find((m) => m.name === s.selectedMeshName) : null;
                  s.set({
                    mode: 'weights',
                    ...(target ? { weightAudit: auditSkinWeights(target) } : {}),
                  });
                }}
                className="w-full py-1.5 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] cursor-pointer"
              >
                Visualize Skin Weights
              </button>
              <div className="grid grid-cols-2 gap-1">
                {([
                  ['boneInfluence', 'Bone Influence'],
                  ['unweighted', 'Unweighted'],
                  ['unnormalized', 'Unnormalized'],
                  ['excessInfluences', 'Excess (>4)'],
                  ['abruptTransitions', 'Abrupt Jumps'],
                ] as Array<[SkinWeightMode, string]>).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => s.set({ mode: 'weights', skinWeightMode: id })}
                    className={`py-1 rounded border text-[9px] cursor-pointer ${s.skinWeightMode === id ? 'bg-[#7C5CFF]/30 border-[#7C5CFF] text-[#B4A2FF]' : 'bg-[#07060b] border-[#2A2638]'}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="h-2.5 rounded" style={{ background: 'linear-gradient(90deg, #0f248c, #00e6ff, #1ad926, #fae626, #fa140d)' }} />
              <div className="flex justify-between text-[8px] font-mono text-[#A19CB5]">
                <span>0.0</span><span>0.25</span><span>0.5</span><span>0.75</span><span>1.0</span>
              </div>
              <label className="block text-[9px] text-[#A19CB5]">
                Bone
                <select
                  value={s.selectedWeightBone ?? ''}
                  onChange={(e) => s.set({ selectedWeightBone: e.target.value, mode: 'weights' })}
                  className="mt-0.5 w-full bg-[#07060b] border border-[#2A2638] rounded px-1.5 py-1 text-[10px] text-[#F5F3FB]"
                >
                  {s.bones.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                </select>
              </label>
            </Section>

            <Section title="Vertex Weight Inspector">
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  value={s.inspectedVertexIndex ?? ''}
                  placeholder="Vertex idx (or click mesh)"
                  onChange={(e) => s.set({ inspectedVertexIndex: e.target.value === '' ? null : Number(e.target.value) })}
                  className="flex-1 bg-[#07060b] border border-[#2A2638] rounded px-2 py-1 text-[10px] font-mono"
                />
              </div>
              {vertexWeightDetail && (
                <div className="rounded bg-[#07060b] border border-[#2A2638] p-1.5 font-mono text-[9px] space-y-0.5">
                  <div>v{vertexWeightDetail.vertexIndex} · Sum: <span className={Math.abs(vertexWeightDetail.sum - 1) > 0.015 ? 'text-red-400' : 'text-emerald-300'}>{vertexWeightDetail.sum.toFixed(4)}</span></div>
                  {vertexWeightDetail.influences.map((inf, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className="truncate">{inf.boneName}</span>
                      <span className="text-[#B4A2FF]">{(inf.weight * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            {s.weightAudit && (
              <Section title={`Weight Audit (${s.weightAudit.meshName})`}>
                <div className="grid grid-cols-2 gap-1 font-mono text-[9px]">
                  <span className="text-[#A19CB5]">Unweighted</span><span className={s.weightAudit.unweightedVertices.length ? 'text-red-400 text-right' : 'text-emerald-300 text-right'}>{s.weightAudit.unweightedVertices.length}</span>
                  <span className="text-[#A19CB5]">Unnormalized</span><span className={s.weightAudit.unnormalizedVertices.length ? 'text-amber-300 text-right' : 'text-emerald-300 text-right'}>{s.weightAudit.unnormalizedVertices.length}</span>
                  <span className="text-[#A19CB5]">Excess (&gt;4)</span><span className={s.weightAudit.excessiveInfluenceVertices.length ? 'text-red-400 text-right' : 'text-emerald-300 text-right'}>{s.weightAudit.excessiveInfluenceVertices.length}</span>
                  <span className="text-[#A19CB5]">Abrupt edges</span><span className={s.weightAudit.abruptTransitionEdges.length ? 'text-amber-300 text-right' : 'text-emerald-300 text-right'}>{s.weightAudit.abruptTransitionEdges.length}</span>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-0.5 pt-1 border-t border-[#2A2638]/60">
                  {s.weightAudit.boneInfluenceCounts.slice(0, 20).map((b) => (
                    <button
                      key={b.boneName}
                      type="button"
                      onClick={() => s.set({ selectedWeightBone: b.boneName, skinWeightMode: 'boneInfluence', mode: 'weights' })}
                      className="w-full flex justify-between text-[9px] font-mono px-1 py-0.5 rounded hover:bg-[#2A2638]/40 cursor-pointer"
                    >
                      <span className="truncate">{b.boneName}</span>
                      <span className="text-[#A19CB5]">{b.vertexCount}v</span>
                    </button>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}

        {/* ================= 7. MORPHS ================= */}
        {s.activeTab === 'morphs' && (
          <>
            <Section title="Morph Testing Controls" badge={`${s.morphTargets.length}`}>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => s.set({ morphCompareBaseline: !s.morphCompareBaseline })}
                  className={`flex-1 py-1 rounded border text-[9px] cursor-pointer ${s.morphCompareBaseline ? 'bg-amber-500/25 border-amber-400 text-amber-200' : 'bg-[#07060b] border-[#2A2638]'}`}
                >
                  {s.morphCompareBaseline ? 'Showing Baseline' : 'Before / After'}
                </button>
                <button
                  type="button"
                  onClick={() => s.set({ mode: s.mode === 'morphDisplacement' ? 'original' : 'morphDisplacement' })}
                  className={`flex-1 py-1 rounded border text-[9px] cursor-pointer ${s.mode === 'morphDisplacement' ? 'bg-[#7C5CFF] text-[#07060b] font-semibold' : 'bg-[#07060b] border-[#2A2638]'}`}
                >
                  Δ Heatmap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const reset: Record<string, number> = {};
                    for (const mt of s.morphTargets) reset[mt.name] = 0;
                    s.set({ morphValuesSnapshot: reset, isolatedMorph: null });
                  }}
                  className="px-2 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[9px] cursor-pointer"
                >
                  Zero All
                </button>
              </div>
              {s.isolatedMorph && (
                <div className="flex items-center justify-between text-[9px] text-amber-300">
                  <span>Isolating: {s.isolatedMorph}</span>
                  <button type="button" onClick={() => s.set({ isolatedMorph: null })} className="underline cursor-pointer">Exit</button>
                </div>
              )}
              <p className="text-[9px] text-[#A19CB5]">Temporary overrides restore automatically when exiting Anatomy View.</p>
            </Section>

            <Section title="Discovered Morph Targets">
              <div className="space-y-2">
                {s.morphTargets.map((mt) => {
                  const val = s.morphValuesSnapshot[mt.name] ?? mt.currentValue;
                  return (
                    <div key={mt.name} className="space-y-0.5 pb-1.5 border-b border-[#2A2638]/50">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-[#F5F3FB] truncate">{mt.name}</span>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[9px] text-[#B4A2FF]">{val.toFixed(2)}</span>
                          <button
                            type="button"
                            title="Isolate this morph"
                            onClick={() => s.set({ isolatedMorph: s.isolatedMorph === mt.name ? null : mt.name })}
                            className={`px-1 rounded border text-[8px] cursor-pointer ${s.isolatedMorph === mt.name ? 'bg-[#7C5CFF] text-[#07060b]' : 'border-[#2A2638] text-[#A19CB5]'}`}
                          >
                            Iso
                          </button>
                          <button
                            type="button"
                            title="Reset to default"
                            onClick={() => s.set({ morphValuesSnapshot: { ...s.morphValuesSnapshot, [mt.name]: mt.defaultValue } })}
                            className="p-0.5 text-[#A19CB5] hover:text-[#F5F3FB] cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={mt.minValue}
                        max={mt.maxValue}
                        step={0.01}
                        value={val}
                        onChange={(e) => s.set({ morphValuesSnapshot: { ...s.morphValuesSnapshot, [mt.name]: Number(e.target.value) } })}
                        className="w-full studio-slider"
                      />
                      <div className="text-[8px] text-[#A19CB5] font-mono">
                        def {mt.defaultValue.toFixed(2)} · {mt.affectedVertexCount}v · {mt.meshes.join(', ')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          </>
        )}

        {/* ================= 8. CLOTHING ================= */}
        {s.activeTab === 'clothing' && (
          <>
            <Section title="Layer Visibility">
              <div className="grid grid-cols-2 gap-1">
                {(['body', 'shirt', 'hoodie', 'jacket', 'trousers', 'shorts', 'footwear', 'hair', 'accessories', 'eyes'] as MeshCategory[]).map((cat) => {
                  const present = presentCategories.has(cat);
                  const visible = s.categoryVisibility[cat] !== false;
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={!present}
                      onClick={() => s.setCategoryVisible(cat, !visible)}
                      title={present ? `Toggle ${cat}` : `No ${cat} mesh in current character`}
                      className={`px-2 py-1 rounded border text-[9px] flex items-center justify-between capitalize ${
                        !present
                          ? 'opacity-35 border-[#2A2638] bg-[#07060b] cursor-not-allowed'
                          : visible
                            ? 'border-[#7C5CFF]/60 bg-[#7C5CFF]/20 text-[#F5F3FB] cursor-pointer'
                            : 'border-[#2A2638] bg-[#07060b] text-[#A19CB5] cursor-pointer'
                      }`}
                    >
                      <span>{cat}</span>
                      {present ? (visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />) : <span className="text-[8px]">—</span>}
                    </button>
                  );
                })}
              </div>
            </Section>

            <Section title="Clearance Heatmap & Thresholds">
              <div className="flex gap-1">
                <button
                  type="button"
                  data-testid="anatomy-run-clothing"
                  onClick={() => s.set({ mode: 'clothing', clothingNonce: s.clothingNonce + 1 })}
                  className="flex-1 py-1.5 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] cursor-pointer"
                >
                  Run Clothing Clearance
                </button>
              </div>
              <div className="grid grid-cols-6 gap-0.5 text-[7px] font-mono text-center">
                <div className="rounded py-0.5 bg-red-600/80">&lt;0</div>
                <div className="rounded py-0.5 bg-orange-500/80">&lt;{s.clothingThresholds.tightMm}</div>
                <div className="rounded py-0.5 bg-yellow-400/80 text-black">{s.clothingThresholds.tightMm}-{s.clothingThresholds.snugMm}</div>
                <div className="rounded py-0.5 bg-emerald-500/80 text-black">{s.clothingThresholds.snugMm}-{s.clothingThresholds.regularMm}</div>
                <div className="rounded py-0.5 bg-cyan-400/80 text-black">{s.clothingThresholds.regularMm}-{s.clothingThresholds.looseMm}</div>
                <div className="rounded py-0.5 bg-blue-600/80">&gt;{s.clothingThresholds.looseMm}</div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <SliderLine label="Tight (mm)" value={s.clothingThresholds.tightMm} min={0.5} max={8} step={0.5} onChange={(v) => s.set({ clothingThresholds: { ...s.clothingThresholds, tightMm: v } })} />
                <SliderLine label="Snug (mm)" value={s.clothingThresholds.snugMm} min={2} max={15} step={0.5} onChange={(v) => s.set({ clothingThresholds: { ...s.clothingThresholds, snugMm: v } })} />
                <SliderLine label="Regular (mm)" value={s.clothingThresholds.regularMm} min={5} max={30} step={1} onChange={(v) => s.set({ clothingThresholds: { ...s.clothingThresholds, regularMm: v } })} />
                <SliderLine label="Loose (mm)" value={s.clothingThresholds.looseMm} min={15} max={60} step={1} onChange={(v) => s.set({ clothingThresholds: { ...s.clothingThresholds, looseMm: v } })} />
              </div>
            </Section>

            {s.clothingReports.map((rep) => (
              <Section
                key={rep.garmentName}
                title={rep.garmentName}
                badge={rep.bodyMeshOpen ? 'Open body (est.)' : 'Watertight'}
              >
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[9px]">
                  <span className="text-[#A19CB5]">Penetration verts</span>
                  <span className={rep.penetrationCount > 0 ? 'text-red-400 text-right' : 'text-emerald-300 text-right'}>
                    {rep.penetrationCount}{rep.uncertainPenetrationCount > 0 ? ` (${rep.uncertainPenetrationCount} unc.)` : ''}
                  </span>
                  <span className="text-[#A19CB5]">Min / Mean / Max</span>
                  <span className="text-right">{rep.minClearanceMm} / {rep.meanClearanceMm} / {rep.maxClearanceMm} mm</span>
                  <span className="text-[#A19CB5]">Shoulder bulk</span><span className="text-right">{rep.measurements.shoulderBulkMm ?? '—'} mm</span>
                  <span className="text-[#A19CB5]">Armpit clearance</span><span className="text-right">{rep.measurements.armpitClearanceMm ?? '—'} mm</span>
                  <span className="text-[#A19CB5]">Collar fit</span><span className="text-right">{rep.measurements.collarFitMm ?? '—'} mm</span>
                  <span className="text-[#A19CB5]">Chest / Waist</span><span className="text-right">{rep.measurements.chestClearanceMm ?? '—'} / {rep.measurements.waistClearanceMm ?? '—'} mm</span>
                  <span className="text-[#A19CB5]">Sleeve W / L</span><span className="text-right">{rep.measurements.sleeveWidthCm ?? '—'} / {rep.measurements.sleeveLengthCm ?? '—'} cm</span>
                  <span className="text-[#A19CB5]">Hem height</span><span className="text-right">{rep.measurements.hemHeightCm ?? '—'} cm</span>
                </div>
                {rep.garmentCollisions.length > 0 && (
                  <div className="pt-1 border-t border-[#2A2638]/50 text-[9px] text-amber-300 space-y-0.5">
                    {rep.garmentCollisions.map((col, idx) => (
                      <div key={idx}>Collision w/ {col.otherMeshName}: {col.intersectingTrianglePairs} tri pairs</div>
                    ))}
                  </div>
                )}
              </Section>
            ))}
          </>
        )}

        {/* ================= 9. ANIMATION ================= */}
        {s.activeTab === 'animation' && (
          <>
            <Section title="Character presence">
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                {(['friendlyWave','nod','tilt','handToChest'] as const).map(cue=><button type="button" key={cue}
                  className="rounded border p-1 aria-pressed:bg-violet-900" aria-pressed={s.reviewCue===cue}
                  onClick={()=>{useMotion.setState({clip:'',playing:false});s.set({reviewCue:cue,debugPose:'original',reviewTime:0,reviewPlaying:true});}}>
                  {cue.replace(/[A-Z]/g,c=>' '+c.toLowerCase())}</button>)}
              </div>
              {s.reviewCue && <>
                <SliderLine label="Time (s)" value={s.reviewTime} min={0} max={2.6} step={1/30} onChange={reviewTime=>s.set({reviewTime,reviewPlaying:false})}/>
                <SliderLine label="Speed" value={s.playbackSpeed} min={.1} max={2} step={.1} onChange={playbackSpeed=>s.set({playbackSpeed})}/>
                <div className="flex justify-between text-[10px]">
                  <button onClick={()=>s.set({reviewTime:Math.max(0,s.reviewTime-1/30),reviewPlaying:false})}>−1f</button>
                  <button onClick={()=>s.set({reviewPlaying:!s.reviewPlaying,reviewTime:s.reviewTime>=2.6?0:s.reviewTime})}>{s.reviewPlaying?'Pause':'Play'}</button>
                  <button onClick={()=>s.set({reviewTime:Math.min(2.6,s.reviewTime+1/30),reviewPlaying:false})}>+1f</button>
                  <button onClick={()=>s.set({reviewCue:''})}>Exit</button>
                </div>
                <pre className="text-[9px] overflow-auto max-h-48">{s.reviewReport}</pre>
              </>}
            </Section>
            <Section title="Debug Pose Library">
              <div className="grid grid-cols-2 gap-1">
                {DEBUG_POSES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.description}
                    onClick={() => s.set({ debugPose: p.id })}
                    className={`px-1.5 py-1 rounded border text-[9px] text-left truncate cursor-pointer ${
                      s.debugPose === p.id
                        ? 'bg-[#7C5CFF] text-[#07060b] font-semibold border-[#B4A2FF]'
                        : 'bg-[#07060b] border-[#2A2638] hover:border-[#7C5CFF]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => s.set({ debugPose: 'aPose' })} className="flex-1 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[9px] cursor-pointer">
                  Bind / A-Pose
                </button>
                <button type="button" onClick={() => s.set({ debugPose: 'original' })} className="flex-1 py-1 rounded border border-[#2A2638] bg-[#07060b] text-[9px] cursor-pointer">
                  Original Pose
                </button>
              </div>
            </Section>

            <Section title="Motion Clip Playback" badge={instance?.config.body.assetId === 'body_male_alex_v2' ? 'Alex clips' : 'No clips on rig'}>
              {instance?.config.body.assetId === 'body_male_alex_v2' ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1">
                    {['', 'Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          s.set({ debugPose: 'original' });
                          useMotion.setState({ clip: c, playing: Boolean(c), fraction: 0, seek: 0 });
                        }}
                        className={`px-1.5 py-0.5 rounded border text-[9px] cursor-pointer ${motion.clip === c ? 'bg-[#7C5CFF]/30 border-[#7C5CFF]' : 'bg-[#07060b] border-[#2A2638]'}`}
                      >
                        {c.replace('_Forward', '') || 'Rest'}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={!motion.clip} onClick={() => s.set({ stepDirection: -1, stepFramesNonce: s.stepFramesNonce + 1 })} className="px-2 py-0.5 rounded border border-[#2A2638] bg-[#07060b] text-[9px] disabled:opacity-40 cursor-pointer">
                      -1f
                    </button>
                    <button type="button" disabled={!motion.clip} onClick={() => useMotion.setState({ playing: !motion.playing })} className="flex-1 py-0.5 rounded border border-[#2A2638] bg-[#17141F] text-[9px] disabled:opacity-40 cursor-pointer">
                      {motion.playing ? 'Pause' : 'Play'}
                    </button>
                    <button type="button" disabled={!motion.clip} onClick={() => s.set({ stepDirection: 1, stepFramesNonce: s.stepFramesNonce + 1 })} className="px-2 py-0.5 rounded border border-[#2A2638] bg-[#07060b] text-[9px] disabled:opacity-40 cursor-pointer">
                      +1f
                    </button>
                  </div>
                  <SliderLine label="Playback speed" value={s.playbackSpeed} min={0.1} max={2.0} step={0.1} unit="×" onChange={(v) => s.set({ playbackSpeed: v })} />
                  <SliderLine label="Timeline scrub" value={motion.fraction} min={0} max={1} step={0.005} onChange={(v) => useMotion.setState({ seek: v, playing: false })} />
                </div>
              ) : (
                <p className="text-[9px] text-[#A19CB5]">
                  No authored animation clips loaded for this asset. Use the temporary Debug Pose Library above to inspect joint deformation.
                </p>
              )}
            </Section>

            <Section title="Deformation & Stretch">
              <div className="flex gap-1">
                {(['both', 'stretch', 'compression'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => s.set({ mode: 'deformation', deformationHeatmapType: t, deformationNonce: s.deformationNonce + 1 })}
                    className={`flex-1 py-1 rounded border text-[9px] capitalize cursor-pointer ${s.deformationHeatmapType === t && s.mode === 'deformation' ? 'bg-[#7C5CFF]/30 border-[#7C5CFF] text-[#B4A2FF]' : 'bg-[#07060b] border-[#2A2638]'}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {s.deformationDiagnostics.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => d.focusPoint && s.triggerFocusPoint(d.focusPoint, 0.48)}
                    className={`w-full text-left p-1 rounded border text-[9px] cursor-pointer ${
                      d.severity === 'error' ? 'border-red-500/40 bg-red-500/10' : d.severity === 'warning' ? 'border-amber-500/40 bg-amber-500/10' : 'border-[#2A2638] bg-[#07060b]'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span>{d.label}</span>
                      <span className="font-mono">{d.value > 0 ? `+${d.value}` : d.value}{d.unit}</span>
                    </div>
                    <div className="text-[8px] text-[#A19CB5]">{d.note}</div>
                  </button>
                ))}
              </div>
            </Section>
          </>
        )}

        {/* ================= 10. DIAGNOSTICS ================= */}
        {s.activeTab === 'diagnostics' && (
          <>
            <Section title="Symmetry Inspector">
              <SliderLine label="Tolerance" value={s.symmetryToleranceMm} min={0.5} max={15} step={0.5} unit=" mm" onChange={(v) => s.set({ symmetryToleranceMm: v })} />
              <button
                type="button"
                data-testid="anatomy-run-symmetry"
                onClick={() => s.set({ mode: 'symmetry', symmetryNonce: s.symmetryNonce + 1 })}
                className="w-full py-1.5 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] cursor-pointer"
              >
                Analyze L/R Symmetry
              </button>
              {s.symmetryResult && (
                <div className="space-y-1 text-[9px]">
                  <div className="grid grid-cols-2 font-mono gap-y-0.5 bg-[#07060b] p-1.5 rounded border border-[#2A2638]">
                    <span className="text-[#A19CB5]">Within tolerance</span><span className="text-right text-emerald-300">{s.symmetryResult.withinTolerancePct}%</span>
                    <span className="text-[#A19CB5]">Mean / Max err</span><span className="text-right">{s.symmetryResult.overallMeanErrorMm} / {s.symmetryResult.overallMaxErrorMm} mm</span>
                    <span className="text-[#A19CB5]">Mirror plane X</span><span className="text-right">{(s.symmetryResult.referencePlaneX * 1000).toFixed(1)} mm</span>
                  </div>
                  {s.symmetryResult.warnings.map((w, i) => (
                    <p key={i} className="text-amber-300">{w}</p>
                  ))}
                  {s.symmetryResult.metrics.map((m) => (
                    <div key={m.id} className="flex justify-between border-b border-[#2A2638]/40 pb-0.5">
                      <span>{m.label}</span>
                      <span className="font-mono text-[#B4A2FF]">{m.diffMm ?? '—'} mm <ConfidenceTag level={m.confidence} /></span>
                    </div>
                  ))}
                  {s.symmetryResult.excludedMeshes.length > 0 && (
                    <p className="text-[#A19CB5]">Excluded asymmetric layers: {s.symmetryResult.excludedMeshes.join(', ')}</p>
                  )}
                </div>
              )}
            </Section>

            <Section title="Export Diagnostic Report">
              <button
                type="button"
                data-testid="anatomy-export-json"
                onClick={handleExportJson}
                className="w-full py-1.5 rounded bg-[#7C5CFF] text-[#07060b] font-semibold text-[10px] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5" /> Export JSON Report
              </button>
              <div className="grid grid-cols-2 gap-1">
                <button type="button" onClick={() => s.triggerScreenshot(true)} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[9px] cursor-pointer">
                  Shot (Overlays)
                </button>
                <button type="button" onClick={() => s.triggerScreenshot(false)} className="py-1 rounded border border-[#2A2638] bg-[#07060b] text-[9px] cursor-pointer">
                  Shot (Clean)
                </button>
              </div>
              <button type="button" onClick={() => s.triggerSixAngleExport(true)} className="w-full py-1 rounded border border-[#7C5CFF] bg-[#7C5CFF]/20 text-[#B4A2FF] text-[9px] cursor-pointer">
                6-Angle Orthographic Sheet (PNG)
              </button>
            </Section>

            <Section title="Diagnostic Summary">
              <div className="grid grid-cols-2 gap-1 font-mono text-[9px]">
                <span className="text-[#A19CB5]">Geometry issues</span><span className="text-right">{s.diagnosticsIssues.length}</span>
                <span className="text-[#A19CB5]">Clothing reports</span><span className="text-right">{s.clothingReports.length}</span>
                <span className="text-[#A19CB5]">Deformation checks</span><span className="text-right">{s.deformationDiagnostics.length}</span>
                <span className="text-[#A19CB5]">Landmarks tracked</span><span className="text-right">{s.landmarks.length}</span>
                <span className="text-[#A19CB5]">Measurements</span><span className="text-right">{s.measurements.length}</span>
              </div>
              <p className="text-[9px] text-[#A19CB5]">
                Inspection-only tool: geometry, weights, proportions, and art style are never modified.
              </p>
            </Section>
          </>
        )}
      </div>
    </aside>
  );
};

export default AnatomyInspector;

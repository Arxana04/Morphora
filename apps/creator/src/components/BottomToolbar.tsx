import { articulationVersion, switchArticulation } from '../runtime/articulation';
import { useMotion } from '../runtime/alexMotion';
import React, { useState } from 'react';
import { exportCharacterConfigJson, validateExportedGlb } from '@character-studio/character-exporter';
import { Code2, Download, FileJson, Play } from 'lucide-react';
import { exportCurrentCharacterGlb } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

const ANIMATION_MODES = ['Idle', 'Walk', 'Run', 'Sprint', 'Combat'] as const;

function AlexPlayback() {
  const {clip,playing,fraction}=useMotion();
  const config = useCreatorStore(s=>s.config);
  const load = useCreatorStore(s=>s.loadNewConfig);
  const adaptive = config.body.assetVersion === articulationVersion;
  return <div className="flex flex-wrap items-center gap-1.5">
    {import.meta.env.DEV && !config.sharedLook?.recipe && (
      <button type="button" aria-pressed={adaptive} data-testid="articulation-preview"
        className="rounded border border-[#9275E8] px-2 py-1 cursor-pointer aria-pressed:bg-[#9275E8]/25"
        onClick={()=>{useMotion.setState({seek:fraction});load(switchArticulation(config));}}>
        Adaptive rig
      </button>
    )}
    {['','Arm_Raise','Pullover','Idle','Walk_Forward','Run_Forward','Sprint_Forward','Jump'].map(name=>
      <button key={name} type="button" aria-pressed={clip===name}
        className="rounded border border-[#30333E] px-2 py-1 text-[#c7c8d6] hover:border-[#9275E8] aria-pressed:bg-[#9275E8]/25 aria-pressed:text-[#cebaff] cursor-pointer"
        onClick={()=>useMotion.setState({clip:name,playing:!!name,fraction:0,seek:0})}>
        {name.replace('_Forward','').replace('_',' ')||'Rest'}
      </button>)}
    <button type="button" disabled={!clip} className="w-11 cursor-pointer disabled:opacity-40" onClick={()=>useMotion.setState({playing:!playing})}>{playing?'Pause':'Play'}</button>
    <input type="range" aria-label="Animation timeline" className="w-24 studio-slider" disabled={!clip} min={0} max={1} step={.001} value={fraction} onChange={e=>useMotion.setState({seek:Number(e.target.value),playing:false})}/>
  </div>;
}

export const BottomToolbar: React.FC = () => {
  const showStats = useCreatorStore((s) => s.showStats);
  const stats = useCreatorStore((s) => s.renderStats);
  const config = useCreatorStore((s) => s.config);
  const setErrorMessage = useCreatorStore((s) => s.setErrorMessage);

  const [exportingGlb, setExportingGlb] = useState(false);
  const readyForGlb = useCreatorStore((s) => Boolean(s.capabilities) && !s.isLoadingCharacter);

  const texMb = (stats.estimatedTextureBytes / (1024 * 1024)).toFixed(2);

  const handleDownloadJson = () => {
    const jsonString = exportCharacterConfigJson(config);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'character'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadGlb = async () => {
    setExportingGlb(true);
    try {
      const result = await exportCurrentCharacterGlb();
      const report = await validateExportedGlb(result.buffer);
      if (!report.valid) {
        throw new Error(`Exported GLB validation failed: ${report.errors.join(', ')}`);
      }
      const blob = new Blob([result.buffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to export GLB.');
    } finally {
      setExportingGlb(false);
    }
  };

  return (
    <footer className="shrink-0 border-t border-[#30333E] bg-[#171920] px-3 py-2 flex flex-col gap-2 text-[11px] select-none">
      {/* Row 1: Animation Preview Strip (disabled until valid clips exist) + Live Render Stats */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          {config.body.assetId === 'body_male_alex_v2' ? <AlexPlayback/> : <>
          <div className="flex items-center gap-1" title="Animation clips unavailable in Phase 1">
            {ANIMATION_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                disabled
                className="px-2.5 py-1 rounded border border-[#30333E] bg-[#1D2029]/60 text-[#9296A5]/55 cursor-not-allowed"
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pl-2 border-l border-[#30333E] text-[#9296A5]/60">
            <button
              type="button"
              disabled
              aria-label="Play animation"
              className="p-1 rounded bg-[#101116] border border-[#30333E] cursor-not-allowed opacity-50"
            >
              <Play className="w-3 h-3" />
            </button>
            <input
              type="range"
              disabled
              aria-label="Animation timeline"
              value={0}
              readOnly
              className="w-24 studio-slider opacity-40 cursor-not-allowed"
            />
            <span className="text-[10px] text-[#9296A5]/70 whitespace-nowrap">
              No animation clips (Phase 4)
            </span>
          </div>
          </>}
        </div>

        {showStats && (
          <div
            data-testid="render-stats-bar"
            className="flex items-center gap-3 font-mono text-[10px] text-[#9296A5] shrink-0"
          >
            <span>
              FPS <strong className="text-[#F1F1F5]">{stats.fps}</strong>
            </span>
            <span>
              Tris <strong className="text-[#F1F1F5]">{stats.triangles.toLocaleString()}</strong>
            </span>
            <span>
              Draws <strong className="text-[#F1F1F5]">{stats.drawCalls}</strong>
            </span>
            <span>
              Meshes <strong className="text-[#F1F1F5]">{stats.meshes}</strong>
            </span>
            <span>
              Mats <strong className="text-[#F1F1F5]">{stats.materials}</strong>
            </span>
            <span>
              Bones <strong className="text-[#F1F1F5]">{stats.bones}</strong>
            </span>
            <span>
              Tex <strong className="text-[#F1F1F5]">{texMb} MB</strong>
            </span>
          </div>
        )}
      </div>

      {/* Row 2: Quick Export Bar matching Studio Preface */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled
          data-testid="bottom-copy-code-btn"
          title="Spawn code generation is scheduled for Phase 6."
          className="py-1.5 px-3 rounded border border-[#30333E] bg-[#101116] text-[#9296A5]/60 flex items-center justify-center gap-1.5 cursor-not-allowed"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Copy code (Phase 6)</span>
        </button>

        <button
          type="button"
          data-testid="bottom-export-json-btn"
          onClick={handleDownloadJson}
          className="py-1.5 px-3 rounded border border-[#30333E] bg-[#1D2029] hover:border-[#9275E8] text-[#F1F1F5] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <FileJson className="w-3.5 h-3.5 text-[#B5A2F4]" />
          <span>Export JSON</span>
        </button>

        <button
          type="button"
          data-testid="bottom-export-glb-btn"
          disabled={exportingGlb || !readyForGlb}
          onClick={() => void handleDownloadGlb()}
          className="py-1.5 px-3 rounded bg-[#9275E8] hover:bg-[#B5A2F4] text-[#101116] font-medium flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{!readyForGlb ? 'Loading character…' : exportingGlb ? 'Exporting GLB...' : 'Export GLB'}</span>
        </button>
      </div>
    </footer>
  );
};

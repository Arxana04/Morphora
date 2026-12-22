import {isIdle} from '../aniguard/idle';
import { ATTACK } from '../aniguard/attack';
import { NINJA_SPRINT, NINJA_JUMP, NINJA_IDLE } from '../aniguard/ninja';
import { useMotion, seekMotion, tapAttack } from '../runtime/alexMotion';
import React, { useState } from 'react';
import { exportCharacterConfigJson, validateExportedGlb } from '@character-studio/character-exporter';
import { Check, Code2, Download, FileJson, Play } from 'lucide-react';
import { exportCurrentCharacterGlb } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

/** Snippet that recreates the current character with the runtime package. */
export function spawnCodeSnippet(configJson: string): string {
  return [
    "import { spawnCharacter } from '@character-studio/character-runtime';",
    '',
    `const config = ${configJson};`,
    '',
    '// Assets resolve from /assets/registry.json, the same library the studio uses.',
    'const character = await spawnCharacter({ config, position: [0, 0, 0] });',
    'scene.add(character.object3D);',
    '',
  ].join('\n');
}

function MotionPlayback() {
  const {clip,playing,fraction}=useMotion();
  const anya = useCreatorStore(s=>s.config.body.assetId==="body_female_anya_v2");
  const alex = useCreatorStore(s => s.config.body.assetId === 'body_male_alex_v2');
  return <div className="flex flex-wrap items-center gap-1.5">
    {['','Idle','Walk_Forward','Run_Forward','Sprint_Forward','Jump',...(alex ? [NINJA_IDLE,NINJA_SPRINT,NINJA_JUMP,ATTACK] : anya ? [NINJA_IDLE,NINJA_SPRINT] : [])].map(name=>
      <button key={name} type="button" aria-pressed={name===NINJA_IDLE?isIdle(clip):clip===name}
        className="rounded border border-[#2A2638] px-2 py-1 text-[#CCC9DA] hover:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/25 aria-pressed:text-[#cebaff] cursor-pointer"
        onClick={()=>name===ATTACK ? tapAttack() : useMotion.setState({clip:name,playing:!!name,fraction:0,seek:0})}>
        {name===NINJA_IDLE?'Ninja Idle':name.replace('_Forward','').replace(/_/g,' ')||'Rest'}
      </button>)}
    <button type="button" disabled={!clip} className="w-11 cursor-pointer disabled:opacity-40" onClick={()=>useMotion.setState({playing:!playing})}>{playing?'Pause':'Play'}</button>
    <input type="range" aria-label="Animation timeline" className="w-24 studio-slider" disabled={!clip || clip===ATTACK} min={0} max={1} step={.001} value={fraction} onInput={e=>seekMotion(e.currentTarget.valueAsNumber)}/>
  </div>;
}

export const BottomToolbar: React.FC = () => {
  const showStats = useCreatorStore((s) => s.showStats);
  const stats = useCreatorStore((s) => s.renderStats);
  const config = useCreatorStore((s) => s.config);
  const setErrorMessage = useCreatorStore((s) => s.setErrorMessage);

  const [exportingGlb, setExportingGlb] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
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

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(spawnCodeSnippet(exportCharacterConfigJson(config)));
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 1800);
    } catch (err) {
      setErrorMessage(err instanceof Error ? `Could not copy code: ${err.message}` : 'Could not copy code.');
    }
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
    <footer className="shrink-0 mx-2 mb-2 rounded-2xl border border-white/[0.06] bg-[#0F0D16] px-3 py-2.5 flex flex-col gap-2 text-[11px] select-none">
      {/* Row 1: Animation Preview Strip (disabled until valid clips exist) + Live Render Stats */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          {['body_male_alex_v2','body_female_anya_v2'].includes(config.body.assetId) ? (
            <MotionPlayback />
          ) : (
            <span className="flex items-center gap-1.5 text-[10.5px] text-[#6C6782]" data-testid="animation-unavailable">
              <Play className="w-3 h-3" aria-hidden /> Motion previews are available for Alex V2, Anya V2 and rigged anime models.
            </span>
          )}
        </div>

        {showStats && (
          <div
            data-testid="render-stats-bar"
            className="flex items-center gap-3 font-mono text-[10px] text-[#A19CB5] shrink-0"
          >
            <span>
              FPS <strong className="text-[#F5F3FB]">{stats.fps}</strong>
            </span>
            <span>
              Tris <strong className="text-[#F5F3FB]">{stats.triangles.toLocaleString()}</strong>
            </span>
            <span>
              Draws <strong className="text-[#F5F3FB]">{stats.drawCalls}</strong>
            </span>
            <span>
              Meshes <strong className="text-[#F5F3FB]">{stats.meshes}</strong>
            </span>
            <span>
              Mats <strong className="text-[#F5F3FB]">{stats.materials}</strong>
            </span>
            <span>
              Bones <strong className="text-[#F5F3FB]">{stats.bones}</strong>
            </span>
            <span>
              Tex <strong className="text-[#F5F3FB]">{texMb} MB</strong>
            </span>
          </div>
        )}
      </div>

      {/* Row 2: Quick Export Bar matching Studio Preface */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-testid="bottom-copy-code-btn"
          onClick={() => void handleCopyCode()}
          title="Copy a spawnCharacter() snippet that recreates this character in your Three.js app"
          className="h-9 px-3 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:border-[#7C5CFF]/60 hover:bg-white/[0.05] text-[#F5F3FB] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {codeCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Code2 className="w-3.5 h-3.5" />}
          <span>{codeCopied ? 'Copied runtime code' : 'Copy runtime code'}</span>
        </button>

        <button
          type="button"
          data-testid="bottom-export-json-btn"
          onClick={handleDownloadJson}
          className="h-9 px-3 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:border-[#7C5CFF]/60 hover:bg-white/[0.05] text-[#F5F3FB] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <FileJson className="w-3.5 h-3.5 text-[#B4A2FF]" />
          <span>Export JSON</span>
        </button>

        <button
          type="button"
          data-testid="bottom-export-glb-btn"
          disabled={exportingGlb || !readyForGlb}
          onClick={() => void handleDownloadGlb()}
          className="btn-primary h-9 px-3 rounded-xl font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{!readyForGlb ? 'Loading character…' : exportingGlb ? 'Exporting GLB...' : 'Export GLB'}</span>
        </button>
      </div>
    </footer>
  );
};

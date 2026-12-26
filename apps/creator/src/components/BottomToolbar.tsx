import { isRiggedBody } from '@character-studio/shared-types';
import React from 'react';
import { Play } from 'lucide-react';
import { ATTACK } from '../aniguard/attack';
import { isIdle } from '../aniguard/idle';
import { NINJA_IDLE, NINJA_JUMP, NINJA_SPRINT } from '../aniguard/ninja';
import { seekMotion, tapAttack, useMotion } from '../runtime/alexMotion';
import { usePosing } from '../runtime/posing';
import { useCreatorStore } from '../store/useCreatorStore';
import { PoseTimeline } from './PoseTimeline';

function MotionPlayback() {
  const { clip, playing, fraction } = useMotion();
  const anya = useCreatorStore((s) => s.config.body.assetId === 'body_female_anya_v2');
  const alex = useCreatorStore((s) => s.config.body.assetId === 'body_male_alex_v2');
  const start = (name: string) => {
    usePosing.setState({ playing: false, live: null });
    if (name === ATTACK) tapAttack();
    else useMotion.setState({ clip: name, playing: !!name, fraction: 0, seek: 0 });
  };
  return (
    <div className="flex flex-wrap items-center gap-1">
      {['', 'Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump', ...(alex ? [NINJA_IDLE, NINJA_SPRINT, NINJA_JUMP, ATTACK] : anya ? [NINJA_IDLE, NINJA_SPRINT] : [])].map((name) => (
        <button key={name} type="button" aria-pressed={name === NINJA_IDLE ? isIdle(clip) : clip === name}
          className="rounded-md border border-[var(--line)] px-1.5 py-1 text-[var(--ink)] hover:border-[var(--accent)] aria-pressed:border-[var(--accent)] aria-pressed:bg-[#7C5CFF]/25 cursor-pointer"
          onClick={() => start(name)}>
          {name === NINJA_IDLE ? 'Ninja Idle' : name === NINJA_JUMP ? 'Ninja Jump' : name === ATTACK ? 'Ninja Attack' : name.replace('_Forward', '').replace(/_/g, ' ') || 'Rest'}
        </button>
      ))}
      <span className="flex items-center">
      <button type="button" disabled={!clip} className="w-11 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40" onClick={() => useMotion.setState({ playing: !playing })}>{playing ? 'Pause' : 'Play'}</button>
      <input type="range" aria-label="Animation timeline" className="w-24 studio-slider" disabled={!clip || clip === ATTACK} min={0} max={1} step={0.001} value={fraction} onInput={(e) => seekMotion(e.currentTarget.valueAsNumber)} />
      </span>
    </div>
  );
}

export const BottomToolbar: React.FC = () => {
  const showStats = useCreatorStore((s) => s.showStats), stats = useCreatorStore((s) => s.renderStats);
  const posable = useCreatorStore((s) => isRiggedBody(s.config.body.assetId));
  const animated = useCreatorStore((s) => !!s.config.poseClip), posing = usePosing((s) => s.open);
  const figures: Array<[string, string | number]> = [
    ['FPS', stats.fps], ['Tris', stats.triangles.toLocaleString()], ['Draws', stats.drawCalls], ['Meshes', stats.meshes], ['Mats', stats.materials], ['Bones', stats.bones], ['Tex', (stats.estimatedTextureBytes / 1048576).toFixed(2) + ' MB'],
  ];
  return (
    <footer className="shrink-0 mx-2 mb-2 rounded-2xl border border-white/[0.06] bg-[#0F0D16] px-3 py-2 flex flex-col gap-2 text-[11px] select-none">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2">
          {posable ? <MotionPlayback /> : (
            <span className="flex items-center gap-1.5 text-[10.5px] text-[var(--muted)]" data-testid="animation-unavailable">
              <Play className="size-3" aria-hidden /> Motion previews are available for Alex V2, Anya V2, the adult V3 bodies and rigged anime models.
            </span>
          )}
        </div>
        {showStats && (
          <div data-testid="render-stats-bar" className="flex shrink-0 items-center gap-2.5 font-mono text-[10px] text-[var(--muted)]">
            {figures.map(([name, value]) => <span key={name}>{name} <strong className="text-[var(--ink)]">{value}</strong></span>)}
          </div>
        )}
      </div>
      {posable && (posing || animated) && <PoseTimeline />}
    </footer>
  );
};

import {planForDesign,exportHairBlueprint} from '@character-studio/character-assembler';
import React from 'react';
import * as T from 'three';
import { getActiveCharacterInstance } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

interface HairRuntimeStats {
  meshName: string;
  vertices: number;
  triangles: number;
  attributes: string[];
  hasCanonicalShader: boolean;
  glintIntensity: number | null;
  layerDefinition: number | null;
}

function readLiveHairStats(): HairRuntimeStats | null {
  const active = getActiveCharacterInstance();
  if (!active) return null;
  let found: HairRuntimeStats | null = null;
  active.object3D.traverse((node) => {
    if (!(node instanceof T.Mesh) || !node.visible || (found && node.name!=='UniversalHair')) return;
    const isHair = /hair/i.test(node.name) || Boolean(node.geometry?.getAttribute('_hairflex'));
    if (!isHair) return;
    const g = node.geometry;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    const u = mat?.userData?.canonicalHairUniforms as
      | { uGlintIntensity: { value: number }; uLayerDefinition: { value: number } }
      | undefined;
    found = {
      meshName: node.name || '(unnamed)',
      vertices: g.getAttribute('position')?.count ?? 0,
      triangles: g.getIndex() ? g.getIndex()!.count / 3 : Math.floor((g.getAttribute('position')?.count ?? 0) / 3),
      attributes: Object.keys(g.attributes).sort(),
      hasCanonicalShader: Boolean(u),
      glintIntensity: u ? u.uGlintIntensity.value : null,
      layerDefinition: u ? u.uLayerDefinition.value : null,
    };
  });
  return found;
}

export const HairReconstructionInspector: React.FC = () => {
  const universal = useCreatorStore((s) => s.config.appearance.universalHairDesign);
  const slotHair = useCreatorStore((s) => s.config.slots.hair?.assetId);
  const [open, setOpen] = React.useState(false);
  const [stats, setStats] = React.useState<HairRuntimeStats | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setStats(readLiveHairStats());
  }, [open, universal, slotHair]);

  const exportPlanJson = (full=false) => {
    if (!universal) return;
    const blob = new Blob([full ? exportHairBlueprint(planForDesign(universal)) : JSON.stringify(universal, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${universal.id || 'hair_blueprint'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <details
      data-testid="hair-reconstruction-inspector"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="mt-2 rounded-lg border border-[#2A2638] bg-[#14111D] px-2.5 py-1.5 text-[10.5px] text-[#BDB9CC]"
    >
      <summary className="cursor-pointer font-medium text-[#A19CB5] hover:text-white">
        Developer inspector (provenance)
      </summary>
      <div className="mt-2 space-y-1.5 pb-1 font-mono text-[10px] leading-relaxed">
        <div>
          <span className="text-[#7E7994]">Mode:</span>{' '}
          {universal ? 'local-hcp-v1 / universal' : slotHair ? 'wardrobe-glb' : 'base-authored'}
        </div>
        <div>
          <span className="text-[#7E7994]">Asset/ID:</span>{' '}
          {universal?.id ?? slotHair ?? 'original'}
        </div>
        {universal && (
          <div>
            <span className="text-[#7E7994]">Regions/Bundles/Locks:</span>{' '}
            {universal.regions.length} / {universal.bundles.length} / {universal.locks.length}
          </div>
        )}
        {universal?.comparison && <div data-testid="hair-comparison">
          <p>Hairline · {universal.hairline.kind} · {universal.cropFit?'Fitted forehead · inferred nape':'Design preset'}</p>
          <strong>{universal.comparison.selected} · {universal.comparison.space}</strong>
          <p>{universal.transfer ? 'Transferred growth paths · no regional fill' : 'Regional construction'}</p>
          {universal.comparison.candidates.map((c,i)=><p key={i}>{c.name} {c.reason} · error {c.error.toFixed(3)} · {Object.entries(c.views).map(([view,value])=>view+' '+(100*value).toFixed(1)+'%').join(' · ')}
            {c.boundary && <span className="block">Visible edge error in face units · {Object.entries(c.boundary).map(([part,value])=>part+' '+value.toFixed(3)).join(' · ')}</span>}</p>)}
        </div>}
        {universal?.construction && <div data-testid="hair-plan-summary">
          <p>{universal.construction.family} · {universal.construction.evidence.sourceViews.join(', ')}</p>
          <p>Inferred · {universal.construction.evidence.inferredFeatures.join(', ')}</p>
          {universal.construction.recipes.map(r=><p key={r.region}>{r.region} · {r.source} {r.revision}</p>)}
          <button type="button" className="underline" onClick={()=>exportPlanJson(true)}>Export construction plan</button>
        </div>}
        {stats ? (
          <>
            <div>
              <span className="text-[#7E7994]">Mesh:</span> {stats.meshName}
            </div>
            <div>
              <span className="text-[#7E7994]">Verts / Tris:</span>{' '}
              {stats.vertices.toLocaleString()} / {stats.triangles.toLocaleString()}
            </div>
            <div className="break-words">
              <span className="text-[#7E7994]">Attrs:</span> {stats.attributes.join(', ')}
            </div>
            <div>
              <span className="text-[#7E7994]">Canonical shader:</span>{' '}
              {stats.hasCanonicalShader
                ? `active (glint=${stats.glintIntensity?.toFixed(2)}, layer=${stats.layerDefinition?.toFixed(2)})`
                : 'inactive'}
            </div>
          </>
        ) : (
          <div className="text-[#7E7994]">No mounted hair mesh detected.</div>
        )}
        <div className="flex gap-1.5 pt-1 font-sans">
          <button
            type="button"
            onClick={() => setStats(readLiveHairStats())}
            className="flex-1 rounded border border-[#39334b] px-2 py-1 text-[10px] text-[#E7E2F6] hover:border-violet-400 cursor-pointer"
          >
            Refresh
          </button>
          {universal && (
            <button
              type="button"
              data-testid="hair-inspector-export-json"
              onClick={()=>exportPlanJson()}
              className="flex-1 rounded border border-[#39334b] px-2 py-1 text-[10px] text-[#E7E2F6] hover:border-violet-400 cursor-pointer"
            >
              Export JSON
            </button>
          )}
        </div>
      </div>
    </details>
  );
};

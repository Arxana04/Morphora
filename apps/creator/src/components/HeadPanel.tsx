import React from 'react';
import {
  headCuts,
  facialGroups,
  type HeadSelection,
} from '@character-studio/shared-types';
import { FaceEditor, mainCuts } from './FaceEditor';
import { useCreatorStore } from '../store/useCreatorStore';
const label = (key: string) =>
  key.replace(/([A-Z])/g, ' $1').replace(/^./, (v) => v.toUpperCase());
export function HeadPanel({ width }: { width: number }) {
  const {
    config,
    setHead,
    headView,
    setHeadView,
    wireframe,
    setWireframe,
    showSkeleton,
    setShowSkeleton,
    triggerCameraPreset,
  } = useCreatorStore();
  const head: HeadSelection = config.slots.head ?? {
    assetId: 'original',
    assetVersion: '1.0.0',
    sculpt: {},
  };
  const name =
    config.body.assetId === 'body_male_alex_v2'
      ? 'alex'
      : config.body.assetId === 'body_female_anya_v2'
        ? 'anya'
        : null;
  const button =
    'rounded-lg border border-[#39334b] bg-[#191622] p-1 hover:border-violet-400 aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20';
  return (
    <aside
      style={{ width }}
      className="h-full shrink-0 overflow-y-auto rounded-2xl bg-[#0F0D16] p-3 text-xs text-[#E7E2F6] space-y-3"
    >

      {!name ? (
        <p>Choose Alex V2 or Anya V2 in Body to use modular heads.</p>
      ) : (
        <FaceEditor head={head}>
          <div className="flex gap-1 flex-wrap">
            <button
              className={button}
              onClick={() => triggerCameraPreset('face')}
            >
              Focus face
            </button>
            {[
              'Color',
              'Hair hidden',
              'Clay',
              ...(config.slots.head
                ? ['Head only', 'Landmarks', 'Neck seam', 'Skin weights']
                : []),
            ].map((v) => (
              <button
                className={button}
                key={v}
                aria-pressed={headView === v}
                onClick={() => setHeadView(v)}
              >
                {v}
              </button>
            ))}
            <button
              className={button}
              aria-pressed={wireframe}
              onClick={() => setWireframe(!wireframe)}
            >
              Wireframe
            </button>
            <button
              className={button}
              aria-pressed={showSkeleton}
              onClick={() => setShowSkeleton(!showSkeleton)}
            >
              Skeleton
            </button>
          </div>
          <h3>Face Cut</h3>
          <div className="grid grid-cols-3 gap-1">
            {headCuts.filter(id => !mainCuts.has(id)).map((assetId) => (
              <button
                key={assetId}
                data-testid={'head-' + assetId}
                className={button}
                aria-pressed={head.assetId === assetId}
                onClick={() => setHead({ ...head, assetId }, assetId)}
              >
                <img
                  className="w-full rounded-md mb-1"
                  src={
                    import.meta.env.BASE_URL +
                    'heads/' +
                    name +
                    '-' +
                    assetId +
                    '.webp'
                  }
                  alt=""
                />
                {label(assetId)}
              </button>
            ))}
          </div>
          <FineSculpt eyes={false} />
        </FaceEditor>
      )}
    </aside>
  );
}

export function FineSculpt({ eyes }: { eyes: boolean }) {
  const config = useCreatorStore(s => s.config);
  const setHead = useCreatorStore(s => s.setHead);
  const head: HeadSelection = config.slots.head ?? { assetId: 'original', assetVersion: '1.0.0', sculpt: {} };
  const sections = Object.entries(facialGroups).filter(([group]) => group.startsWith('Eye') === eyes);
  return (
    <>
          <h3 className="flex justify-between">
            Fine Sculpt
            <button onClick={() => {
              const sculpt = { ...head.sculpt };
              for (const [, keys] of sections) for (const key of keys) delete sculpt[key];
              setHead({ ...head, sculpt }, 'reset');
            }}>
              Reset sliders
            </button>
          </h3>
          {sections.map(([group, keys]) => (
            <details key={group} className="border-t border-white/10 pt-2">
              <summary className="cursor-pointer">{group}</summary>
              {keys.map((k) => (
                <label className="block mt-3" key={k}>
                  {label(k)}
                  <input
                    type="range"
                    min="-1"
                    max="1"
                    step=".05"
                    value={head.sculpt[k] ?? 0}
                    className="block w-full accent-violet-400"
                    onChange={(e) =>
                      setHead(
                        {
                          ...head,
                          sculpt: {
                            ...head.sculpt,
                            [k]: Number(e.target.value),
                          },
                        },
                        k,
                      )
                    }
                  />
                </label>
              ))}
            </details>
          ))}
    </>
  );
}

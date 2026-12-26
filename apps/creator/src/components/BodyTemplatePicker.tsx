import React from 'react';
import type { AssetMetadata } from '@character-studio/shared-types';
import { changeBodyTemplate, listBodies } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';

const notes: Record<string, string> = {
  body_male_alex_v2: 'Anime · painted face',
  body_female_anya_v2: 'Anime · painted face',
  body_female_adult_v3: 'Realistic anime · modeled face',
  body_male_adult_v3: 'Realistic anime · modeled face',
};

/** Which base mesh the character is built on. */
export const BodyTemplatePicker: React.FC = () => {
  const gender = useCreatorStore((s) => s.config.gender), current = useCreatorStore((s) => s.config.body.assetId);
  const [bodies, setBodies] = React.useState<AssetMetadata[]>([]);
  React.useEffect(() => {
    let live = true;
    void listBodies(gender).then((list) => live && setBodies(list), () => {});
    return () => { live = false; };
  }, [gender]);
  if (bodies.length < 2) return null;
  return (
    <section aria-label="Base mesh" className="grid grid-cols-2 gap-1.5">
      {bodies.map((body) => (
        <button key={body.id} type="button" data-testid={'body-' + body.id} aria-pressed={body.id === current} title={body.limitations?.[0]}
          onClick={() => body.id !== current && void changeBodyTemplate(body)}
          className="cursor-pointer rounded border border-[#2A2638] bg-[#1A1724] px-2.5 py-2 text-left text-xs text-[#F5F3FB] hover:border-[#7C5CFF]/50 aria-pressed:border-[#7C5CFF] aria-pressed:bg-[#7C5CFF]/22">
          <span className="block font-medium">{body.name.split(' — ')[0]}</span>
          <span className="block text-[10px] text-[#A19CB5]">{notes[body.id]}</span>
        </button>
      ))}
    </section>
  );
};

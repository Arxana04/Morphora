import React from 'react';
import { MessageCircle } from 'lucide-react';
import { SECURITY_LIMITS, sanitizeDisplayText } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import { change, director, useDialogue } from './director';
import './presence.css';

export function usePresence() {
  React.useEffect(() => {
    const stop = useCreatorStore.subscribe((s, prev) => {
      if (
        !s.hasEnteredStudio ||
        (prev.hasEnteredStudio &&
          (prev.config.characterId !== s.config.characterId || s.config.gender !== prev.config.gender))
      ) {
        if (director.phase !== 'SELECTION_IDLE') director.cancel();
      } else if (s.errorMessage && director.intro) director.cancel();
      else if (s.config !== prev.config && prev.hasEnteredStudio) {
        if (!director.phase.startsWith('CUSTOMIZATION')) return;
        const reaction = change(prev.config, s.config);
        if (reaction) director.react(reaction, s.config.name);
      }
    });
    const events = ['pointerdown', 'keydown', 'pointermove', 'wheel'];
    events.forEach((e) => window.addEventListener(e, director.activity));
    return () => {
      stop();
      events.forEach((e) => window.removeEventListener(e, director.activity));
      director.cancel();
    };
  }, []);
  return useDialogue((s) => s.phase);
}

export function CharacterDialogue() {
  const { phase, text, full, intro, speaker } = useDialogue();
  const [name, setName] = React.useState('');
  const value = sanitizeDisplayText(name).trim();
  const waiting = phase === 'AWAITING_NAME';
  if (!intro && !full) return null;
  return (
    <aside className={'presence ' + (intro ? 'meeting' : 'reaction')} aria-label="Character dialogue">
      {(full || waiting) && (
        <div className="speech" key={phase}>
          <strong>
            <MessageCircle size={16} />
            {speaker}
          </strong>
          {waiting ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!value || director.phase !== 'AWAITING_NAME') return;
                useCreatorStore.getState().setName(value);
                director.confirm(useCreatorStore.getState().config.name);
              }}
            >
              <label htmlFor="character-name">What should my name be?</label>
              <div>
                <input
                  id="character-name"
                  autoComplete="off"
                  placeholder="Character name"
                  value={name}
                  maxLength={SECURITY_LIMITS.maxCharacterNameLength}
                  onChange={(e) => setName(e.target.value)}
                />
                <button disabled={!value}>Confirm</button>
              </div>
              <button type="button" className="skip" onClick={() => director.skip()}>
                Skip for now
              </button>
            </form>
          ) : (
            <button className="line" aria-label={full} onClick={() => director.advance()}>
              <span className="words" aria-hidden>
                {text}
              </span>
              <span className="chat-next" aria-hidden>
                {text === full ? '›' : ''}
              </span>
            </button>
          )}
          <span className="sr-only" aria-live="polite">
            {full}
          </span>
        </div>
      )}
    </aside>
  );
}

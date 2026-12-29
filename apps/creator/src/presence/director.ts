import { create } from 'zustand';
import { blendPerformance, perform, speechTrack, type PoseRig, type PerformanceCue } from '@character-studio/rigging';
import type { CharacterConfig, CharacterPose } from '@character-studio/shared-types';

type Phase =
  | 'SELECTION_IDLE'
  | 'CHARACTER_SELECTED'
  | 'STUDIO_TRANSITION'
  | 'INTRODUCTION_PLAYING'
  | 'AWAITING_NAME'
  | 'NAME_CONFIRMED'
  | 'NAME_REACTION'
  | 'CUSTOMIZATION_IDLE'
  | 'CUSTOMIZATION_REACTION'
  | 'CREATION_COMPLETE';
type Line = PerformanceCue & { text: string; hold: number; gaze?: number };
const line = (
  text: string,
  gesture: Line['gesture'],
  expression: Line['expression'],
  intensity = 0.8,
  hold = 1.1,
  gaze?: number,
): Line => ({ text, gesture, expression, intensity, hold, gaze });
export const cheerful = {
  introduction: [
    line('Hey there!', 'friendlyWave', 'cheerfulSmile', 0.9, 1.55),
    line('Nice to meet ya!', 'nod', 'softSmile'),
    line(
      "Looks like I'm in your hands now.",
      'handToChest',
      'softSmile',
    ),
    line('So... wanna give me a name first?', 'tilt', 'curious', 0.74, 0),
  ],
  confirmation: (name: string) => [
    line('Ohhh, ' + name + "! I like that. Guess that's who I am now, huh?", 'nod', 'excited'),
    line("Alright then! Let's make me look amazing.", 'openPalm', 'cheerfulSmile'),
  ],
  reactions: {
    hair: line('Trying something new? Alright, surprise me.', 'tilt', 'curious', 0.75, 1, 0.52),
    eyes: line("Ooh, that's different. I kinda like it.", 'nod', 'cheerfulSmile', 0.6),
    muscle: line('Whoa! Have I been working out?', 'flex', 'confidentSmirk'),
    outfit: line("Not bad! You've got good taste.", 'lookDown', 'softSmile'),
    idle: line('Still thinking? Take your time.', 'stretch', 'softSmile'),
  },
  posture: line('', 'relaxed', 'softSmile', 0.38),
  waiting: line('', 'attentive', 'softSmile', 0.72),
  expression: 1,
  energy: 1,
  contact: 0.93,
  interval: 0.042,
  inactivity: 90,
  cooldown: 5,
};
type Reaction = keyof typeof cheerful.reactions;
const priority = { muscle: 4, outfit: 3, hair: 2, eyes: 1, idle: 0 };
export const useDialogue = create<{ phase: Phase; text: string; full: string; intro: boolean; speaker: string }>(
  () => ({ phase: 'SELECTION_IDLE', text: '', full: '', intro: false, speaker: '' }),
);
export function change(a: CharacterConfig, b: CharacterConfig): Reaction | undefined {
  const different = (x: unknown, y: unknown) => JSON.stringify(x) !== JSON.stringify(y);
  if (a.body.preset !== b.body.preset && (b.body.preset === 'male_muscular' || b.body.preset === 'female_strong')) return 'muscle';
  if (
    different(
      [a.slots.upperClothing, a.slots.lowerClothing, a.slots.footwear, a.appearance.outfitDesign],
      [b.slots.upperClothing, b.slots.lowerClothing, b.slots.footwear, b.appearance.outfitDesign],
    )
  )
    return 'outfit';
  if (
    different(
      [a.slots.hair, a.appearance.hairDesign, a.appearance.universalHairDesign],
      [b.slots.hair, b.appearance.hairDesign, b.appearance.universalHairDesign],
    )
  )
    return 'hair';
  if (
    a.appearance.faceDesign?.eyeStyle !== b.appearance.faceDesign?.eyeStyle ||
    a.appearance.faceDesign?.irisColor !== b.appearance.faceDesign?.irisColor ||
    different(a.slots.eyes, b.slots.eyes)
  )
    return 'eyes';
}

export class Director {
  constructor(readonly personality: typeof cheerful = cheerful) {}
  phase: Phase = 'SELECTION_IDLE';
  clock = 0;
  elapsed = 0;
  reduced = false;
  private script: Line[] = [];
  private index = 0;
  private cursor = 0;
  private due = 0;
  private pending?: Reaction;
  private debounce = 0;
  private cooldown = 0;
  private lastActivity = 0;
  private idleShown = false;
  private speech = speechTrack('',0);
  private previous?: CharacterPose;
  private speaker = 'Your Character';
  get cue() {
    return this.script[this.index];
  }
  get intro() {
    return !['CUSTOMIZATION_IDLE', 'CUSTOMIZATION_REACTION', 'SELECTION_IDLE', 'CREATION_COMPLETE'].includes(
      this.phase,
    );
  }
  private publish() {
    const full = this.cue?.text ?? '',
      text = full.slice(0, this.cursor);
    useDialogue.setState({ phase: this.phase, full, text, intro: this.intro, speaker: this.speaker });
  }
  private enter(phase: Phase, script: Line[] = [], index = 0) {
    this.phase = phase;
    this.script = script;
    this.index = index;
    this.speech = speechTrack(this.cue?.text ?? '',this.personality.interval);
    this.elapsed = this.cursor = this.due = 0;
    if (this.reduced) this.cursor = this.cue?.text.length ?? 0;
    this.publish();
  }
  start(reduced: boolean) {
    if (this.phase !== 'SELECTION_IDLE') return;
    this.reduced = reduced;
    this.enter('CHARACTER_SELECTED');
  }
  cancel() {
    this.pending = this.previous = undefined;
    this.clock = this.cooldown = this.debounce = this.lastActivity = 0;
    this.reduced = this.idleShown = false;
    this.speaker = 'Your Character';
    this.enter('SELECTION_IDLE');
  }
  complete() {
    this.enter('CREATION_COMPLETE');
  }
  skip() {
    if (this.intro) this.enter('CUSTOMIZATION_IDLE');
  }
  confirm(name: string) {
    if (this.phase !== 'AWAITING_NAME' || !name.trim()) return;
    this.speaker = name.trim();
    this.enter('NAME_CONFIRMED');
  }
  advance() {
    const cue = this.cue;
    if (!cue) return;
    if (this.cursor < cue.text.length) {
      this.cursor = cue.text.length;
      this.due = this.elapsed;
      this.speech = speechTrack('',0);
      this.publish();
      return;
    }
    if (this.index + 1 < this.script.length) this.enter(this.phase, this.script, this.index + 1);
    else if (this.phase === 'INTRODUCTION_PLAYING') this.enter('AWAITING_NAME');
    else {
      this.cooldown = this.clock + this.personality.cooldown;
      this.enter('CUSTOMIZATION_IDLE');
    }
  }
  activity = () => {
    this.lastActivity = this.clock;
  };
  react(event: Reaction, name: string) {
    if (!this.phase.startsWith('CUSTOMIZATION')) return;
    this.speaker = name;
    if (!this.pending || priority[event] >= priority[this.pending]) this.pending = event;
    this.debounce = this.clock + 0.45;
  }
  tick(dt: number, blocked = false, assetId?: string, rig?: PoseRig | null) {
    if (this.phase === 'SELECTION_IDLE' || this.phase === 'CREATION_COMPLETE') return;
    this.clock += dt;
    this.elapsed += dt;
    const p = this.personality;
    if (this.phase === 'CHARACTER_SELECTED') this.enter('STUDIO_TRANSITION');
    if (this.phase === 'STUDIO_TRANSITION' && (this.reduced || this.clock >= 0.78))
      this.enter('INTRODUCTION_PLAYING', p.introduction);
    if (this.phase === 'NAME_CONFIRMED') this.enter('NAME_REACTION', p.confirmation(this.speaker));
    if (this.phase === 'CUSTOMIZATION_IDLE' && !blocked) {
      if (!this.pending && !this.idleShown && this.clock - this.lastActivity > p.inactivity) {
        this.pending = 'idle';
        this.idleShown = true;
      }
      if (this.pending && this.clock >= Math.max(this.cooldown, this.debounce)) {
        this.enter('CUSTOMIZATION_REACTION', [p.reactions[this.pending]]);
        this.pending = undefined;
      }
    }
    const cue = this.cue;
    if (cue && this.elapsed >= this.due) {
      if (this.cursor < cue.text.length) {
        while (this.cursor < cue.text.length && this.elapsed >= this.due) {
          const c = cue.text[this.cursor++]!;
          this.due += /[.!?]/.test(c) ? 0.21 : /[,;]/.test(c) ? 0.14 : p.interval;
        }
        this.publish();
      } else if (this.elapsed >= Math.max(this.due,this.speech.duration) + cue.hold + (this.reduced ? cue.text.length * p.interval : 0))
        this.advance();
    }
    if (this.reduced || blocked) {
      this.previous = undefined;
      return;
    }
    const action =
      this.cue ??
      (this.phase === 'STUDIO_TRANSITION'
        ? this.clock < 0.24
          ? line('', 'awakening', 'softSmile', 0.45)
          : p.introduction[0]!
        : this.phase === 'AWAITING_NAME'
          ? p.waiting
          : p.posture);
    const sound = this.speech.at(this.elapsed);
    const target = perform(
      { ...action, intensity: action.intensity * p.expression },
      action === p.introduction[0] ? Math.max(0, this.clock - 0.24) : this.elapsed,
      this.clock,
      sound,
      p.energy,
      p.contact,
      assetId, rig,
    );
    if (action.gaze) target.face.lookY = action.gaze * Math.max(0, 1 - this.elapsed);
    return (this.previous = this.previous ? blendPerformance(this.previous, target, dt) : target);
  }
}
export const director = new Director();

import { hash } from "@idle/shared";
import { type Mixer, tone } from "./mixer";

export interface Mood {
  systemId: string;
  scene: "space" | "station" | "factory" | "drive" | "battle";
}

interface Key {
  /** MIDI number of the root. */
  root: number;
  /** Semitones above the root. */
  scale: readonly number[];
  /** The steps of the scale on which the four chords of a phrase are built. */
  phrases: readonly (readonly number[])[];
}

const LYDIAN = { scale: [0, 2, 4, 6, 7, 9, 11], phrases: [[0, 1, 0, 4], [0, 2, 1, 5], [5, 1, 0, 0]] };
const DORIAN = { scale: [0, 2, 3, 5, 7, 9, 10], phrases: [[0, 3, 0, 6], [0, 2, 3, 6], [0, 4, 3, 3]] };
const AEOLIAN = { scale: [0, 2, 3, 5, 7, 8, 10], phrases: [[0, 5, 2, 6], [0, 3, 5, 6], [5, 6, 0, 0]] };

/** Each system has one of these. */
const KEYS: readonly Key[] = [
  { root: 38, ...LYDIAN },
  { root: 45, ...AEOLIAN },
  { root: 40, ...DORIAN },
  { root: 41, ...LYDIAN },
  { root: 36, ...DORIAN },
  { root: 43, ...AEOLIAN },
  { root: 46, ...LYDIAN },
];

const STEP = 0.6;
const STEPS_PER_CHORD = 16;
const CHORD_SECONDS = STEP * STEPS_PER_CHORD;
const ATTACK = 3;
const RELEASE = 4.5;

/** How likely a melody and a pulse are in each phrase, and how bright the chords become, in Hz. */
const SCENES: Record<Mood["scene"], { melody: number; pulse: number; brightness: number }> = {
  space: { melody: 0.6, pulse: 0.2, brightness: 850 },
  station: { melody: 0.8, pulse: 0.35, brightness: 1_100 },
  factory: { melody: 0.45, pulse: 0.9, brightness: 1_000 },
  battle: { melody: 0.15, pulse: 1, brightness: 1_500 },
  drive: { melody: 0, pulse: 1, brightness: 1_600 },
};

interface MelodyNote {
  step: number;
  /** Steps of the scale above the root of the chord. */
  above: number;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const chance = (probability: number) => Math.random() < probability;
const frequencyOf = (note: number) => 440 * 2 ** ((note - 69) / 12);
/** Moves a note by octaves into the one that starts at `low`. */
const fold = (note: number, low: number) => low + ((((note - low) % 12) + 12) % 12);

/**
 * Slow music that goes on forever: chords with a bass, and sometimes a melody or a pulse of plucked notes. Returns a
 * function that must be called regularly, to plan all chords that start before a time.
 */
export function createMusic(mixer: Mixer, mood: () => Mood): (until: number) => void {
  const { context } = mixer;
  const out = mixer.channels.music;
  /** With an echo. */
  const bells = new GainNode(context);
  const echo = new DelayNode(context, { delayTime: STEP * 0.75 });
  const feedback = new GainNode(context, { gain: 0.42 });
  bells.connect(out);
  bells.connect(echo).connect(new BiquadFilterNode(context, { type: "lowpass", frequency: 2_200 })).connect(feedback);
  feedback.connect(echo);
  feedback.connect(out);

  let next = context.currentTime + 0.2;
  let count = 0;
  let phrase: readonly number[] = [];
  let melody: readonly MelodyNote[] | null = null;
  let pulse = false;

  function playChord(at: number): void {
    const { systemId, scene } = mood();
    const { root, scale, phrases } = KEYS[hash(systemId) % KEYS.length]!;
    const chances = SCENES[scene];
    if (count % 4 === 0) {
      phrase = pick(phrases);
      melody = chance(chances.melody) ? newMelody() : null;
      pulse = chance(chances.pulse);
    }
    const degree = phrase[count % 4]!;
    // The music begins with a chord alone.
    const alone = count === 0;
    count++;

    const note = (above: number) => {
      const step = degree + above;
      return root + scale[step % 7]! + 12 * Math.floor(step / 7);
    };
    // On some chords the ninth is only a semitone above the root, which sounds harsh.
    const colour = note(8) - note(7) > 1 && chance(0.6) ? 8 : 6;
    const voices = [0, 4, 9, colour].map((above) => fold(note(above), 50));
    playPad(at, [...voices, fold(note(4), 62)], chances.brightness);

    const bass = frequencyOf(fold(note(0), 33));
    tone(mixer, out, { at, from: bass, gain: 0.2, attack: 1.2, seconds: CHORD_SECONDS + 1.5 });
    // The only part of the bass that small speakers can play.
    tone(mixer, out, { at, type: "triangle", from: bass * 2, gain: 0.06, attack: 1.5, seconds: CHORD_SECONDS + 1 });
    if (alone) return;

    if (melody && scene !== "drive") {
      for (const { step, above } of melody) playBell(at + step * STEP, fold(note(above), 69));
      if (chance(0.35)) melody = newMelody();
    }
    if (pulse) {
      for (let step = 0; step < STEPS_PER_CHORD; step++) {
        if (chance(0.12)) continue;
        const above = [0, 4, 7, 9, 11, 9, 7, 4][step % 8]!;
        playPluck(at + step * STEP, fold(note(above), step % 8 < 4 ? 57 : 62), step % 4 === 0 ? 1.4 : 1);
      }
    }
  }

  function playPad(at: number, notes: readonly number[], brightness: number): void {
    const end = at + CHORD_SECONDS;
    const level = new GainNode(context, { gain: 0 });
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.034, at + ATTACK);
    level.gain.setValueAtTime(0.034, end);
    level.gain.linearRampToValueAtTime(0, end + RELEASE);
    const filter = new BiquadFilterNode(context, { type: "lowpass", Q: 0.6 });
    filter.frequency.setValueAtTime(brightness * 0.45, at);
    filter.frequency.linearRampToValueAtTime(brightness, at + CHORD_SECONDS * 0.6);
    filter.frequency.linearRampToValueAtTime(brightness * 0.4, end + RELEASE);
    filter.connect(level).connect(out);
    for (const [i, note] of notes.entries()) {
      const side = new StereoPannerNode(context, { pan: (i / (notes.length - 1) - 0.5) * 1.2 });
      side.connect(filter);
      for (const detune of [-7, 6]) {
        const oscillator = new OscillatorNode(context, { type: "sawtooth", frequency: frequencyOf(note), detune });
        oscillator.connect(side);
        oscillator.start(at);
        oscillator.stop(end + RELEASE);
      }
    }
  }

  function playBell(at: number, note: number): void {
    const from = frequencyOf(note);
    const gain = 0.05 + Math.random() * 0.025;
    tone(mixer, bells, { at, from, gain, attack: 0.012, seconds: 2.6 });
    tone(mixer, bells, { at, from: from * 2.005, gain: gain * 0.3, attack: 0.006, seconds: 1.1 });
    tone(mixer, bells, { at, from: from * 5.4, gain: gain * 0.07, attack: 0.002, seconds: 0.25 });
  }

  function playPluck(at: number, note: number, accent: number): void {
    const gain = 0.03 * accent * (0.7 + Math.random() * 0.4);
    tone(mixer, bells, { at, type: "triangle", from: frequencyOf(note), gain, attack: 0.008, seconds: 0.55 });
  }

  return (until) => {
    // After a pause, go on from now.
    next = Math.max(next, context.currentTime);
    for (; next < until; next += CHORD_SECONDS) playChord(next);
  };
}

/** A few notes with room between them, mostly close to each other. */
function newMelody(): MelodyNote[] {
  const pitches = [0, 2, 4, 7, 9];
  const notes: MelodyNote[] = [];
  let position = Math.floor(Math.random() * pitches.length);
  for (let step = pick([0, 2, 3]); step < STEPS_PER_CHORD - 2; step += pick([1, 2, 2, 3, 4])) {
    notes.push({ step, above: pitches[position]! });
    position = Math.min(pitches.length - 1, Math.max(0, position + pick([-2, -1, -1, 1, 1, 2])));
  }
  return notes;
}

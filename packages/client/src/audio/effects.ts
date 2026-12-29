import { hiss, type Mixer, tone } from "./mixer";

type Play = (mixer: Mixer, out: AudioNode, at: number) => void;

/** Short sounds, made of a few tones and noises each. */
export const EFFECTS = {
  /** Any button. */
  click: (mixer, out, at) => {
    tone(mixer, out, { at, type: "triangle", from: 1_500, to: 900, gain: 0.09, attack: 0.001, seconds: 0.05 });
  },
  open: (mixer, out, at) => {
    tone(mixer, out, { at, from: 420, to: 840, gain: 0.08, attack: 0.02, seconds: 0.18 });
    hiss(mixer, out, { at, type: "bandpass", from: 900, to: 3_600, gain: 0.05, attack: 0.04, seconds: 0.2 });
  },
  close: (mixer, out, at) => {
    tone(mixer, out, { at, from: 760, to: 380, gain: 0.07, attack: 0.01, seconds: 0.16 });
    hiss(mixer, out, { at, type: "bandpass", from: 3_000, to: 800, gain: 0.04, attack: 0.02, seconds: 0.16 });
  },
  /** A new target. */
  select: (mixer, out, at) => {
    tone(mixer, out, { at, from: 1_175, gain: 0.08, seconds: 0.12 });
    tone(mixer, out, { at: at + 0.07, from: 1_760, gain: 0.08, seconds: 0.3 });
  },

  /** A part in a factory. */
  place: (mixer, out, at) => {
    tone(mixer, out, { at, type: "triangle", from: 260, to: 130, gain: 0.22, attack: 0.002, seconds: 0.1 });
    hiss(mixer, out, { at, type: "bandpass", from: 2_400, gain: 0.1, attack: 0.001, seconds: 0.035 });
  },
  remove: (mixer, out, at) => {
    tone(mixer, out, { at, type: "triangle", from: 170, to: 330, gain: 0.16, attack: 0.002, seconds: 0.09 });
    hiss(mixer, out, { at, type: "highpass", from: 3_000, gain: 0.05, attack: 0.001, seconds: 0.06 });
  },
  change: (mixer, out, at) => {
    tone(mixer, out, { at, type: "triangle", from: 620, to: 500, gain: 0.12, attack: 0.002, seconds: 0.06 });
  },
  build: (mixer, out, at) => {
    for (const [i, from] of [196, 294, 392].entries()) {
      const start = at + i * 0.11;
      tone(mixer, out, { at: start, type: "triangle", from, gain: 0.18, attack: 0.002, seconds: 0.35 });
      hiss(mixer, out, { at: start, type: "bandpass", from: 1_500 + i * 500, q: 3, gain: 0.22, seconds: 0.09 });
    }
    tone(mixer, out, { at: at + 0.33, type: "triangle", from: 587, gain: 0.12, seconds: 0.8 });
  },

  /** Credits come in. */
  earn: (mixer, out, at) => {
    for (const [i, from] of [988, 1_319, 1_976].entries()) {
      tone(mixer, out, { at: at + i * 0.07, from, gain: 0.1, attack: 0.002, seconds: 0.3 + i * 0.1 });
    }
  },
  spend: (mixer, out, at) => {
    tone(mixer, out, { at, from: 880, gain: 0.09, attack: 0.002, seconds: 0.2 });
    tone(mixer, out, { at: at + 0.09, from: 587, gain: 0.09, attack: 0.002, seconds: 0.35 });
  },
  /** A module is put into the ship or taken out. */
  refit: (mixer, out, at) => {
    hiss(mixer, out, { at, type: "bandpass", from: 700, to: 2_600, q: 4, gain: 0.16, attack: 0.1, seconds: 0.2 });
    tone(mixer, out, { at: at + 0.18, from: 150, to: 70, gain: 0.4, attack: 0.002, seconds: 0.22 });
    hiss(mixer, out, { at: at + 0.18, type: "bandpass", from: 1_800, q: 2, gain: 0.25, attack: 0.001, seconds: 0.07 });
  },

  /** Clamps close around the ship. */
  dock: (mixer, out, at) => {
    for (const start of [at, at + 0.22]) {
      tone(mixer, out, { at: start, from: 120, to: 48, gain: 0.5, attack: 0.003, seconds: 0.4 });
      hiss(mixer, out, { at: start, type: "bandpass", from: 900, q: 1.5, gain: 0.25, attack: 0.001, seconds: 0.12 });
    }
    hiss(mixer, out, { at: at + 0.45, type: "highpass", from: 2_500, gain: 0.06, attack: 0.1, seconds: 1.1 });
    tone(mixer, out, { at: at + 0.7, from: 523, gain: 0.09, attack: 0.01, seconds: 0.9 });
    tone(mixer, out, { at: at + 0.9, from: 784, gain: 0.09, attack: 0.01, seconds: 1.3 });
  },
  undock: (mixer, out, at) => {
    hiss(mixer, out, { at, type: "highpass", from: 1_800, gain: 0.09, attack: 0.03, seconds: 0.8 });
    tone(mixer, out, { at: at + 0.15, from: 60, to: 130, gain: 0.4, attack: 0.02, seconds: 0.4 });
    hiss(mixer, out, { at: at + 0.15, type: "bandpass", from: 1_100, q: 1.5, gain: 0.2, attack: 0.001, seconds: 0.1 });
  },
  /** The ship fires an auto-miner. */
  launch: (mixer, out, at) => {
    tone(mixer, out, { at, from: 110, to: 45, gain: 0.5, attack: 0.003, seconds: 0.35 });
    hiss(mixer, out, { at, type: "bandpass", from: 500, to: 3_200, gain: 0.25, attack: 0.03, seconds: 0.9 });
  },
  /** The FTL drive engages. */
  ftl: (mixer, out, at) => {
    tone(mixer, out, { at, from: 190, to: 34, gain: 0.6, attack: 0.005, seconds: 1.1 });
    hiss(mixer, out, { at, from: 6_000, to: 180, gain: 0.45, attack: 0.01, seconds: 1.4 });
  },
  warp: (mixer, out, at) => {
    tone(mixer, out, { at, from: 240, to: 26, gain: 0.7, attack: 0.005, seconds: 2.2 });
    tone(mixer, out, { at, type: "sawtooth", from: 110, to: 880, gain: 0.06, attack: 0.3, seconds: 1.6 });
    hiss(mixer, out, { at, from: 9_000, to: 120, gain: 0.55, attack: 0.02, seconds: 2.6 });
  },
  /** The end of a trip with one of the drives. */
  dropOut: (mixer, out, at) => {
    hiss(mixer, out, { at, type: "bandpass", from: 3_500, to: 150, gain: 0.4, attack: 0.02, seconds: 0.9 });
    tone(mixer, out, { at, from: 95, to: 38, gain: 0.5, attack: 0.01, seconds: 0.9 });
  },
  /** The autopilot has reached its target. */
  arrive: (mixer, out, at) => {
    tone(mixer, out, { at, from: 659, gain: 0.08, attack: 0.01, seconds: 0.6 });
    tone(mixer, out, { at: at + 0.16, from: 988, gain: 0.08, attack: 0.01, seconds: 1 });
  },

  /** One unit has been mined. Heard every few seconds, so it is quiet. */
  unit: (mixer, out, at) => {
    tone(mixer, out, { at, from: 440, to: 660, gain: 0.05, attack: 0.004, seconds: 0.14 });
    hiss(mixer, out, { at, type: "bandpass", from: 1_300, q: 2, gain: 0.07, attack: 0.002, seconds: 0.08 });
  },
  holdFull: (mixer, out, at) => {
    for (const [i, from] of [784, 784, 1_047].entries()) {
      tone(mixer, out, { at: at + i * 0.18, type: "triangle", from, gain: 0.13, attack: 0.005, seconds: 0.4 });
    }
  },

  /** Shots are heard many times per second, so they are short and quiet. */
  guns: (mixer, out, at) => {
    tone(mixer, out, { at, type: "triangle", from: 420, to: 120, gain: 0.07, attack: 0.001, seconds: 0.07 });
    hiss(mixer, out, { at, type: "bandpass", from: 1_900, to: 700, gain: 0.08, attack: 0.001, seconds: 0.06 });
  },
  railgun: (mixer, out, at) => {
    tone(mixer, out, { at, type: "sawtooth", from: 1_800, to: 90, gain: 0.07, attack: 0.001, seconds: 0.22 });
    hiss(mixer, out, { at, type: "highpass", from: 3_000, gain: 0.1, attack: 0.001, seconds: 0.16 });
  },
  plasma: (mixer, out, at) => {
    tone(mixer, out, { at, from: 160, to: 520, gain: 0.14, attack: 0.02, seconds: 0.25 });
    hiss(mixer, out, { at, type: "bandpass", from: 600, to: 2_400, q: 2, gain: 0.14, attack: 0.02, seconds: 0.28 });
  },
  hit: (mixer, out, at) => {
    tone(mixer, out, { at, from: 190, to: 80, gain: 0.12, attack: 0.001, seconds: 0.13 });
    hiss(mixer, out, { at, type: "bandpass", from: 900, gain: 0.07, attack: 0.001, seconds: 0.08 });
  },
  miss: (mixer, out, at) => {
    hiss(mixer, out, { at, type: "bandpass", from: 2_600, to: 900, q: 3, gain: 0.04, attack: 0.02, seconds: 0.18 });
  },
  /** An enemy begins to charge a heavy shot, which takes 3 s. */
  charge: (mixer, out, at) => {
    tone(mixer, out, { at, type: "sawtooth", from: 90, to: 620, gain: 0.05, attack: 1.5, seconds: 3 });
    for (const start of [0, 0.25]) tone(mixer, out, { at: at + start, type: "square", from: 740, gain: 0.05, attack: 0.004, seconds: 0.16 });
  },
  heavyHit: (mixer, out, at) => {
    tone(mixer, out, { at, from: 130, to: 30, gain: 0.6, attack: 0.002, seconds: 0.8 });
    hiss(mixer, out, { at, from: 4_500, to: 150, gain: 0.35, attack: 0.002, seconds: 0.8 });
  },
  pulse: (mixer, out, at) => {
    tone(mixer, out, { at, from: 900, to: 60, gain: 0.25, attack: 0.005, seconds: 0.7 });
    hiss(mixer, out, { at, type: "bandpass", from: 5_000, to: 300, gain: 0.25, attack: 0.01, seconds: 0.8 });
  },
  /** A small enemy is destroyed. */
  burst: (mixer, out, at) => {
    tone(mixer, out, { at: at + 0.2, from: 150, to: 45, gain: 0.25, attack: 0.002, seconds: 0.3 });
    hiss(mixer, out, { at: at + 0.2, from: 3_000, to: 250, gain: 0.22, attack: 0.002, seconds: 0.4 });
  },
  /** A large one. */
  explosion: (mixer, out, at) => {
    tone(mixer, out, { at: at + 0.2, from: 95, to: 24, gain: 0.6, attack: 0.004, seconds: 1.4 });
    hiss(mixer, out, { at: at + 0.2, from: 5_000, to: 90, gain: 0.45, attack: 0.004, seconds: 1.8 });
    hiss(mixer, out, { at: at + 0.55, type: "bandpass", from: 1_200, to: 200, gain: 0.25, attack: 0.01, seconds: 0.9 });
  },
  /** Enemies appear. */
  alarm: (mixer, out, at) => {
    for (const start of [0, 0.3]) {
      tone(mixer, out, { at: at + start, type: "triangle", from: 523, gain: 0.12, attack: 0.01, seconds: 0.2 });
      tone(mixer, out, { at: at + start + 0.13, type: "triangle", from: 392, gain: 0.12, attack: 0.01, seconds: 0.2 });
    }
  },
  victory: (mixer, out, at) => {
    for (const [i, from] of [523, 659, 784, 1_047].entries()) {
      tone(mixer, out, { at: at + 0.5 + i * 0.13, type: "triangle", from, gain: 0.14, attack: 0.005, seconds: 0.5 + i * 0.2 });
    }
  },
  defeat: (mixer, out, at) => {
    for (const [i, from] of [392, 311, 208].entries()) {
      tone(mixer, out, { at: at + i * 0.22, type: "triangle", from, gain: 0.15, attack: 0.01, seconds: 0.7 });
    }
  },
} satisfies Record<string, Play>;

export type Effect = keyof typeof EFFECTS;

import type { Channel } from "./volume";

/** What all sounds are made with. Works with an `OfflineAudioContext` too. */
export interface Mixer {
  context: BaseAudioContext;
  channels: Record<Channel, GainNode>;
  /** Two seconds of white noise that can be looped. */
  noise: AudioBuffer;
}

const REVERB_SECONDS = 3.5;
/** How much of each channel goes through the reverb. */
const REVERB: Record<Channel, number> = { music: 0.55, effects: 0.2 };

/** Balances the channels against each other. */
const LOUDNESS: Record<Channel, number> = { music: 2.8, effects: 2 };

export function createMixer(context: BaseAudioContext): Mixer {
  // Many sounds at once must not distort.
  const limiter = new DynamicsCompressorNode(context, { threshold: -10, ratio: 12, attack: 0.004, release: 0.25 });
  limiter.connect(context.destination);
  const reverb = new ConvolverNode(context, { buffer: noiseBuffer(context, 2, REVERB_SECONDS, 3) });
  reverb.connect(limiter);

  const channel = (id: Channel) => {
    const node = new GainNode(context, { gain: 0 });
    node.connect(limiter);
    node.connect(new GainNode(context, { gain: REVERB[id] })).connect(reverb);
    return node;
  };
  return {
    context,
    channels: { music: channel("music"), effects: channel("effects") },
    noise: noiseBuffer(context, 1, 2, 0),
  };
}

/** Loudness is not heard linearly, so the slider is squared. */
export function setChannel({ context, channels }: Mixer, channel: Channel, volume: number): void {
  channels[channel].gain.setTargetAtTime(LOUDNESS[channel] * volume ** 2, context.currentTime, 0.03);
}

/** With a `decay` above 0 it fades out, like the echo of a large hall. */
function noiseBuffer(context: BaseAudioContext, channels: number, seconds: number, decay: number): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate);
  const buffer = context.createBuffer(channels, length, context.sampleRate);
  for (let channel = 0; channel < channels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
  }
  return buffer;
}

interface Envelope {
  /** When it starts, on the clock of the context. */
  at: number;
  /** Peak, 0 to 1. */
  gain: number;
  attack?: number;
  /** Until it is silent, including the attack. */
  seconds: number;
}

/** In Hz. */
interface Sweep {
  from: number;
  to?: number;
}

/** A gain that rises, then dies away. */
function envelope(context: BaseAudioContext, { at, gain, attack = 0.005, seconds }: Envelope): GainNode {
  const node = new GainNode(context, { gain: 0 });
  node.gain.setValueAtTime(0, at);
  node.gain.linearRampToValueAtTime(gain, at + attack);
  node.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  return node;
}

function sweep(param: AudioParam, { from, to = from, at, seconds }: Sweep & Envelope): void {
  param.setValueAtTime(from, at);
  if (to !== from) param.exponentialRampToValueAtTime(to, at + seconds);
}

/** A note of one oscillator. */
export function tone(
  { context }: Mixer,
  target: AudioNode,
  shape: Envelope & Sweep & { type?: OscillatorType },
): void {
  const oscillator = new OscillatorNode(context, { type: shape.type ?? "sine" });
  sweep(oscillator.frequency, shape);
  oscillator.connect(envelope(context, shape)).connect(target);
  oscillator.start(shape.at);
  oscillator.stop(shape.at + shape.seconds);
}

/** Filtered noise: air, impacts and rumble. */
export function hiss(
  { context, noise }: Mixer,
  target: AudioNode,
  shape: Envelope & Sweep & { type?: BiquadFilterType; q?: number },
): void {
  const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
  const filter = new BiquadFilterNode(context, { type: shape.type ?? "lowpass", Q: shape.q ?? 0.7 });
  sweep(filter.frequency, shape);
  source.connect(filter).connect(envelope(context, shape)).connect(target);
  source.start(shape.at, Math.random());
  source.stop(shape.at + shape.seconds);
}

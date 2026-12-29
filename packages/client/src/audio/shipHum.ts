import type { Mixer } from "./mixer";

/** All from 0 to 1. */
export interface HumLevels {
  /** The reactor, which is off at stations. */
  idle: number;
  thrust: number;
  /** How far a drive has spooled up, 0 when it does not. */
  spoolFtl: number;
  spoolWarp: number;
  ftl: number;
  warp: number;
  laser: number;
}

export const SILENCE: HumLevels = { idle: 0, thrust: 0, spoolFtl: 0, spoolWarp: 0, ftl: 0, warp: 0, laser: 0 };

/** Seconds in which the sounds follow the ship. */
const RESPONSE = 0.12;

/** The sounds that go on: engines, drives and the mining laser. They always run, mostly at no volume. */
export function createShipHum({ context, channels, noise }: Mixer): (levels: HumLevels) => void {
  const voice = () => {
    const node = new GainNode(context, { gain: 0 });
    node.connect(channels.effects);
    return node;
  };
  const filter = (type: BiquadFilterType, frequency: number, Q: number, target: AudioNode) => {
    const node = new BiquadFilterNode(context, { type, frequency, Q });
    node.connect(target);
    return node;
  };
  const oscillator = (type: OscillatorType, frequency: number, target: AudioNode) => {
    const node = new OscillatorNode(context, { type, frequency });
    node.connect(target);
    node.start();
    return node;
  };
  /** Moves a frequency up and down. */
  const wobble = (param: AudioParam, frequency: number, by: number) => {
    const depth = new GainNode(context, { gain: by });
    depth.connect(param);
    oscillator("sine", frequency, depth);
  };
  const air = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
  air.start();

  const engine = voice();
  const engineTone = filter("lowpass", 120, 0.8, engine);
  const engineNotes = [oscillator("sawtooth", 55, engineTone), oscillator("sawtooth", 55.6, engineTone)];
  const exhaust = voice();
  const exhaustTone = filter("lowpass", 200, 0.5, exhaust);
  air.connect(exhaustTone);

  const spool = voice();
  const spoolTone = filter("lowpass", 500, 3, spool);
  const spoolNotes = [oscillator("sawtooth", 60, spoolTone), oscillator("triangle", 120, spoolTone)];

  const rush = voice();
  const rushTone = filter("bandpass", 500, 0.6, rush);
  air.connect(rushTone);
  wobble(rushTone.frequency, 0.7, 180);
  const drive = voice();
  const driveTone = filter("lowpass", 420, 1, drive);
  for (const frequency of [73.4, 73.9, 110.3]) oscillator("sawtooth", frequency, driveTone);

  const laser = voice();
  const laserTone = filter("bandpass", 620, 1.2, laser);
  for (const frequency of [155, 156.3, 311]) oscillator("sawtooth", frequency, laserTone);
  // As fast as the beam pulses.
  wobble(laserTone.frequency, 1000 / 90 / (2 * Math.PI), 160);

  const follow = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, RESPONSE);
  return ({ idle, thrust, spoolFtl, spoolWarp, ftl, warp, laser: mining }) => {
    follow(engine.gain, idle * 0.04 + thrust * 0.07);
    follow(engineTone.frequency, 130 + thrust * 380);
    for (const [i, note] of engineNotes.entries()) follow(note.frequency, (55 + thrust * 32) * (1 + i * 0.011));
    follow(exhaust.gain, thrust * 0.11);
    follow(exhaustTone.frequency, 180 + thrust * 620);

    const spooled = Math.max(spoolFtl, spoolWarp);
    follow(spool.gain, spooled > 0 ? 0.03 + spooled * 0.12 : 0);
    // Keeps its pitch while it fades out.
    if (spooled > 0) {
      const base = spoolWarp > 0 ? 38 : 58;
      for (const [i, note] of spoolNotes.entries()) follow(note.frequency, base * (i + 1) * 2 ** (spooled * 2.3));
      follow(spoolTone.frequency, 300 + 1_900 * spooled ** 2);
    }

    follow(rush.gain, ftl * 0.22 + warp * 0.34);
    follow(rushTone.frequency, 450 + warp * 500);
    follow(drive.gain, ftl * 0.07 + warp * 0.13);
    follow(laser.gain, mining * 0.07);
  };
}

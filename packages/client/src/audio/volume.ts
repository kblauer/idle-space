import { create } from "zustand";

/** From 0 to 1, as shown on the sliders. */
export interface Volume {
  music: number;
  effects: number;
}

export type Channel = keyof Volume;

const DEFAULTS: Volume = { music: 0.5, effects: 0.6 };
const STORAGE_KEY = "idle-space.volume";

export const useVolume = create<Volume>()(load);

export function setVolume(channel: Channel, value: number): void {
  useVolume.setState({ [channel]: value });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useVolume.getState()));
  } catch {
    // Storage is full or blocked: the change lasts until the page is closed.
  }
}

function load(): Volume {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Record<Channel, unknown>> | null;
    const read = (channel: Channel) => {
      const value = stored?.[channel];
      return typeof value === "number" && value >= 0 && value <= 1 ? value : DEFAULTS[channel];
    };
    return { music: read("music"), effects: read("effects") };
  } catch {
    return DEFAULTS;
  }
}

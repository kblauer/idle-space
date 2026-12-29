import type { Block, Triple } from "../geometry";

export const HULL_COLOR = "#8b95a5";
export const PALE = "#b4bcc8";
export const DARK = "#3c4452";
export const STEEL = "#636d7d";
export const RED = "#ff5a4a";
export const GREEN = "#5aff8a";

/** The end of an engine, where its flame begins. All of them have eight sides. */
export interface Nozzle {
  at: Triple;
  /** Between two flat sides. */
  width: number;
}

/**
 * What a type of ship looks like, with its nose towards +z and its left towards +x. Its origin is `PAD_DROP` above the pad
 * that it stands on, and it must stay within the limits of its size in `PADS`.
 */
export interface ShipDesign {
  blocks(accent: string): Block[];
  lights: readonly Block[];
  nozzles: readonly Nozzle[];
  /** The textures repeat after this many metres. */
  tile: number;
  /** The squares of `ShipType.hull` in metres, and where the first row begins. */
  square: { x: number; z: number; front: number };
  /** Where modules on a hardpoint in this square are attached. */
  mount(column: number, row: number): Mount;
  /** How much larger modules look than on the smallest ship. */
  mountScale: number;
  /** How far away the camera is, relative to the smallest ship. */
  view: number;
  /** How quickly it turns, relative to the smallest ship. */
  agility: number;
}

export interface Mount {
  y: number;
  side: "above" | "below" | "alternating";
  /** Of the plate that they are attached to. */
  thickness?: number;
  /** Attached no further ahead than this. */
  front?: number;
}

/** Engine with a painted ring, cooling fins and a nozzle. `at` is the middle of the end of its nozzle. */
export function engine([x, y, z]: Triple, width: number, length: number, accent: string): Block[] {
  const part = (size: number, from: number, to: number) => ({
    size: [width * size, width * size, (to - from) * length] as const,
    at: [x, y, z + ((from + to) / 2) * length] as const,
    sides: 8,
  });
  return [
    // Gets wider towards its end.
    { ...part(1 / 1.2, 0, 0.13), color: DARK, surface: "smooth", rotate: [0, Math.PI, 0], taper: [1.2, 1.2] },
    { ...part(1.03, 0.13, 0.42), color: STEEL, surface: "ribbed", grain: 0.35 },
    { ...part(1.08, 0.42, 0.49), color: accent, surface: "smooth" },
    { ...part(1.05, 0.49, 1), color: HULL_COLOR, surface: "smooth", taper: [0.8, 0.75] },
  ];
}

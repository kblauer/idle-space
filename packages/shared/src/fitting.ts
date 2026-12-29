import type { Cargo } from "./items";
import { isModuleId, type ModuleEffects, type ModuleId, MODULES } from "./modules";
import type { ShipSize } from "./stationLayout";

/**
 * The squares of the starter ship from above, with its nose at the top: `#` is hull, `T` a hardpoint and `E` an engine
 * bay. Follows the outline of the model.
 */
export const HULL = [
  "......T......",
  ".....#T#.....",
  ".....###.....",
  ".....###.....",
  ".....###.....",
  "T..#######..T",
  "T..#######..T",
  "T..#######..T",
  "T###########T",
  "T###########T",
  "...#######...",
  "...#######...",
  "...EEE.EEE...",
  "...EEE.EEE...",
  "...EEE.EEE...",
] as const;
export const HULL_WIDTH = HULL[0].length;
export const HULL_HEIGHT = HULL.length;

/** Quarter turns clockwise. */
export type Turns = 0 | 1 | 2 | 3;

export interface FittedModule {
  module: ModuleId;
  /** The top left corner of its shape, after turning it. */
  x: number;
  y: number;
  turns: Turns;
}

export interface Square {
  x: number;
  y: number;
}

/** The squares of a shape, relative to its top left corner. */
export function shapeOf(module: ModuleId, turns: Turns): Square[] {
  let rows = MODULES[module].shape;
  for (let i = 0; i < turns; i++) {
    const upright = [...rows].reverse();
    rows = [...upright[0]!].map((_, x) => upright.map((row) => row[x]).join(""));
  }
  return rows.flatMap((row, y) => [...row].flatMap((square, x) => (square === "#" ? [{ x, y }] : [])));
}

export function squaresOf({ module, x, y, turns }: FittedModule): Square[] {
  return shapeOf(module, turns).map((square) => ({ x: x + square.x, y: y + square.y }));
}

/** Whether the hull has room for a module there, apart from other modules in the way. */
function suitsHull(fitted: FittedModule): boolean {
  const kinds = squaresOf(fitted).map(({ x, y }) => HULL[y]?.[x] ?? ".");
  switch (MODULES[fitted.module].slot) {
    case "engine":
      return kinds.every((kind) => kind === "E");
    case "mount":
      return kinds.every((kind) => kind === "#" || kind === "T") && kinds.includes("T");
    case "hull":
      return kinds.every((kind) => kind === "#");
  }
}

export function fits(fitting: readonly FittedModule[], added: FittedModule): boolean {
  if (!suitsHull(added)) return false;
  const taken = new Set(fitting.flatMap(squaresOf).map(({ x, y }) => `${x},${y}`));
  return squaresOf(added).every(({ x, y }) => !taken.has(`${x},${y}`));
}

/** Returns a fitting that is possible, or undefined. */
export function parseFitting(value: unknown): FittedModule[] | undefined {
  if (!Array.isArray(value) || value.length > HULL_WIDTH * HULL_HEIGHT) return undefined;
  const fitting: FittedModule[] = [];
  for (const entry of value as unknown[]) {
    const { module, x, y, turns } = (entry ?? {}) as Record<string, unknown>;
    if (!isModuleId(module) || !Number.isInteger(x) || !Number.isInteger(y)) return undefined;
    if (turns !== 0 && turns !== 1 && turns !== 2 && turns !== 3) return undefined;
    const fitted: FittedModule = { module, x: x as number, y: y as number, turns };
    if (!fits(fitting, fitted)) return undefined;
    fitting.push(fitted);
  }
  return fitting;
}

export function modulesIn(fitting: readonly FittedModule[]): Cargo {
  const modules: Cargo = {};
  for (const { module } of fitting) modules[module] = (modules[module] ?? 0) + 1;
  return modules;
}

/** What sits on the hardpoints: weapons and mining lasers. Everyone can see these on a ship. */
export function mountedModules(fitting: readonly FittedModule[]): FittedModule[] {
  return fitting.filter(({ module }) => MODULES[module].slot === "mount");
}

/** What decides where and how fast a ship can fly. */
export interface Drive {
  /** Which pads it can land on. */
  size: ShipSize;
  /** Top speed under normal engines, in metres per second. */
  speed: number;
  acceleration: number;
  /** How many times faster than the starter ship the FTL and warp drives spool and travel. */
  ftl: number;
}

export interface ShipStats extends Drive {
  /** How many units the ship can carry. */
  hold: number;
  /** Each cycle adds one unit to the hold. */
  miningCycleMs: number;
  shield: number;
  firepower: number;
}

// The ship without any modules. So far, there is only this small one.
export const BASE_DRIVE: Drive = { size: "small", speed: 400, acceleration: 40, ftl: 1 };
export const HOLD_SIZE = 100;
export const MINING_CYCLE_MS = 6_000;

export function statsOf(fitting: readonly FittedModule[]): ShipStats {
  const sum = (effect: keyof ModuleEffects) =>
    fitting.reduce((total, { module }) => total + (MODULES[module].effects[effect] ?? 0), 0);
  return {
    size: BASE_DRIVE.size,
    speed: BASE_DRIVE.speed + sum("speed"),
    acceleration: BASE_DRIVE.acceleration + sum("acceleration"),
    ftl: BASE_DRIVE.ftl + sum("ftl"),
    hold: HOLD_SIZE + sum("hold"),
    miningCycleMs: Math.round(MINING_CYCLE_MS / (1 + sum("mining"))),
    shield: sum("shield"),
    firepower: sum("firepower"),
  };
}

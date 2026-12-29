import type { Cargo } from "./items";
import { isModuleId, type ModuleEffects, type ModuleId, MODULES } from "./modules";
import { type ShipId, SHIPS } from "./ships";
import type { ShipSize } from "./stationLayout";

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
function suitsHull(ship: ShipId, fitted: FittedModule): boolean {
  const { hull } = SHIPS[ship];
  const kinds = squaresOf(fitted).map(({ x, y }) => hull[y]?.[x] ?? ".");
  switch (MODULES[fitted.module].slot) {
    case "engine":
      return kinds.every((kind) => kind === "E");
    case "mount":
      return kinds.every((kind) => kind === "#" || kind === "T") && kinds.includes("T");
    case "hull":
      return kinds.every((kind) => kind === "#");
  }
}

export function fits(ship: ShipId, fitting: readonly FittedModule[], added: FittedModule): boolean {
  if (!suitsHull(ship, added)) return false;
  const taken = new Set(fitting.flatMap(squaresOf).map(({ x, y }) => `${x},${y}`));
  return squaresOf(added).every(({ x, y }) => !taken.has(`${x},${y}`));
}

/** Returns a fitting that is possible in this ship, or undefined. */
export function parseFitting(ship: ShipId, value: unknown): FittedModule[] | undefined {
  if (!Array.isArray(value) || value.length > SHIPS[ship].hull.join("").length) return undefined;
  const fitting: FittedModule[] = [];
  for (const entry of value as unknown[]) {
    const { module, x, y, turns } = (entry ?? {}) as Record<string, unknown>;
    if (!isModuleId(module) || !Number.isInteger(x) || !Number.isInteger(y)) return undefined;
    if (turns !== 0 && turns !== 1 && turns !== 2 && turns !== 3) return undefined;
    const fitted: FittedModule = { module, x: x as number, y: y as number, turns };
    if (!fits(ship, fitting, fitted)) return undefined;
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

/** A ship with its modules. */
export interface Loadout {
  ship: ShipId;
  fitting: readonly FittedModule[];
}

/** What decides where and how fast a ship can fly. */
export interface Drive {
  /** Which pads it can land on. */
  size: ShipSize;
  /** Top speed under normal engines, in metres per second. */
  speed: number;
  acceleration: number;
  /** How many times faster than the smallest ship the FTL and warp drives spool and travel. */
  ftl: number;
}

export interface ShipStats extends Drive {
  /** How many units the ship can carry. */
  hold: number;
  /** Each cycle adds one unit to the hold. */
  miningCycleMs: number;
  shield: number;
  /** Damage that the hull takes when the shield is down. */
  integrity: number;
  /** How likely an ordinary shot misses the ship. Faster ships are harder to hit. */
  evasion: number;
  firepower: number;
}

const { size, speed, acceleration, ftl, hold } = SHIPS.wayfarer;
/** That of the smallest ship without any modules. */
export const BASE_DRIVE: Drive = { size, speed, acceleration, ftl };
export const HOLD_SIZE = hold;
export const MINING_CYCLE_MS = 6_000;

/** What a module adds to this ship. */
export function effectsIn(ship: ShipId, module: ModuleId): ModuleEffects {
  const { effects } = MODULES[module];
  const { thrust } = SHIPS[ship];
  if (!effects.speed || !effects.acceleration) return effects;
  const { speed, acceleration } = effects;
  return { ...effects, speed: Math.round(speed * thrust), acceleration: Math.round(acceleration * thrust * 10) / 10 };
}

export function statsOf({ ship, fitting }: Loadout): ShipStats {
  const type = SHIPS[ship];
  const effects = fitting.map(({ module }) => effectsIn(ship, module));
  const sum = (effect: keyof ModuleEffects) => effects.reduce((total, { [effect]: value = 0 }) => total + value, 0);
  const speed = type.speed + sum("speed");
  return {
    size: type.size,
    speed,
    // Without the errors of adding fractions.
    acceleration: Math.round((type.acceleration + sum("acceleration")) * 10) / 10,
    ftl: type.ftl + sum("ftl"),
    hold: type.hold + sum("hold"),
    miningCycleMs: Math.round(MINING_CYCLE_MS / (1 + sum("mining"))),
    shield: type.shield + sum("shield"),
    integrity: type.integrity,
    evasion: Math.min(0.5, speed / 1_600),
    firepower: type.guns + sum("firepower"),
  };
}

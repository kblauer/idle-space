import { type Rock, findRock } from "./asteroids";
import { MINERAL_IDS, type MineralId, MINERALS } from "./minerals";

/** How many units the starter ship can carry. */
export const HOLD_SIZE = 100;
/** Each cycle adds one unit to the hold. */
export const MINING_CYCLE_MS = 6_000;

/** Units per mineral. Minerals that are not aboard are missing. */
export type Cargo = Partial<Record<MineralId, number>>;

/** Like a flight, a pure function of time: it goes on while the pilot is offline. All times are server epoch ms. */
export interface MiningJob {
  rockId: string;
  /** In the future while the ship is still on its way to the rock. */
  startAt: number;
  /** When the hold is full. */
  endAt: number;
}

/** What a pilot owns. Only the pilot gets to see it. */
export interface Assets {
  credits: number;
  /** Without what the current job has mined. See `cargoAt`. */
  cargo: Cargo;
  mining: MiningJob | null;
}

export function unitsIn(cargo: Cargo): number {
  return MINERAL_IDS.reduce((sum, id) => sum + (cargo[id] ?? 0), 0);
}

/** The value of all of it at a station. */
export function valueOf(cargo: Cargo): number {
  return MINERAL_IDS.reduce((sum, id) => sum + (cargo[id] ?? 0) * MINERALS[id].price, 0);
}

export function minedUnits({ startAt, endAt }: MiningJob, now: number): number {
  return Math.max(0, Math.floor((Math.min(now, endAt) - startAt) / MINING_CYCLE_MS));
}

export function isMining(job: MiningJob | null, now: number): job is MiningJob {
  return !!job && now >= job.startAt && now < job.endAt;
}

/** What is in the hold now. */
export function cargoAt({ cargo, mining }: Assets, now: number): Cargo {
  const units = mining ? minedUnits(mining, now) : 0;
  const mineral = findRock(mining?.rockId)?.mineral;
  return units > 0 && mineral ? { ...cargo, [mineral]: (cargo[mineral] ?? 0) + units } : cargo;
}

/** Ends the current job and keeps what it has mined. */
export function stopMining(assets: Assets, now: number): Assets {
  return { ...assets, cargo: cargoAt(assets, now), mining: null };
}

/** Null when the hold is full, or when this rock is already being mined. */
export function startMining(assets: Assets, rock: Rock, startAt: number, now: number): Assets | null {
  const { mining } = assets;
  if (mining?.rockId === rock.id && now < mining.endAt) return null;
  const stopped = stopMining(assets, now);
  const space = HOLD_SIZE - unitsIn(stopped.cargo);
  if (space <= 0) return null;
  return { ...stopped, mining: { rockId: rock.id, startAt, endAt: startAt + space * MINING_CYCLE_MS } };
}

/** Null when the hold does not contain all of it. */
export function sellCargo(assets: Assets, sold: Cargo, now: number): Assets | null {
  const stopped = stopMining(assets, now);
  const cargo: Cargo = {};
  for (const id of MINERAL_IDS) {
    const left = (stopped.cargo[id] ?? 0) - (sold[id] ?? 0);
    if (left < 0) return null;
    if (left > 0) cargo[id] = left;
  }
  return { credits: stopped.credits + valueOf(sold), cargo, mining: null };
}

/** Returns what to sell, or undefined for anything malformed or empty. */
export function parseCargo(value: unknown): Cargo | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const cargo: Cargo = {};
  for (const id of MINERAL_IDS) {
    const units = (value as Record<string, unknown>)[id];
    if (units === undefined || units === 0) continue;
    if (!Number.isSafeInteger(units) || (units as number) < 0) return undefined;
    cargo[id] = units as number;
  }
  return unitsIn(cargo) > 0 ? cargo : undefined;
}

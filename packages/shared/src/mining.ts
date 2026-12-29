import { type Rock, findRock } from "./asteroids";
import { type ContractBook, freightIn } from "./contracts";
import { type Loadout, MINING_CYCLE_MS, statsOf } from "./fitting";
import { type Cargo, takeCargo, unitsIn, valueOf } from "./items";
import type { Holdings } from "./station";

/** Like a flight, a pure function of time: it goes on while the pilot is offline. All times are server epoch ms. */
export interface MiningJob {
  rockId: string;
  /** In the future while the ship is still on its way to the rock. */
  startAt: number;
  /** When the hold is full. */
  endAt: number;
  /** Missing in jobs from before ships could be upgraded. */
  cycleMs?: number;
}

/** What a pilot owns. Only the pilot gets to see it. */
export interface Assets extends Loadout {
  credits: number;
  /** Without what the current job has mined. See `cargoAt`. */
  cargo: Cargo;
  mining: MiningJob | null;
  /** By station id. Stations where the pilot owns nothing are missing. */
  stations: Readonly<Record<string, Holdings>>;
  contracts: ContractBook;
}

export const NO_ASSETS: Assets = {
  credits: 0,
  cargo: {},
  mining: null,
  ship: "wayfarer",
  fitting: [],
  stations: {},
  contracts: { active: [], taken: [], battle: null, repairedAt: 0 },
};

/** With a fraction for the cycle that has begun. */
export function miningCycles({ startAt, endAt, cycleMs = MINING_CYCLE_MS }: MiningJob, now: number): number {
  return Math.max(0, (Math.min(now, endAt) - startAt) / cycleMs);
}

export function isMining(job: MiningJob | null, now: number): job is MiningJob {
  return !!job && now >= job.startAt && now < job.endAt;
}

/** What is in the hold now. */
export function cargoAt({ cargo, mining }: Assets, now: number): Cargo {
  const units = mining ? Math.floor(miningCycles(mining, now)) : 0;
  const mineral = findRock(mining?.rockId)?.mineral;
  return units > 0 && mineral ? { ...cargo, [mineral]: (cargo[mineral] ?? 0) + units } : cargo;
}

/** Ends the current job and keeps what it has mined. */
export function stopMining(assets: Assets, now: number): Assets {
  return { ...assets, cargo: cargoAt(assets, now), mining: null };
}

/** Takes something out of the hold without a pause in mining. Null when the hold does not contain all of it. */
export function takeWhileMining(assets: Assets, taken: Cargo, now: number): Assets | null {
  const stopped = stopMining(assets, now);
  const cargo = takeCargo(stopped.cargo, taken);
  if (!cargo) return null;
  const { mining } = assets;
  if (!mining || now >= mining.endAt) return { ...stopped, cargo };
  const { cycleMs = MINING_CYCLE_MS } = mining;
  // The units so far are in the hold now. The cycle that has begun goes on, and there is room for more.
  const startAt = mining.startAt + Math.floor(miningCycles(mining, now)) * cycleMs;
  return { ...stopped, cargo, mining: { ...mining, startAt, endAt: mining.endAt + unitsIn(taken) * cycleMs } };
}

/** Null when the hold is full, or when this rock is already being mined. */
export function startMining(assets: Assets, rock: Rock, startAt: number, now: number): Assets | null {
  const { mining } = assets;
  if (mining?.rockId === rock.id && now < mining.endAt) return null;
  const stopped = stopMining(assets, now);
  const { hold, miningCycleMs: cycleMs } = statsOf(assets);
  const space = hold - unitsIn(stopped.cargo) - freightIn(assets);
  if (space <= 0) return null;
  return { ...stopped, mining: { rockId: rock.id, startAt, endAt: startAt + space * cycleMs, cycleMs } };
}

/** Null when the hold does not contain all of it. */
export function sellCargo(assets: Assets, sold: Cargo, now: number): Assets | null {
  const stopped = stopMining(assets, now);
  const cargo = takeCargo(stopped.cargo, sold);
  return cargo && { ...stopped, credits: stopped.credits + valueOf(sold), cargo };
}

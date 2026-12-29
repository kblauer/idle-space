import { findRock, type Rock, rockReach } from "./asteroids";
import { MINING_CYCLE_MS } from "./fitting";
import type { Cargo, Recipe } from "./items";
import { add, distance, normalize, scale, sub, type Vec3 } from "./vec";

/** Fired from the hold at an asteroid. It stays there, and what it mines goes to the storage of a station. */
interface AutoMiner {
  name: string;
  color: string;
  /** Its speed, as a fraction of the mining laser of a ship without modules. */
  efficiency: number;
  recipe: Recipe;
}

export const MINER_IDS = ["autoMiner1", "autoMiner2", "autoMiner3"] as const;
export type MinerId = (typeof MINER_IDS)[number];

/** The first one needs nothing but silicon and a cheap machine, so that new pilots can start with it. */
export const AUTO_MINERS: Readonly<Record<MinerId, AutoMiner>> = {
  autoMiner1: {
    name: "Auto-miner Mk I",
    color: "#8c9bb8",
    efficiency: 0.2,
    recipe: { machine: "assembler", seconds: 80, inputs: { silicon: 8 }, output: 1 },
  },
  autoMiner2: {
    name: "Auto-miner Mk II",
    color: "#e0b050",
    efficiency: 0.5,
    recipe: { machine: "shipyard", seconds: 80, inputs: { autoMiner1: 1, motor: 4, frame: 2 }, output: 1 },
  },
  autoMiner3: {
    name: "Auto-miner Mk III",
    color: "#e8668a",
    efficiency: 1,
    recipe: { machine: "shipyard", seconds: 160, inputs: { autoMiner2: 1, emitter: 2, processor: 2 }, output: 1 },
  },
};

/** How many each pilot can have at work, at all stations together. */
export const MINER_LIMIT = 10;
/** In metres per second, from the ship to the asteroid. */
const MINER_SPEED = 250;
/** Between a working miner and the highest bumps of its asteroid. */
const MINER_GAP = 15;

/** A pure function of time, like flights. All times are server epoch ms. */
export interface DeployedMiner {
  /** Unique at its station. */
  id: number;
  miner: MinerId;
  rockId: string;
  /** Where the ship fires it. */
  from: Vec3;
  /** In the future while the ship is still on its way to the asteroid. */
  launchAt: number;
  /** When it reaches the asteroid. */
  startAt: number;
}

export function isMinerId(id: unknown): id is MinerId {
  return typeof id === "string" && Object.hasOwn(AUTO_MINERS, id);
}

/** In units per minute. */
export function minerRate(miner: MinerId): number {
  return (60_000 / MINING_CYCLE_MS) * AUTO_MINERS[miner].efficiency;
}

/** What miners send to their station at that time, in units per minute. */
export function minerIncome(miners: readonly DeployedMiner[], now: number): Cargo {
  const income: Cargo = {};
  for (const { miner, rockId, startAt } of miners) {
    const mineral = now >= startAt && findRock(rockId)?.mineral;
    if (mineral) income[mineral] = (income[mineral] ?? 0) + minerRate(miner);
  }
  return income;
}

/** Miners work above the side of the asteroid that they come from. */
function workplaceOf(rock: Rock, from: Vec3): Vec3 {
  return add(rock.position, scale(normalize(sub(from, rock.position)), rockReach(rock) + MINER_GAP));
}

export function minerTravelMs(rock: Rock, from: Vec3): number {
  return Math.round((distance(from, workplaceOf(rock, from)) / MINER_SPEED) * 1000);
}

/** Null before it is fired. */
export function minerPosition({ rockId, from, launchAt, startAt }: DeployedMiner, now: number): Vec3 | null {
  const rock = findRock(rockId);
  if (!rock || now < launchAt) return null;
  const progress = startAt > launchAt ? Math.min(1, (now - launchAt) / (startAt - launchAt)) : 1;
  return add(from, scale(sub(workplaceOf(rock, from), from), progress));
}

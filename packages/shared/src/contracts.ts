import { type Battle, battleAt, fighterOf } from "./battle";
import { type EnemyId, ENEMIES } from "./enemies";
import { statsOf } from "./fitting";
import { canDock, type Flight, planPatrol } from "./flight";
import { unitsIn } from "./items";
import { leaveWork } from "./launch";
import { type Assets, cargoAt } from "./mining";
import { createRandom, hash } from "./random";
import type { StationSize } from "./stationLayout";
import { AU, findPlace, findSystem, type Station, SYSTEMS } from "./universe";
import { distance, length, type Vec3 } from "./vec";

interface ContractBase {
  id: string;
  /** The station that offers it. */
  stationId: string;
  /** In credits. */
  reward: number;
}

/** Brings sealed freight to another station. It takes up room in the hold, but cannot be sold. */
export interface HaulContract extends ContractBase {
  kind: "haul";
  goods: string;
  units: number;
  destinationId: string;
}

/** Destroys all enemies at a place in the system of the station, and reports back there. */
export interface HuntContract extends ContractBase {
  kind: "hunt";
  /** From 1 to `THREATS.length`. */
  threat: number;
  waves: readonly (readonly EnemyId[])[];
  site: Vec3;
  /** Whether all enemies are gone. */
  cleared?: boolean;
}

export type Contract = HaulContract | HuntContract;

/** Everything about contracts that a pilot has. */
export interface ContractBook {
  active: readonly Contract[];
  /** Ids of offers that the pilot accepted and that may still be listed. */
  taken: readonly string[];
  battle: Battle | null;
  /** When the ship can fight again after a battle that it did not win. Server epoch ms. */
  repairedAt: number;
}

/** How many a pilot can have at once. */
export const CONTRACT_LIMIT = 5;
/** Stations replace all their offers this often. */
export const OFFER_PERIOD_MS = 20 * 60_000;
export const REPAIR_MS = 60_000;
/** Before a fight at a site where the ship already is. */
const PREPARE_MS = 3_000;

interface Threat {
  name: string;
  /** The bounties of all enemies together, roughly. */
  strength: number;
  waves: readonly [min: number, max: number];
  /** From the weakest to the strongest. */
  enemies: readonly EnemyId[];
}

export const THREATS: readonly Threat[] = [
  { name: "Minimal", strength: 260, waves: [2, 3], enemies: ["gnat"] },
  { name: "Low", strength: 560, waves: [2, 4], enemies: ["gnat", "talon"] },
  { name: "Moderate", strength: 1_700, waves: [2, 4], enemies: ["gnat", "talon", "mantis"] },
  { name: "Serious", strength: 3_800, waves: [3, 5], enemies: ["talon", "mantis"] },
  { name: "High", strength: 8_000, waves: [3, 5], enemies: ["talon", "mantis", "reaper"] },
  { name: "Severe", strength: 16_000, waves: [3, 5], enemies: ["mantis", "reaper"] },
  { name: "Extreme", strength: 32_000, waves: [3, 6], enemies: ["mantis", "reaper", "leviathan"] },
  { name: "Apocalyptic", strength: 64_000, waves: [4, 6], enemies: ["reaper", "leviathan"] },
];
/** More enemies at once would cover each other. */
const LARGEST_WAVE = 9;

const GOODS = [
  "Medical supplies", "Seed stock", "Machine parts", "Coolant", "Mail", "Survey records", "Rations", "Reactor shielding",
  "Lab equipment", "Water ice", "Textiles", "Hull plates", "Antiques", "Embryos", "Data cores", "Luxury goods",
] as const;

/** Units of freight, from what fits almost anywhere to what only large freighters can carry. */
const LOADS: readonly (readonly [min: number, max: number])[] = [
  [4, 10],
  [20, 60],
  [80, 200],
  [250, 600],
  [700, 1_400],
];

/** How many offers of each kind there are. The first of each kind is one that any ship can do. */
const OFFERS: Readonly<Record<StationSize, { hauls: number; hunts: number }>> = {
  small: { hauls: 3, hunts: 3 },
  medium: { hauls: 4, hunts: 4 },
  large: { hauls: 5, hunts: 5 },
};

/** In light years. Most freight goes no further. */
const NEARBY = 14;

const STATIONS: readonly Station[] = SYSTEMS.flatMap(({ places }) => places.filter((place) => place.kind === "station"));

/** Zero within a system. */
export function lightYearsBetween(a: Station, b: Station): number {
  return distance(findSystem(a.systemId)!.galaxyPosition, findSystem(b.systemId)!.galaxyPosition);
}

const periodAt = (now: number) => Math.floor(now / OFFER_PERIOD_MS);

/** When all stations change their offers. */
export function nextOffersAt(now: number): number {
  return (periodAt(now) + 1) * OFFER_PERIOD_MS;
}

const known = new Map<string, { period: number; offers: readonly Contract[] }>();

/** Seeded with the station and the time, so that they are the same on the server and on every client. */
export function offersAt(station: Station, now: number): readonly Contract[] {
  const period = periodAt(now);
  let current = known.get(station.id);
  if (current?.period !== period) known.set(station.id, (current = { period, offers: createOffers(station, period) }));
  return current.offers;
}

function createOffers(station: Station, period: number): Contract[] {
  const { hauls, hunts } = OFFERS[station.size];
  const idOf = (kind: Contract["kind"], i: number) => `${period}:${station.id}:${kind}:${i}`;
  return [
    ...Array.from({ length: hunts }, (_, i) => createHunt(station, idOf("hunt", i), i, hunts)),
    ...Array.from({ length: hauls }, (_, i) => createHaul(station, idOf("haul", i), i)),
  ];
}

/** To two digits, as people would agree on it. */
function roundCredits(credits: number): number {
  const step = 10 ** Math.max(1, Math.floor(Math.log10(credits)) - 1);
  return Math.round(credits / step) * step;
}

function createHaul(station: Station, id: string, index: number): HaulContract {
  const random = createRandom(hash(id));
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  // One that fits anywhere, one for small ships, and then anything.
  const load = index === 0 ? 0 : 1 + Math.floor(random() * (index === 1 ? 2 : LOADS.length - 1));
  // Large loads go to where large ships can land. So does the smallest, because anyone may take it.
  const size = load === 0 || load === 4 ? "large" : load === 3 ? "medium" : "small";
  const candidates = STATIONS.filter((other) => other !== station && canDock(other, size));
  const near = candidates.filter((other) => lightYearsBetween(station, other) < NEARBY);
  const local = near.filter(({ systemId }) => systemId === station.systemId);
  const roll = random();
  const [min, max] = LOADS[load]!;
  const units = Math.round(min + (max - min) * random());
  const destination = pick(roll < 0.25 && local.length > 0 ? local : roll < 0.8 && near.length > 0 ? near : candidates);
  return {
    kind: "haul",
    id,
    stationId: station.id,
    goods: pick(GOODS),
    units,
    destinationId: destination.id,
    reward: haulReward(station, destination, units),
  };
}

/** Grows with the freight and the distance. */
export function haulReward(from: Station, to: Station, units: number): number {
  const lightYears = lightYearsBetween(from, to);
  // Trips to other systems always pay more than those within one.
  const away = lightYears > 0 ? 3 + lightYears : Math.min(3, distance(from.position, to.position) / AU / 5);
  return roundCredits((60 + units * 1.6) * (1 + away * 0.12));
}

function createHunt(station: Station, id: string, index: number, count: number): HuntContract {
  const random = createRandom(hash(id));
  // One that any ship can win, one for lightly armed ships, and then up to those that hardly any can win.
  const level = 3 + Math.floor(((index - 2 + random()) / (count - 2)) * (THREATS.length - 2));
  const threat = index === 0 ? 1 : index === 1 ? 2 + Math.floor(random() * 2) : level;
  const waves = createWaves(THREATS[threat - 1]!, random);
  const bounty = waves.flat().reduce((sum, enemy) => sum + ENEMIES[enemy].bounty, 0);
  return {
    kind: "hunt",
    id,
    stationId: station.id,
    threat,
    waves,
    site: createSite(station, random),
    reward: roundCredits(bounty),
  };
}

/** Each wave is a little stronger than the one before. */
function createWaves({ strength, waves: [min, max], enemies }: Threat, random: () => number): EnemyId[][] {
  const count = min + Math.floor(random() * (max - min + 1));
  const shares = Array.from({ length: count }, (_, i) => 1 + (i / count) * 0.8);
  const total = shares.reduce((a, b) => a + b, 0);
  return shares.map((share) => {
    let left = (strength * share) / total;
    const wave: EnemyId[] = [];
    for (const enemy of enemies.toReversed()) {
      const { bounty } = ENEMIES[enemy];
      const room = LARGEST_WAVE - wave.length;
      const most = Math.floor(left / bounty);
      // Strong ones may leave something for company. The weakest fill up what is left.
      const chosen = enemy === enemies[0] ? Math.round(left / bounty) : Math.round(most * (0.5 + 0.5 * random()));
      for (let i = 0; i < Math.min(room, chosen); i++) wave.push(enemy);
      left -= chosen * bounty;
    }
    return wave.length > 0 ? wave : [enemies[0]!];
  });
}

/** Somewhere between the planets, far away from everything. */
function createSite({ systemId }: Station, random: () => number): Vec3 {
  const { places } = findSystem(systemId)!;
  const orbits = places.filter(({ kind }) => kind === "planet").map(({ position }) => length(position));
  const [min, max] = [Math.min(...orbits), Math.max(...orbits)];
  for (;;) {
    const orbit = min * (max / min) ** random();
    const angle = random() * 2 * Math.PI;
    const site = {
      x: Math.round(Math.cos(angle) * orbit),
      y: Math.round((random() - 0.5) * 0.02 * orbit),
      z: Math.round(Math.sin(angle) * orbit),
    };
    if (places.every(({ position, radius }) => distance(position, site) > 0.03 * AU + radius * 3)) return site;
  }
}

/** Units in the hold that belong to contracts. */
export function freightIn({ contracts }: Assets): number {
  return contracts.active.reduce((sum, contract) => sum + (contract.kind === "haul" ? contract.units : 0), 0);
}

/** Free units in the hold. */
export function holdSpace(assets: Assets, now: number): number {
  return statsOf(assets).hold - unitsIn(cargoAt(assets, now)) - freightIn(assets);
}

function findContract({ contracts }: Assets, id: unknown): Contract | undefined {
  return contracts.active.find((contract) => contract.id === id);
}

/** Why a pilot cannot accept an offer, or null when they can. */
export function obstacleTo(assets: Assets, offer: Contract, now: number): string | null {
  const { active, taken } = assets.contracts;
  if (taken.includes(offer.id)) return "Already accepted";
  if (active.length >= CONTRACT_LIMIT) return `You can have ${CONTRACT_LIMIT} at once`;
  if (offer.kind === "hunt") return null;
  const destination = findPlace(offer.destinationId);
  if (destination?.kind !== "station" || !canDock(destination, statsOf(assets).size)) return "Pads there are too small";
  const missing = offer.units - holdSpace(assets, now);
  return missing > 0 ? `Needs ${missing} more free cargo space` : null;
}

/** Null when the station does not offer it now, or the pilot cannot take it. */
export function acceptContract(assets: Assets, station: Station, id: unknown, now: number): Assets | null {
  const offer = offersAt(station, now).find((contract) => contract.id === id);
  if (!offer || obstacleTo(assets, offer, now)) return null;
  const { contracts } = assets;
  // Older offers are never listed again.
  const taken = contracts.taken.filter((other) => other.startsWith(`${periodAt(now)}:`));
  return {
    ...assets,
    contracts: { ...contracts, active: [...contracts.active, offer], taken: [...taken, offer.id] },
  };
}

/** Where a contract is paid. */
export function payingStation(contract: Contract): Station {
  return findPlace(contract.kind === "haul" ? contract.destinationId : contract.stationId) as Station;
}

/** Null when the contract is not finished, or paid somewhere else. */
export function turnInContract(assets: Assets, station: Station, id: unknown): Assets | null {
  const contract = findContract(assets, id);
  if (!contract || (contract.kind === "hunt" && !contract.cleared)) return null;
  if (payingStation(contract) !== station) return null;
  return { ...without(assets, contract), credits: assets.credits + contract.reward };
}

function without(assets: Assets, contract: Contract): Assets {
  const active = assets.contracts.active.filter((other) => other !== contract);
  return { ...assets, contracts: { ...assets.contracts, active } };
}

/** Freight is thrown away. Null while the ship is at the site of the contract or on its way there. */
export function abandonContract(assets: Assets, id: unknown): Assets | null {
  const contract = findContract(assets, id);
  return contract && assets.contracts.battle?.contractId !== id ? without(assets, contract) : null;
}

/** Records how the battle went when the ship leaves. Leaving too early is a defeat. Returns the same assets without one. */
export function endBattle(assets: Assets, now: number): Assets {
  const { battle, active, ...rest } = assets.contracts;
  if (!battle) return assets;
  const ended: ContractBook = { ...rest, active, battle: null };
  if (now >= battle.startAt) {
    const { result, overAt } = battleAt(battle, now);
    if (result !== "won") ended.repairedAt = Math.min(now, overAt) + REPAIR_MS;
    else ended.active = active.map((contract) => (contract.id === battle.contractId ? { ...contract, cleared: true } : contract));
  }
  return { ...assets, contracts: ended };
}

/** Flies to the enemies of a contract and fights them on arrival. Null when that is not possible. */
export function engageEnemies(
  assets: Assets,
  flight: Flight,
  shipId: string,
  contractId: unknown,
  now: number,
): { flight: Flight; assets: Assets } | null {
  const { battle } = assets.contracts;
  // Already on the way there, or in the middle of it.
  if (battle && battle.contractId === contractId && !battleAt(battle, now).result) return null;
  const ready = leaveWork(assets, now);
  const contract = findContract(ready, contractId);
  if (contract?.kind !== "hunt" || contract.cleared) return null;
  const { systemId } = findPlace(contract.stationId)!;
  const plan = planPatrol(flight, shipId, systemId, contract.site, now, statsOf(assets));
  if (!plan) return null;
  const next: Battle = {
    contractId: contract.id,
    waves: contract.waves,
    startAt: Math.max(plan.startAt, now + PREPARE_MS, ready.contracts.repairedAt),
    fighter: fighterOf(ready),
    commands: [],
  };
  return { flight: plan.flight, assets: { ...ready, contracts: { ...ready.contracts, battle: next } } };
}

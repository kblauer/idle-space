import { type DeployedMiner, minerIncome } from "./autoMiners";
import { freightIn } from "./contracts";
import { FACTORY_LIMITS, type Factory, factoryPrice, layoutPrice, type Part } from "./factory";
import { type FittedModule, modulesIn, statsOf } from "./fitting";
import { canDock } from "./flight";
import { itemsHandled, solveFlow, type StationFlow } from "./flow";
import { addCargo, type Cargo, ITEM_IDS, type ItemId, takeCargo, TOLERANCE, unitsIn, valueOf } from "./items";
import { type Assets, stopMining } from "./mining";
import { type ShipId, SHIPS } from "./ships";
import type { Station } from "./universe";

/** What a pilot owns at one station. */
export interface Holdings {
  /** At the time `since`, with fractions of what is being made. See `storageAt`. */
  storage: Cargo;
  factories: readonly Factory[];
  /** Send what they mine to the storage. Missing if there never were any. */
  miners?: readonly DeployedMiner[];
  /** Server epoch ms. */
  since: number;
}

const NOTHING: Holdings = { storage: {}, factories: [], since: 0 };
/** The storage can run out of each item once, and rarely more often. Each miner that starts adds a phase. */
const MAX_PHASES = 10 * ITEM_IDS.length;

export function holdingsOf(assets: Assets, stationId: string): Holdings {
  return assets.stations[stationId] ?? NOTHING;
}

/**
 * What is in the storage now. Factories and miners work at steady rates until the storage runs out of something or
 * another miner starts, so any time offline takes only a few steps.
 */
export function storageAt({ storage, factories, miners = [], since }: Holdings, now: number): Cargo {
  const total = (now - since) / 60_000;
  if ((factories.length === 0 && miners.length === 0) || !(total > 0)) return storage;
  const current = { ...storage };
  /** In minutes since `since`, in order. The last one is now. */
  const starts = miners.map(({ startAt }) => (startAt - since) / 60_000).filter((start) => start > 0 && start < total);
  const ends = [...starts.sort((a, b) => a - b), total];
  let passed = 0;
  for (let phase = 0; phase < MAX_PHASES + miners.length && passed < total; phase++) {
    const end = ends.find((candidate) => candidate > passed)!;
    // In the middle, because the exact start of a miner may be lost to rounding.
    const income = minerIncome(miners, since + ((passed + end) / 2) * 60_000);
    const { net } = flowWith(factories, current, income);
    const changes = ITEM_IDS.filter((id) => net[id]);
    let duration = end - passed;
    for (const id of changes) if (net[id]! < 0) duration = Math.min(duration, current[id]! / -net[id]!);
    for (const id of changes) {
      const units = (current[id] ?? 0) + net[id]! * duration;
      if (units > TOLERANCE || net[id]! > 0) current[id] = units;
      else delete current[id];
    }
    passed = duration < end - passed ? passed + duration : end;
  }
  return current;
}

/** At which rates the factories work while this is in the storage. `income` is what miners send, per minute. */
export function flowWith(factories: readonly Factory[], storage: Cargo, income: Cargo = {}): StationFlow {
  return solveFlow(factories, (id) => !((storage[id] ?? 0) > TOLERANCE), income);
}

/** Changes what a pilot owns at a station, after everything that was made there until now. */
export function updateHoldings(assets: Assets, stationId: string, now: number, change: Partial<Holdings>): Assets {
  const holdings = holdingsOf(assets, stationId);
  const next = { ...holdings, storage: change.storage ?? storageAt(holdings, now), ...change, since: now };
  return { ...assets, stations: { ...assets.stations, [stationId]: { ...next, storage: withoutStuck(next) } } };
}

/**
 * The storage without the fractions of items that no factory makes or uses any more, and that no miner sends: nothing
 * would ever finish them.
 */
function withoutStuck({ storage, factories, miners = [] }: Holdings): Cargo {
  const whole = (id: ItemId) => Math.floor((storage[id] ?? 0) + TOLERANCE);
  const started = ITEM_IDS.filter((id) => (storage[id] ?? 0) - whole(id) > TOLERANCE);
  if (started.length === 0) return storage;
  const handled = itemsHandled(factories);
  const mined = minerIncome(miners, Infinity);
  const rest = { ...storage };
  for (const id of started) {
    if (handled.has(id) || mined[id]) continue;
    if (whole(id) > 0) rest[id] = whole(id);
    else delete rest[id];
  }
  return rest;
}

/** Switches a factory on or off. Null when it does not exist or is already like that. */
export function switchFactory(assets: Assets, stationId: string, index: number, on: boolean, now: number): Assets | null {
  const { factories } = holdingsOf(assets, stationId);
  const factory = factories[index];
  if (!factory || on === !factory.off) return null;
  const { layout } = factory;
  return updateHoldings(assets, stationId, now, { factories: factories.with(index, on ? { layout } : { layout, off: true }) });
}

/** Null when the station has no room for another one, or the pilot not enough credits. */
export function buyFactory(assets: Assets, station: Station, now: number): Assets | null {
  const { factories } = holdingsOf(assets, station.id);
  const credits = assets.credits - factoryPrice(factories.length);
  if (factories.length >= FACTORY_LIMITS[station.size] || credits < 0) return null;
  return updateHoldings({ ...assets, credits }, station.id, now, { factories: [...factories, { layout: [] }] });
}

/** Rebuilds a factory. Null when it does not exist or the pilot cannot pay for the additional machines. */
export function designFactory(
  assets: Assets,
  stationId: string,
  index: number,
  layout: readonly Part[],
  now: number,
): Assets | null {
  const { factories } = holdingsOf(assets, stationId);
  const factory = factories[index];
  if (!factory) return null;
  const credits = assets.credits + layoutPrice(factory.layout) - layoutPrice(layout);
  if (credits < 0) return null;
  const rebuilt = factories.with(index, { ...factory, layout });
  return updateHoldings({ ...assets, credits }, stationId, now, { factories: rebuilt });
}

/** Moves cargo from the hold into the storage. Null when the hold does not contain all of it. */
export function storeCargo(assets: Assets, stationId: string, moved: Cargo, now: number): Assets | null {
  const stopped = stopMining(assets, now);
  const cargo = takeCargo(stopped.cargo, moved);
  if (!cargo) return null;
  const storage = addCargo(storageAt(holdingsOf(assets, stationId), now), moved);
  return updateHoldings({ ...stopped, cargo }, stationId, now, { storage });
}

/** Moves items from the storage into the hold. Null when they are not there or do not fit. */
export function loadCargo(assets: Assets, stationId: string, moved: Cargo, now: number): Assets | null {
  const stopped = stopMining(assets, now);
  const storage = takeCargo(storageAt(holdingsOf(assets, stationId), now), moved);
  const cargo = addCargo(stopped.cargo, moved);
  if (!storage || unitsIn(cargo) + freightIn(assets) > statsOf(assets).hold) return null;
  return updateHoldings({ ...stopped, cargo }, stationId, now, { storage });
}

/** Sells straight from the storage. Null when it does not contain all of it. */
export function sellStored(assets: Assets, stationId: string, sold: Cargo, now: number): Assets | null {
  const storage = takeCargo(storageAt(holdingsOf(assets, stationId), now), sold);
  if (!storage) return null;
  return updateHoldings({ ...assets, credits: assets.credits + valueOf(sold) }, stationId, now, { storage });
}

/**
 * Replaces all modules of the ship. They come from the station's storage and go back there. Null when a module is
 * missing, or when the cargo would no longer fit.
 */
export function refitShip(
  assets: Assets,
  stationId: string,
  fitting: readonly FittedModule[],
  now: number,
): Assets | null {
  const stopped = stopMining(assets, now);
  const available = addCargo(storageAt(holdingsOf(assets, stationId), now), modulesIn(assets.fitting));
  const storage = takeCargo(available, modulesIn(fitting));
  if (!storage || unitsIn(stopped.cargo) + freightIn(assets) > statsOf({ ...stopped, fitting }).hold) return null;
  return updateHoldings({ ...stopped, fitting }, stationId, now, { storage });
}

/**
 * Trades the ship in for another one. Its modules go into the station's storage. Null when it is the same ship, when it
 * would not fit on any pad here or not hold the cargo, or when the pilot cannot pay the difference.
 */
export function tradeShip(assets: Assets, station: Station, ship: ShipId, now: number): Assets | null {
  const stopped = stopMining(assets, now);
  const credits = assets.credits + SHIPS[assets.ship].price - SHIPS[ship].price;
  if (ship === assets.ship || credits < 0 || !canDock(station, SHIPS[ship].size)) return null;
  if (unitsIn(stopped.cargo) + freightIn(assets) > SHIPS[ship].hold) return null;
  const storage = addCargo(storageAt(holdingsOf(assets, station.id), now), modulesIn(assets.fitting));
  return updateHoldings({ ...stopped, credits, ship, fitting: [] }, station.id, now, { storage });
}

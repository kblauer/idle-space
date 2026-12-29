import { findRock } from "./asteroids";
import { type DeployedMiner, isMinerId, MINER_LIMIT, type MinerId, minerTravelMs } from "./autoMiners";
import { endBattle } from "./contracts";
import { statsOf } from "./fitting";
import { type Flight, planMining, sampleFlight } from "./flight";
import { addCargo } from "./items";
import { type Assets, stopMining, takeWhileMining } from "./mining";
import { holdingsOf, storageAt, updateHoldings } from "./station";
import { findPlace } from "./universe";

export interface FireOrder {
  miner: MinerId;
  rockId: string;
  /** Receives what is mined. In the same system as the asteroid. */
  stationId: string;
}

/** Returns an order for an asteroid and a station in the same system, or undefined. */
export function parseFireOrder(value: unknown): FireOrder | undefined {
  const { miner, rockId, stationId } = (value ?? {}) as Record<string, unknown>;
  const rock = findRock(rockId);
  const station = findPlace(stationId);
  if (!isMinerId(miner) || !rock || station?.kind !== "station" || station.systemId !== rock.systemId) return undefined;
  return { miner, rockId: rock.id, stationId: station.id };
}

export function deployedMiners(assets: Assets): DeployedMiner[] {
  return Object.values(assets.stations).flatMap(({ miners = [] }) => miners);
}

/** The miner that the ship will fire when it arrives. */
export function pendingLaunch(assets: Assets, now: number): DeployedMiner | undefined {
  return deployedMiners(assets).find(({ launchAt }) => now < launchAt);
}

/** Puts a miner that was not fired yet back into the hold. Returns the same assets if there is none. */
export function cancelLaunch(assets: Assets, now: number): Assets {
  let next = assets;
  for (const [stationId, { miners = [] }] of Object.entries(assets.stations)) {
    for (const waiting of miners.filter(({ launchAt }) => now < launchAt)) {
      const left = holdingsOf(next, stationId).miners!.filter((other) => other !== waiting);
      next = updateHoldings(next, stationId, now, { miners: left });
      next = { ...next, cargo: addCargo(next.cargo, { [waiting.miner]: 1 }) };
    }
  }
  return next;
}

/** Ends whatever the ship is doing at its current place or on its current trip, for when it goes elsewhere. */
export function leaveWork(assets: Assets, now: number): Assets {
  return endBattle(cancelLaunch(assets.mining ? stopMining(assets, now) : assets, now), now);
}

/**
 * Fires a miner from the hold, after a trip to the asteroid if that is out of range. The miner leaves the hold at once,
 * and returns to it if the pilot gives up the trip. Null when it is not possible.
 */
export function fireMiner(
  assets: Assets,
  flight: Flight,
  { miner, rockId, stationId }: FireOrder,
  now: number,
): { flight: Flight; assets: Assets } | null {
  const rock = findRock(rockId);
  const plan = rock && planMining(flight, rock, now, statsOf(assets));
  if (!plan) return null;
  // Without a trip, the ship can go on mining.
  const ready = plan.flight === flight ? assets : leaveWork(assets, now);
  const rest = takeWhileMining(ready, { [miner]: 1 }, now);
  if (!rest || deployedMiners(ready).length >= MINER_LIMIT) return null;

  const { miners = [] } = holdingsOf(rest, stationId);
  const from = sampleFlight(plan.flight, plan.startAt).position;
  const deployed: DeployedMiner = {
    id: 1 + Math.max(0, ...miners.map(({ id }) => id)),
    miner,
    rockId,
    from,
    launchAt: plan.startAt,
    startAt: plan.startAt + minerTravelMs(rock, from),
  };
  return { flight: plan.flight, assets: updateHoldings(rest, stationId, now, { miners: [...miners, deployed] }) };
}

/** Brings a miner back into the storage of its station. Null when there is no such miner. */
export function recallMiner(assets: Assets, stationId: string, id: unknown, now: number): Assets | null {
  const holdings = holdingsOf(assets, stationId);
  const recalled = holdings.miners?.find((miner) => miner.id === id && now >= miner.launchAt);
  if (!recalled) return null;
  return updateHoldings(assets, stationId, now, {
    storage: addCargo(storageAt(holdings, now), { [recalled.miner]: 1 }),
    miners: holdings.miners!.filter((miner) => miner !== recalled),
  });
}

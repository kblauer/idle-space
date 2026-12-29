import { type Flight, parkedAt } from "./flight";
import { statsOf } from "./fitting";
import { addCargo, type Cargo, isItemId, type ItemId, unitsIn } from "./items";
import { leaveWork } from "./launch";
import { type Assets, stopMining } from "./mining";
import { holdingsOf, storageAt, updateHoldings } from "./station";
import { findPlace, findSystem, type Place } from "./universe";
import type { Vec3 } from "./vec";

/** For testing, and only for pilots that the server lets debug. Negative amounts take something away. */
export type DebugOrder =
  | { kind: "credits"; amount: number }
  /** Without a station, the item goes into the hold. */
  | { kind: "item"; item: ItemId; amount: number; stationId: string | null }
  | { kind: "teleport"; placeId: string }
  | { kind: "jump"; systemId: string; position: Vec3 };

/** No system reaches further than this, in metres from its star. */
export const DEBUG_RANGE = 1e14;
/** Keeps sums far away from the largest exact number. */
export const DEBUG_AMOUNT = 1_000_000_000;

const isAmount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && value !== 0 && Math.abs(value as number) <= DEBUG_AMOUNT;
const isCoordinate = (value: unknown): value is number =>
  typeof value === "number" && Math.abs(value) <= DEBUG_RANGE;

/** Returns a safe order, or undefined for anything malformed. */
export function parseDebugOrder(value: unknown): DebugOrder | undefined {
  const { kind, amount, item, stationId, placeId, systemId, position } = (value ?? {}) as Record<string, unknown>;
  switch (kind) {
    case "credits":
      return isAmount(amount) ? { kind, amount } : undefined;
    case "item": {
      if (!isAmount(amount) || !isItemId(item)) return undefined;
      if (stationId === null) return { kind, item, amount, stationId };
      const station = findPlace(stationId);
      return station?.kind === "station" ? { kind, item, amount, stationId: station.id } : undefined;
    }
    case "teleport": {
      const place = findPlace(placeId);
      return place && { kind, placeId: place.id };
    }
    case "jump": {
      const system = findSystem(systemId);
      const { x, y, z } = (position ?? {}) as Record<string, unknown>;
      if (!system || !isCoordinate(x) || !isCoordinate(y) || !isCoordinate(z)) return undefined;
      return { kind, systemId: system.id, position: { x, y, z } };
    }
    default:
      return undefined;
  }
}

/** Never leaves less than nothing. */
function adjust(cargo: Cargo, item: ItemId, amount: number): Cargo {
  if (amount > 0) return addCargo(cargo, { [item]: amount });
  const { [item]: units = 0, ...rest } = cargo;
  return units + amount > 0 ? { ...rest, [item]: units + amount } : rest;
}

/** Carries out an order. `others` are the flights of all other ships. Gives no more than fits into the hold, and takes no more than there is. */
export function debug(
  order: DebugOrder,
  shipId: string,
  assets: Assets,
  now: number,
  others: readonly Flight[] = [],
): { flight?: Flight; assets: Assets } {
  switch (order.kind) {
    case "credits":
      return { assets: { ...assets, credits: Math.max(0, assets.credits + order.amount) } };
    case "item": {
      const { item, amount, stationId } = order;
      if (stationId !== null) {
        const storage = adjust(storageAt(holdingsOf(assets, stationId), now), item, amount);
        return { assets: updateHoldings(assets, stationId, now, { storage }) };
      }
      const stopped = stopMining(assets, now);
      const room = Math.max(0, statsOf(assets.fitting).hold - unitsIn(stopped.cargo));
      return { assets: { ...stopped, cargo: adjust(stopped.cargo, item, Math.min(amount, room)) } };
    }
    case "teleport":
      return {
        flight: parkedAt(findPlace(order.placeId) as Place, shipId, now, statsOf(assets.fitting).size, others),
        assets: leaveWork(assets, now),
      };
    case "jump": {
      const { systemId, position } = order;
      return {
        flight: {
          destinationId: null,
          legs: [{ mode: "impulse", systemId, path: [position], departAt: now, arriveAt: now }],
        },
        assets: leaveWork(assets, now),
      };
    }
  }
}

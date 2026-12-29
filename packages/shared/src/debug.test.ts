import { expect, it } from "vitest";
import { debug, DEBUG_RANGE, type DebugOrder, parseDebugOrder } from "./debug";
import { dockedAt, planCourse, sampleFlight } from "./flight";
import { NO_ASSETS } from "./mining";
import { findPlace } from "./universe";

const run = (order: DebugOrder, assets = NO_ASSETS) => debug(order, "ship", assets, 1_000);

it("gives and takes credits, but never leaves a debt", () => {
  expect(run({ kind: "credits", amount: 500 }).assets.credits).toBe(500);
  expect(run({ kind: "credits", amount: -500 }, { ...NO_ASSETS, credits: 100 }).assets.credits).toBe(0);
});

it("fills the hold up to its size, and empties it", () => {
  const full = run({ kind: "item", item: "steel", amount: 999, stationId: null }, { ...NO_ASSETS, cargo: { ferrite: 30 } });
  expect(full.assets.cargo).toEqual({ ferrite: 30, steel: 70 });
  const more = run({ kind: "item", item: "coil", amount: 1, stationId: null }, full.assets);
  expect(more.assets.cargo).toEqual(full.assets.cargo);
  const less = run({ kind: "item", item: "steel", amount: -999, stationId: null }, full.assets);
  expect(less.assets.cargo).toEqual({ ferrite: 30 });
});

it("puts modules into the storage of any station", () => {
  const given = run({ kind: "item", item: "railgun", amount: 2, stationId: "perch" });
  expect(given.assets.stations.perch!.storage).toEqual({ railgun: 2 });
  const taken = run({ kind: "item", item: "railgun", amount: -1, stationId: "perch" }, given.assets);
  expect(taken.assets.stations.perch!.storage).toEqual({ railgun: 1 });
});

it("teleports to places and points, from where the ship can fly on", () => {
  const docked = run({ kind: "teleport", placeId: "perch" }).flight!;
  expect(dockedAt(docked, 1_000)?.id).toBe("perch");

  const position = { x: 1e11, y: -5, z: 3 };
  const { flight } = run({ kind: "jump", systemId: "thule", position });
  expect(sampleFlight(flight!, 2_000)).toMatchObject({ systemId: "thule", position, arrived: true });
  expect(planCourse(flight!, "ship", findPlace("lantern")!, 2_000)?.destinationId).toBe("lantern");
});

it("rejects malformed orders", () => {
  const position = { x: 0, y: 0, z: 0 };
  for (const order of [
    null,
    { kind: "credits", amount: 0.5 },
    { kind: "credits", amount: Infinity },
    { kind: "item", item: "gold", amount: 1, stationId: null },
    { kind: "item", item: "steel", amount: 1 },
    { kind: "item", item: "steel", amount: 1, stationId: "cinder" },
    { kind: "teleport", placeId: "nowhere" },
    { kind: "jump", systemId: "nowhere", position },
    { kind: "jump", systemId: "thule", position: { ...position, x: NaN } },
    { kind: "jump", systemId: "thule", position: { ...position, x: DEBUG_RANGE * 2 } },
    { kind: "jump", systemId: "thule" },
  ]) {
    expect(parseDebugOrder(order)).toBeUndefined();
  }
});

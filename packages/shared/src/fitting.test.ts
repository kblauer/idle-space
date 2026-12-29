import { describe, expect, it } from "vitest";
import {
  type Assets,
  BASE_DRIVE,
  type FittedModule,
  findPlace,
  fits,
  HOLD_SIZE,
  MODULE_IDS,
  NO_ASSETS,
  parkedAt,
  parseFitting,
  planCourse,
  planUndock,
  refitShip,
  SHIP_IDS,
  SHIPS,
  shapeOf,
  startMining,
  type Station,
  statsOf,
  rocksOf,
  type AsteroidField,
  tradeShip,
  type ModuleId,
  type Turns,
} from "./index";

const at = (module: ModuleId, x: number, y: number, turns: Turns = 0): FittedModule => ({ module, x, y, turns });

const SMALL = "wayfarer";

describe("the ship's grid", () => {
  it("turns shapes clockwise", () => {
    expect(shapeOf("deepCoreLaser", 0)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 2 },
    ]);
    // The foot of the L is now at the bottom left.
    expect(shapeOf("deepCoreLaser", 1)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 1 },
    ]);
    for (const id of MODULE_IDS) expect(shapeOf(id, 2)).toHaveLength(shapeOf(id, 0).length);
  });

  it("has a place for every module, and is the same on both sides", () => {
    for (const ship of SHIP_IDS) {
      const { hull } = SHIPS[ship];
      for (const row of hull) {
        expect(row).toHaveLength(hull[0]!.length);
        expect([...row].reverse().join("")).toBe(row);
      }
      for (const id of MODULE_IDS) {
        const free = hull.some((row, y) => [...row].some((_, x) => fits(ship, [], at(id, x, y))));
        expect(free, `${id} in ${ship}`).toBe(true);
      }
    }
  });

  it("keeps engines in their bays, weapons at hardpoints, and everything else inside", () => {
    expect(fits(SMALL, [], at("ionThruster", 3, 12))).toBe(true);
    expect(fits(SMALL, [], at("ionThruster", 5, 5))).toBe(false);
    // Across both bays.
    expect(fits(SMALL, [], at("ionThruster", 5, 12, 1))).toBe(false);
    expect(fits(SMALL, [], at("autocannon", 0, 5))).toBe(true);
    expect(fits(SMALL, [], at("autocannon", 5, 2))).toBe(false);
    expect(fits(SMALL, [], at("cargoPod", 3, 5))).toBe(true);
    expect(fits(SMALL, [], at("cargoPod", 3, 12))).toBe(false);
    expect(fits(SMALL, [], at("cargoPod", 0, 8))).toBe(false);
  });

  it("rejects overlaps and malformed fittings", () => {
    expect(parseFitting(SMALL, [at("cargoPod", 3, 5), at("cargoPod", 5, 5)])).toHaveLength(2);
    expect(parseFitting(SMALL, [at("cargoPod", 3, 5), at("cargoPod", 4, 6)])).toBeUndefined();
    for (const fitting of [null, {}, [null], [at("steel" as ModuleId, 3, 5)], [{ ...at("cargoPod", 3, 5), turns: 4 }]]) {
      expect(parseFitting(SMALL, fitting)).toBeUndefined();
    }
  });
});

describe("refitting", () => {
  const assets: Assets = {
    ...NO_ASSETS,
    stations: { haven: { storage: { cargoPod: 1.5, stripLaser: 1 }, factories: [], since: 0 } },
  };

  it("takes modules from the storage and puts them back", () => {
    const fitted = refitShip(assets, "haven", [at("cargoPod", 3, 5)], 0)!;
    // No factory here would finish the other half.
    expect(fitted.stations.haven!.storage).toEqual({ stripLaser: 1 });
    expect(statsOf(fitted).hold).toBe(HOLD_SIZE + 25);
    expect(refitShip(fitted, "haven", [at("cargoPod", 3, 5), at("cargoPod", 5, 5)], 0)).toBeNull();
    // Moving the same module needs no other one.
    expect(refitShip(fitted, "haven", [at("cargoPod", 5, 5)], 0)).not.toBeNull();
    expect(refitShip(fitted, "haven", [], 0)!.stations.haven!.storage).toEqual({ cargoPod: 1, stripLaser: 1 });
  });

  it("does not drop cargo that needs the room", () => {
    const loaded = { ...refitShip(assets, "haven", [at("cargoPod", 3, 5)], 0)!, cargo: { ferrite: 101 } };
    expect(refitShip(loaded, "haven", [], 0)).toBeNull();
  });
});

describe("trading ships", () => {
  const haven = findPlace("haven") as Station;
  const rich: Assets = { ...NO_ASSETS, credits: 60_000, fitting: [at("cargoPod", 3, 5)], cargo: { ferrite: 120 } };

  it("costs the difference, and puts the modules into the storage", () => {
    const traded = tradeShip(rich, haven, "halberd", 0)!;
    expect(traded).toMatchObject({ credits: 10_000, ship: "halberd", fitting: [], cargo: { ferrite: 120 } });
    expect(traded.stations.haven!.storage).toEqual({ cargoPod: 1 });
    expect(statsOf(traded)).toMatchObject({ size: "medium", hold: 400 });
    expect(tradeShip({ ...traded, cargo: {} }, haven, SMALL, 0)).toMatchObject({ credits: 60_000, ship: SMALL });
    // The small one cannot hold that much.
    expect(tradeShip(traded, haven, SMALL, 0)).toBeNull();
  });

  it("needs enough credits, another ship and a pad for it", () => {
    expect(tradeShip(rich, haven, SMALL, 0)).toBeNull();
    expect(tradeShip(rich, haven, "colossus", 0)).toBeNull();
    const richer = { ...rich, credits: 1e6 };
    expect(tradeShip(richer, haven, "colossus", 0)).not.toBeNull();
    expect(tradeShip(richer, findPlace("perch") as Station, "colossus", 0)).toBeNull();
    expect(tradeShip(richer, findPlace("perch") as Station, "halberd", 0)).not.toBeNull();
  });

  it("makes engines push less in heavier ships", () => {
    const speedOf = (ship: "wayfarer" | "colossus", x: number, y: number) =>
      statsOf({ ship, fitting: [at("titanEngine", x, y)] }).speed - SHIPS[ship].speed;
    expect(speedOf("colossus", 2, 25)).toBeLessThan(speedOf("wayfarer", 3, 12));
  });
});

it("makes ships faster, and mining too", () => {
  const drive = statsOf({ ship: SMALL, fitting: [at("titanEngine", 3, 12), at("foldDrive", 4, 5)] });
  const docked = parkedAt(findPlace("haven")!, "a", 0);
  const duration = (legs: { arriveAt: number }[]) => legs.at(-1)!.arriveAt;
  expect(duration(planUndock(docked, 0, drive)!.legs)).toBeLessThan(duration(planUndock(docked, 0)!.legs) * 0.8);
  const cinder = findPlace("cinder")!;
  const slow = planCourse(docked, "a", cinder, 0, BASE_DRIVE)!;
  expect(duration(planCourse(docked, "a", cinder, 0, drive)!.legs)).toBeLessThan(duration(slow.legs) * 0.8);

  const rock = rocksOf(findPlace("drift") as AsteroidField)[0]!;
  const upgraded = { ...NO_ASSETS, fitting: [at("stripLaser", 0, 5), at("cargoPod", 3, 5)] };
  expect(startMining(upgraded, rock, 0, 0)!.mining).toMatchObject({ cycleMs: 4_800, endAt: 125 * 4_800 });
});

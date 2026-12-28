import { describe, expect, it } from "vitest";
import {
  type Assets,
  BASE_DRIVE,
  type FittedModule,
  findPlace,
  fits,
  HOLD_SIZE,
  HULL_HEIGHT,
  HULL_WIDTH,
  MODULE_IDS,
  NO_ASSETS,
  parkedAt,
  parseFitting,
  planCourse,
  planUndock,
  refitShip,
  shapeOf,
  startMining,
  statsOf,
  rocksOf,
  type AsteroidField,
  type ModuleId,
  type Turns,
} from "./index";

const at = (module: ModuleId, x: number, y: number, turns: Turns = 0): FittedModule => ({ module, x, y, turns });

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

  it("has a place for every module", () => {
    for (const id of MODULE_IDS) {
      let places = 0;
      for (let y = 0; y < HULL_HEIGHT; y++) for (let x = 0; x < HULL_WIDTH; x++) if (fits([], at(id, x, y))) places++;
      expect(places, id).toBeGreaterThan(0);
    }
  });

  it("keeps engines in their bays, weapons at hardpoints, and everything else inside", () => {
    expect(fits([], at("ionThruster", 3, 12))).toBe(true);
    expect(fits([], at("ionThruster", 5, 5))).toBe(false);
    // Across both bays.
    expect(fits([], at("ionThruster", 5, 12, 1))).toBe(false);
    expect(fits([], at("autocannon", 0, 5))).toBe(true);
    expect(fits([], at("autocannon", 5, 2))).toBe(false);
    expect(fits([], at("cargoPod", 3, 5))).toBe(true);
    expect(fits([], at("cargoPod", 3, 12))).toBe(false);
    expect(fits([], at("cargoPod", 0, 8))).toBe(false);
  });

  it("rejects overlaps and malformed fittings", () => {
    expect(parseFitting([at("cargoPod", 3, 5), at("cargoPod", 5, 5)])).toHaveLength(2);
    expect(parseFitting([at("cargoPod", 3, 5), at("cargoPod", 4, 6)])).toBeUndefined();
    for (const fitting of [null, {}, [null], [at("steel" as ModuleId, 3, 5)], [{ ...at("cargoPod", 3, 5), turns: 4 }]]) {
      expect(parseFitting(fitting)).toBeUndefined();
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
    expect(fitted.stations.haven!.storage).toEqual({ cargoPod: 0.5, stripLaser: 1 });
    expect(statsOf(fitted.fitting).hold).toBe(HOLD_SIZE + 25);
    expect(refitShip(fitted, "haven", [at("cargoPod", 3, 5), at("cargoPod", 5, 5)], 0)).toBeNull();
    // Moving the same module needs no other one.
    expect(refitShip(fitted, "haven", [at("cargoPod", 5, 5)], 0)).not.toBeNull();
    expect(refitShip(fitted, "haven", [], 0)!.stations.haven!.storage).toEqual({ cargoPod: 1.5, stripLaser: 1 });
  });

  it("does not drop cargo that needs the room", () => {
    const loaded = { ...refitShip(assets, "haven", [at("cargoPod", 3, 5)], 0)!, cargo: { ferrite: 101 } };
    expect(refitShip(loaded, "haven", [], 0)).toBeNull();
  });
});

it("makes ships faster, and mining too", () => {
  const drive = statsOf([at("titanEngine", 3, 12), at("foldDrive", 4, 5)]);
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

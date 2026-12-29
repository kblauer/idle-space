import { describe, expect, it } from "vitest";
import {
  type Assets,
  type AsteroidField,
  AUTO_MINERS,
  cancelLaunch,
  cargoAt,
  chooseRecipes,
  deployedMiners,
  distance,
  type Factory,
  findPlace,
  fireMiner,
  type FireOrder,
  type Holdings,
  isInMiningRange,
  leaveWork,
  MINER_IDS,
  MINER_LIMIT,
  minerPosition,
  minerRate,
  MINING_CYCLE_MS,
  NO_ASSETS,
  parkedAt,
  parseFireOrder,
  type Part,
  pendingLaunch,
  planCourse,
  planMining,
  recallMiner,
  rocksByDistance,
  rocksOf,
  sampleFlight,
  startMining,
  storageAt,
  unitsIn,
} from "./index";

const START = 1_000_000;
const MINUTE = 60_000;
const drift = findPlace("drift") as AsteroidField;
const rock = rocksOf(drift)[0]!;
const parked = parkedAt(drift, "ship", START);
const { flight: beside, startAt: THERE } = planMining(parked, rock, START)!;
const order: FireOrder = { miner: "autoMiner1", rockId: rock.id, stationId: "haven" };
const armed: Assets = { ...NO_ASSETS, cargo: { autoMiner1: 2 } };
const havenAt = (assets: Assets, now: number) => storageAt(assets.stations.haven!, now);

describe("auto-miners", () => {
  it("start with one that needs only silicon, and get better but harder to make", () => {
    expect(AUTO_MINERS.autoMiner1.recipe.inputs).toEqual({ silicon: 8 });
    const rates = MINER_IDS.map(minerRate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(rates[0]).toBe(2);
    // An assembler that gets silicon makes them by itself.
    const layout: Part[] = [
      { kind: "import", x: 0, y: 0, direction: 0, item: "silicon" },
      { kind: "assembler", x: 1, y: 0, direction: 0, item: null },
    ];
    expect(chooseRecipes(layout, [])[1]!.item).toBe("autoMiner1");
  });

  it("are fired at once when in range, without a pause in mining", () => {
    const mining = startMining(armed, rock, THERE, THERE)!;
    const now = THERE + 2.5 * MINING_CYCLE_MS;
    const fired = fireMiner(mining, beside, order, now)!;
    expect(fired.flight).toBe(beside);
    expect(fired.assets.cargo).toEqual({ autoMiner1: 1, [rock.mineral]: 2 });
    expect(unitsIn(cargoAt(fired.assets, THERE + 3 * MINING_CYCLE_MS))).toBe(4);
    expect(unitsIn(cargoAt(fired.assets, 1e12))).toBe(100);
    expect(pendingLaunch(fired.assets, now)).toBeUndefined();

    const [miner] = deployedMiners(fired.assets);
    expect(miner!.startAt).toBeGreaterThan(now);
    expect(distance(minerPosition(miner!, now)!, sampleFlight(beside, now).position)).toBeCloseTo(0);
    expect(havenAt(fired.assets, miner!.startAt)).toEqual({});
    expect(havenAt(fired.assets, miner!.startAt + 10 * MINUTE)[rock.mineral]).toBeCloseTo(20);
  });

  it("are fired after a trip when out of range, also from a station", () => {
    for (const flight of [parked, parkedAt(findPlace("haven")!, "ship", START)]) {
      const fired = fireMiner(armed, flight, order, START)!;
      const miner = pendingLaunch(fired.assets, START)!;
      expect(isInMiningRange(fired.flight, rock, miner.launchAt)).toBe(true);
      expect(isInMiningRange(fired.flight, rock, START)).toBe(false);
      expect(minerPosition(miner, miner.launchAt - 1)).toBeNull();
      expect(pendingLaunch(fired.assets, miner.launchAt)).toBeUndefined();
    }
  });

  it("return to the hold when the trip is given up, but not once they are fired", () => {
    const { assets } = fireMiner(armed, parked, order, START)!;
    const { launchAt } = pendingLaunch(assets, START)!;
    const cancelled = leaveWork(assets, launchAt - 1);
    expect(cancelled.cargo).toEqual({ autoMiner1: 2 });
    expect(deployedMiners(cancelled)).toEqual([]);
    expect(cancelLaunch(assets, launchAt)).toBe(assets);
    // Another target replaces the first one.
    const other = { ...order, rockId: rocksOf(drift)[1]!.id };
    const changed = fireMiner(assets, parked, other, START + 1)!.assets;
    expect(changed.cargo).toEqual({ autoMiner1: 1 });
    expect(deployedMiners(changed).map(({ rockId }) => rockId)).toEqual([other.rockId]);
  });

  it("need a miner in the hold, a reachable asteroid, and a free place", () => {
    expect(fireMiner(NO_ASSETS, beside, order, THERE)).toBeNull();
    expect(fireMiner(armed, beside, { ...order, miner: "autoMiner2" }, THERE)).toBeNull();
    expect(fireMiner(armed, parkedAt(findPlace("perch")!, "ship", START), order, START)).toBeNull();
    const trip = planCourse(parkedAt(findPlace("haven")!, "ship", START), "ship", drift, START)!;
    const jump = trip.legs.find((leg) => leg.mode === "ftl")!;
    expect(fireMiner(armed, trip, order, jump.departAt + 1)).toBeNull();

    let assets: Assets = { ...NO_ASSETS, cargo: { autoMiner1: MINER_LIMIT + 1 } };
    for (let i = 0; i < MINER_LIMIT; i++) assets = fireMiner(assets, beside, order, THERE)!.assets;
    expect(new Set(deployedMiners(assets).map(({ id }) => id)).size).toBe(MINER_LIMIT);
    expect(fireMiner(assets, beside, order, THERE)).toBeNull();
  });

  it("come back into the storage with everything they have mined", () => {
    const { assets } = fireMiner(armed, beside, order, THERE)!;
    const { id, startAt } = deployedMiners(assets)[0]!;
    const now = startAt + 5 * MINUTE;
    expect(recallMiner(assets, "haven", id + 1, now)).toBeNull();
    expect(recallMiner(assets, "tether", id, now)).toBeNull();
    const recalled = recallMiner(assets, "haven", id, now)!;
    expect(deployedMiners(recalled)).toEqual([]);
    const storage = havenAt(recalled, now + 60 * MINUTE);
    expect(storage.autoMiner1).toBe(1);
    expect(storage[rock.mineral]).toBeCloseTo(10);
  });

  it("rejects malformed orders, and stations in other systems", () => {
    expect(parseFireOrder(order)).toEqual(order);
    for (const change of [{ miner: "steel" }, { rockId: "drift:9999" }, { stationId: "perch" }, { stationId: "cinder" }]) {
      expect(parseFireOrder({ ...order, ...change })).toBeUndefined();
    }
    for (const value of [null, "x", {}]) expect(parseFireOrder(value)).toBeUndefined();
  });
});

describe("factories that miners supply", () => {
  const ferrite = rocksOf(drift).find(({ mineral }) => mineral === "ferrite")!;
  /** Uses up to 12 ferrite per minute for 6 steel. */
  const mill: Factory = {
    layout: [
      { kind: "import", x: 0, y: 3, direction: 0, item: "ferrite" },
      { kind: "belt", x: 1, y: 3, direction: 3, item: null },
      { kind: "smelter", x: 1, y: 1, direction: 3, item: "steel" },
      { kind: "export", x: 1, y: 0, direction: 0, item: null },
    ],
  };
  const miner = { id: 1, miner: "autoMiner1", rockId: ferrite.id, from: ferrite.position, launchAt: 0 } as const;
  const holdings: Holdings = {
    storage: { ferrite: 24 },
    factories: [mill],
    miners: [{ ...miner, startAt: 10 * MINUTE }],
    since: 0,
  };

  it("go on at the rate of the miners when the storage is empty", () => {
    expect(storageAt(holdings, 9 * MINUTE)).toEqual({ steel: 12 });
    const later = storageAt(holdings, 70 * MINUTE);
    expect(later.ferrite ?? 0).toBeCloseTo(0);
    // Two ferrite per minute for an hour.
    expect(later.steel).toBeCloseTo(12 + 60);
  });

  it("make the same no matter how often one looks", () => {
    let looked = holdings;
    for (let now = 0; now <= 70 * MINUTE; now += 7_777) looked = { ...looked, storage: storageAt(looked, now), since: now };
    expect(storageAt(looked, 70 * MINUTE).steel).toBeCloseTo(72, 3);
  });

  it("leave what they cannot use in the storage", () => {
    const strong = [1, 2].map((id) => ({ ...miner, id, miner: "autoMiner3" as const, startAt: 0 }));
    const end = storageAt({ ...holdings, storage: {}, miners: strong }, 10 * MINUTE);
    expect(end.steel).toBeCloseTo(60);
    expect(end.ferrite).toBeCloseTo(80);
  });
});

it("lists the asteroids of a system by distance", () => {
  const { position } = sampleFlight(parked, START);
  const rocks = rocksByDistance("meridian", position);
  const away = rocks.map((other) => distance(other.position, position));
  expect(away).toEqual([...away].sort((a, b) => a - b));
  expect(rocks.every(({ systemId }) => systemId === "meridian")).toBe(true);
  expect(rocks[0]!.id).toMatch(/^drift:/);
});

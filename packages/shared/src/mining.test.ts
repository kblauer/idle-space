import { describe, expect, it } from "vitest";
import {
  type Assets,
  type AsteroidField,
  cargoAt,
  distance,
  findPlace,
  findRock,
  HOLD_SIZE,
  isInMiningRange,
  isMining,
  MINERAL_IDS,
  MINING_CYCLE_MS,
  parkedAt,
  parseCargo,
  parseName,
  planCourse,
  planHelm,
  planMining,
  rockReach,
  rocksOf,
  sampleFlight,
  sellCargo,
  startMining,
  stopMining,
  SYSTEMS,
  unitsIn,
} from "./index";

const START = 1_000_000;
const SHIP = "ship-a";
const isField = (place: { kind: string }): place is AsteroidField => place.kind === "asteroids";
const fields = SYSTEMS.flatMap((system) => system.places.filter(isField));
const drift = findPlace("drift") as AsteroidField;
const rock = rocksOf(drift)[0]!;
const broke: Assets = { credits: 0, cargo: {}, mining: null };

describe("asteroid belts", () => {
  it("gives every system one to four belts, with names of their own", () => {
    for (const system of SYSTEMS) {
      const belts = system.places.filter(isField);
      expect(belts.length).toBeGreaterThanOrEqual(1);
      expect(belts.length).toBeLessThanOrEqual(4);
      expect(new Set(system.places.map((place) => place.name)).size).toBe(system.places.length);
    }
    expect(new Set(fields.map((field) => field.name)).size).toBe(fields.length);
  });

  it("contains every mineral and finds rocks by id", () => {
    expect(new Set(rocksOf(drift).map(({ mineral }) => mineral)).size).toBe(MINERAL_IDS.length);
    expect(findRock(rock.id)).toBe(rock);
    for (const id of [null, {}, "drift", "drift:", "drift:-1", "drift:1e0", "drift:9999", "haven:0", "drift:0:0"]) {
      expect(findRock(id)).toBeUndefined();
    }
  });
});

describe("mining trips", () => {
  it("reaches rocks in every belt without touching others", () => {
    for (const field of fields) {
      const parked = parkedAt(field, SHIP, START);
      for (const target of rocksOf(field).slice(0, 40)) {
        const { flight, startAt } = planMining(parked, target, START)!;
        expect(isInMiningRange(flight, target, startAt)).toBe(true);
        const hits = [];
        for (let i = 0; i <= 300; i++) {
          const { position } = sampleFlight(flight, START + ((startAt - START) * i) / 300);
          hits.push(...rocksOf(field).filter((other) => distance(other.position, position) < rockReach(other) * 0.95));
        }
        expect(hits.map(({ id }) => `${target.id} hit ${id}`)).toEqual([]);
      }
    }
  });

  it("stays where it is when already in range", () => {
    const { flight, startAt } = planMining(parkedAt(drift, SHIP, START), rock, START)!;
    expect(startAt).toBeGreaterThan(START);
    expect(planMining(flight, rock, startAt)).toEqual({ flight, startAt });
    // Passing by is not enough.
    const passing = planHelm(flight, { x: 0, y: 1, z: 0 }, 1, startAt)!;
    expect(planMining(passing, rock, startAt + 1_500)!.startAt).toBeGreaterThan(startAt + 1_500);
  });

  it("works from a station, but not from another system or with a drive engaged", () => {
    const docked = parkedAt(findPlace("haven")!, SHIP, START);
    expect(planMining(docked, rock, START)!.flight.legs.map((leg) => leg.mode)).toContain("ftl");
    expect(planMining(parkedAt(findPlace("ochre")!, SHIP, START), rock, START)).toBeNull();
    const trip = planCourse(docked, SHIP, drift, START)!;
    const jump = trip.legs.find((leg) => leg.mode === "ftl")!;
    expect(planMining(trip, rock, jump.departAt + 1)).toBeNull();
  });
});

describe("the hold", () => {
  const job = startMining(broke, rock, START + 10_000, START)!;
  const begin = START + 10_000;

  it("gains one unit per completed cycle, from the arrival until it is full", () => {
    const units = (now: number) => unitsIn(cargoAt(job, now));
    expect(units(START)).toBe(0);
    expect(units(begin + MINING_CYCLE_MS - 1)).toBe(0);
    expect(units(begin + MINING_CYCLE_MS)).toBe(1);
    expect(units(begin + 1e12)).toBe(HOLD_SIZE);
    expect(isMining(job.mining, START)).toBe(false);
    expect(isMining(job.mining, begin)).toBe(true);
    expect(isMining(job.mining, begin + 1e12)).toBe(false);
  });

  it("keeps what was mined, and cannot be overfilled by another rock", () => {
    const later = begin + 30 * MINING_CYCLE_MS;
    const stopped = stopMining(job, later);
    expect(stopped).toEqual({ credits: 0, cargo: { [rock.mineral]: 30 }, mining: null });
    const other = rocksOf(drift).find(({ mineral }) => mineral !== rock.mineral)!;
    const full = stopMining(startMining(job, other, later, later)!, later + 1e12);
    expect(full.cargo).toEqual({ [rock.mineral]: 30, [other.mineral]: 70 });
    expect(startMining(full, rock, later, later)).toBeNull();
  });

  it("does not restart the cycle when the same rock is chosen again", () => {
    expect(startMining(job, rock, begin + 1, begin + 1)).toBeNull();
  });
});

describe("selling", () => {
  const loaded: Assets = { credits: 5, cargo: { ferrite: 10, iridium: 2 }, mining: null };

  it("pays for what is sold and keeps the rest", () => {
    expect(sellCargo(loaded, { ferrite: 4, iridium: 2 }, START)).toEqual({
      credits: 5 + 4 * 7 + 2 * 60,
      cargo: { ferrite: 6 },
      mining: null,
    });
    expect(sellCargo(loaded, { ferrite: 11 }, START)).toBeNull();
    expect(sellCargo(loaded, { cobalt: 1 }, START)).toBeNull();
  });

  it("rejects malformed orders", () => {
    for (const order of [null, "x", {}, { ferrite: 0 }, { ferrite: -1 }, { ferrite: 1.5 }, { ferrite: "3" }, { gold: 1 }]) {
      expect(parseCargo(order)).toBeUndefined();
    }
    expect(parseCargo({ ferrite: 3, gold: 1, cobalt: 0 })).toEqual({ ferrite: 3 });
  });
});

it("accepts plain usernames only", () => {
  expect(parseName("  Nova Prime_7 ")).toBe("Nova Prime_7");
  for (const name of [null, 5, "ab", "a".repeat(17), "two  spaces", "-dash", "naïve", "<b>x</b>", "Nova\n1"]) {
    expect(parseName(name)).toBeUndefined();
  }
});

import { describe, expect, it } from "vitest";
import {
  BAY,
  berthOf,
  distance,
  dockedAt,
  findPlace,
  type Flight,
  GATE_DISTANCE,
  IMPULSE_RANGE,
  BASE_DRIVE,
  length,
  parkedAt,
  parkingSpot,
  parseHelmOrder,
  planApproach,
  planCourse,
  planHelm,
  planUndock,
  releaseHelm,
  sampleFlight,
  type Station,
  SYSTEMS,
  toStation,
  type Vec3,
} from "./index";

const SHIP = "ship-a";
const START = 1_000_000;
const place = (id: string) => findPlace(id)!;
const haven = place("haven") as Station;
const modes = (flight: Flight) => flight.legs.map((leg) => leg.mode);
const endOf = (flight: Flight) => flight.legs.at(-1)!.arriveAt;
const docked = parkedAt(haven, SHIP, START);
const ahead = { x: 0, y: 0, z: 1 };

function waitingAt(position: Vec3, systemId = haven.systemId): Flight {
  return {
    destinationId: null,
    legs: [{ mode: "impulse", systemId, path: [position], departAt: START, arriveAt: START }],
  };
}

/** Checks that legs join up in time and space, and that the ship stays clear of everything solid. */
function expectSound(flight: Flight) {
  flight.legs.forEach((leg, i) => {
    const next = flight.legs[i + 1];
    if (!next) return;
    expect(next.departAt).toBe(leg.arriveAt);
    if (next.systemId !== leg.systemId) return;
    const before = sampleFlight({ destinationId: null, legs: [leg] }, leg.arriveAt).position;
    const after = sampleFlight({ destinationId: null, legs: [next] }, next.departAt).position;
    expect(distance(before, after)).toBeLessThan(1);
  });
  const start = flight.legs[0]!.departAt;
  const collisions: string[] = [];
  for (let i = 0; i <= 1_000; i++) {
    const { position, systemId, leg } = sampleFlight(flight, start + ((endOf(flight) - start) * i) / 1_000);
    for (const body of SYSTEMS.find((system) => system.id === systemId)!.places) {
      if (body.kind === "asteroids" || distance(position, body.position) >= body.radius) continue;
      if (body.kind === "station") {
        // The corridor to the bay is the only way through a station.
        const { x, y, z } = toStation(body, position);
        if (Math.abs(x) <= BAY.halfWidth && Math.abs(y) <= BAY.halfHeight && z > BAY.back) continue;
      }
      collisions.push(`${leg.mode} ${body.id}`);
    }
  }
  expect(collisions).toEqual([]);
}

describe("courses", () => {
  it("connects all places of a system without touching anything", () => {
    for (const { places } of SYSTEMS) {
      for (const from of places) {
        for (const to of places) {
          if (from === to) continue;
          const flight = planCourse(parkedAt(from, SHIP, START), SHIP, to, START)!;
          expectSound(flight);
          const end = sampleFlight(flight, endOf(flight));
          expect(end.arrived).toBe(true);
          expect(distance(end.position, parkingSpot(to, SHIP))).toBeLessThan(1);
        }
      }
    }
  });

  it("connects all systems, ending at the star", () => {
    for (const from of SYSTEMS) {
      for (const to of SYSTEMS) {
        if (from === to) continue;
        const flight = planCourse(parkedAt(from.places.at(-1)!, SHIP, START), SHIP, to.star, START)!;
        expect(modes(flight).slice(-3)).toEqual(["spoolWarp", "warpOut", "warpIn"]);
        expectSound(flight);
        expect(sampleFlight(flight, endOf(flight)).systemId).toBe(to.id);
      }
    }
  });

  it("undocks, spools, jumps and docks", () => {
    const flight = planCourse(docked, SHIP, place("tether"), START)!;
    expect(modes(flight)).toEqual(["impulse", "spoolFtl", "ftl", "impulse"]);
    expect(dockedAt(flight, endOf(flight))?.id).toBe("tether");
  });

  it("uses normal engines within range, also around the station", () => {
    const behind = {
      ...haven.position,
      x: haven.position.x - Math.sin(haven.facing) * 20_000,
      z: haven.position.z - Math.cos(haven.facing) * 20_000,
    };
    for (const start of [haven.rest, behind]) {
      const flight = planCourse(waitingAt(start), SHIP, haven, START)!;
      expect(modes(flight)).toEqual(["impulse"]);
      expectSound(flight);
      expect(dockedAt(flight, endOf(flight))).toBe(haven);
    }
  });

  it("can be changed until a drive is engaged", () => {
    const flight = planCourse(docked, SHIP, place("cinder"), START)!;
    const spool = flight.legs.find((leg) => leg.mode === "spoolFtl")!;
    expect(planCourse(flight, SHIP, place("drift"), spool.departAt + 1)).not.toBeNull();
    expect(planCourse(flight, SHIP, place("drift"), spool.arriveAt + 1)).toBeNull();
    expect(planHelm(flight, ahead, 1, spool.arriveAt + 1)).toBeNull();
    expect(planHelm(flight, ahead, 1, endOf(flight))).not.toBeNull();
  });

  it("ignores the current destination, and planets in other systems", () => {
    expect(planCourse(docked, SHIP, haven, START)).toBeNull();
    expect(planCourse(docked, SHIP, place("ochre"), START)).toBeNull();
  });
});

describe("helm", () => {
  const outside = planUndock(docked, START)!;
  const begin = endOf(outside);

  it("needs the ship to be undocked", () => {
    expect(planHelm(docked, ahead, 1, START)).toBeNull();
    expect(toStation(haven, sampleFlight(outside, begin).position).z).toBeCloseTo(GATE_DISTANCE, 0);
    expect(planUndock(outside, begin)).toBeNull();
  });

  it("approaches top speed and keeps position and velocity continuous", () => {
    const flying = planHelm(outside, ahead, 1, begin)!;
    const later = begin + 20_000;
    const before = sampleFlight(flying, later);
    expect(length(before.velocity)).toBeCloseTo(BASE_DRIVE.speed, 0);
    const turned = sampleFlight(planHelm(flying, { x: 1, y: 0, z: 0 }, 0.5, later)!, later);
    expect(distance(turned.position, before.position)).toBeLessThan(0.01);
    expect(distance(turned.velocity, before.velocity)).toBeLessThan(0.01);
  });

  it("stops a ship whose pilot leaves", () => {
    const released = releaseHelm(planHelm(outside, ahead, 1, begin)!, begin + 5_000);
    const soon = sampleFlight(released, begin + 60_000).position;
    const late = sampleFlight(released, begin + 600_000).position;
    expect(distance(soon, late)).toBeLessThan(1);
    expect(releaseHelm(docked, START)).toBe(docked);
  });

  it("brakes before the autopilot takes over", () => {
    const outward = { x: Math.sin(haven.facing), y: 0, z: Math.cos(haven.facing) };
    const flying = planHelm(outside, outward, 1, begin)!;
    const trip = planCourse(flying, SHIP, haven, begin + 10_000)!;
    expect(modes(trip)).toEqual(["brake", "impulse"]);
    expectSound(trip);
  });

  it("rejects malformed orders and limits the throttle", () => {
    const malformed = [null, "x", {}, { heading: ahead }, { heading: null, throttle: 1 }];
    for (const order of [...malformed, { heading: { x: 0, y: 0, z: 0 }, throttle: 1 }]) {
      expect(parseHelmOrder(order)).toBeUndefined();
    }
    expect(parseHelmOrder({ heading: { x: 0, y: 0, z: NaN }, throttle: 1 })).toBeUndefined();
    expect(parseHelmOrder({ heading: { x: 0, y: 0, z: 5 }, throttle: 9 })).toEqual({ heading: ahead, throttle: 1 });
  });
});

describe("approach", () => {
  const drift = place("drift");
  const target = waitingAt(drift.rest);
  const me = waitingAt({ ...drift.rest, y: drift.rest.y + 5_000 });

  it("stops next to a ship in open space", () => {
    const flight = planApproach(me, SHIP, target, START)!;
    expect(modes(flight)).toEqual(["impulse"]);
    expect(distance(sampleFlight(flight, endOf(flight)).position, drift.rest)).toBeCloseTo(150, 0);
    expect(planApproach(flight, SHIP, target, endOf(flight))).toBeNull();
  });

  it("docks where the other ship is docked, and does not chase ships in other systems", () => {
    expect(planApproach(me, SHIP, docked, START)?.destinationId).toBe("haven");
    expect(planApproach(me, SHIP, parkedAt(place("ochre"), "ship-b", START), START)).toBeNull();
  });
});

it("keeps berths inside the bay, and ships at a planet together", () => {
  for (let i = 0; i < 200; i++) {
    const berth = berthOf(`ship-${i}`);
    expect(Math.abs(berth.x) + 20).toBeLessThan(BAY.halfWidth);
    expect(Math.abs(berth.y) + 10).toBeLessThan(BAY.halfHeight);
    expect(berth.z).toBeGreaterThan(BAY.back + 100);
    expect(berth.z).toBeLessThan(BAY.front);
    const cinder = place("cinder");
    expect(distance(parkingSpot(cinder, `ship-${i}`), cinder.rest)).toBeLessThan(IMPULSE_RANGE / 10);
  }
});

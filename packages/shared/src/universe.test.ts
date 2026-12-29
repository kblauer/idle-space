import { expect, it } from "vitest";
import { AU, distance, findPlace, STATION_VARIANTS, SYSTEMS } from "./index";

const places = SYSTEMS.flatMap((system) => system.places);
const stations = places.filter((place) => place.kind === "station");

it("has many systems, each with a name, a place and a station of its own", () => {
  expect(SYSTEMS.length).toBeGreaterThan(50);
  expect(new Set(SYSTEMS.map(({ name }) => name)).size).toBe(SYSTEMS.length);
  expect(new Set(places.map(({ id }) => id)).size).toBe(places.length);
  expect(new Set(stations.map(({ name }) => name)).size).toBe(stations.length);
  for (const system of SYSTEMS) {
    expect(system.places.some(({ kind }) => kind === "station")).toBe(true);
    for (const other of SYSTEMS) {
      if (other !== system) expect(distance(system.galaxyPosition, other.galaxyPosition)).toBeGreaterThan(4);
    }
  }
});

it("has every variant of station, and no two that are laid out the same", () => {
  expect(new Set(stations.map(({ layout }) => layout.variant))).toEqual(new Set(Object.values(STATION_VARIANTS).flat()));
  expect(new Set(stations.map(({ layout }) => JSON.stringify(layout.berths))).size).toBe(stations.length);
  for (const { size, layout } of stations) expect(STATION_VARIANTS[size]).toContain(layout.variant);
});

// Pilots are on their way there, and mine there.
it("keeps everything where it was", () => {
  expect(SYSTEMS.slice(0, 5).map(({ id }) => id)).toEqual(["meridian", "kestrel", "thule", "orison", "calder"]);
  expect(findPlace("calder-planet-1")!.position).toMatchInlineSnapshot(`
    {
      "x": 83838026815.23541,
      "y": 0,
      "z": -11627035366.252266,
    }
  `);
  expect(places.every(({ position }) => Math.hypot(position.x, position.z) < 100 * AU)).toBe(true);
});

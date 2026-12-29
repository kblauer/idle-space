import { generateSystems } from "./galaxy";
import { createRandom, hash } from "./random";
import {
  berthAt,
  chooseBerth,
  createLayout,
  PADS,
  type ShipSize,
  type StationLayout,
  type StationSize,
  type StationVariant,
} from "./stationLayout";
import { add, distance, dot, length, normalize, scale, sub, type Vec3 } from "./vec";

// All positions and sizes are in metres. Each system has its star at the origin.
export const KM = 1_000;
export const AU = 1.496e11;

export type PlanetType = "terran" | "lava" | "ice" | "desert" | "gas" | "barren";

interface PlaceBase {
  id: string;
  systemId: string;
  name: string;
  position: Vec3;
  radius: number;
  color: string;
  /** Where ships without a berth wait. */
  rest: Vec3;
}

export interface Star extends PlaceBase {
  kind: "star";
}
export interface Planet extends PlaceBase {
  kind: "planet";
  type: PlanetType;
}
export interface Station extends PlaceBase {
  kind: "station";
  size: StationSize;
  layout: StationLayout;
  /** Rotation around the y axis. The entrance faces (sin, 0, cos) of it. */
  facing: number;
  /** The planet it orbits. */
  parentId: string;
}
export interface AsteroidField extends PlaceBase {
  kind: "asteroids";
}
export type Place = Star | Planet | Station | AsteroidField;

export interface StarSystem {
  id: string;
  name: string;
  /** In light years. */
  galaxyPosition: Vec3;
  star: Star;
  /** Everything in the system, the star first. */
  places: readonly Place[];
}

export interface StationSpec {
  id: string;
  name: string;
  size: StationSize;
  /** Random by default. */
  variant?: StationVariant;
  /** Distance from the planet's centre in planet radii. */
  orbit: number;
  /** Degrees between the station and the sun, seen from the planet. */
  phase: number;
}
export interface PlanetSpec {
  id: string;
  name: string;
  type: PlanetType;
  color: string;
  radiusKm: number;
  /** Distance from the star in AU. */
  orbit: number;
  /** Position on the orbit in degrees. */
  angle: number;
  /** Degrees between waiting ships and the sun, seen from the planet. Near 160 the planet is backlit. */
  phase: number;
  stations?: StationSpec[];
}
export interface SystemSpec {
  id: string;
  name: string;
  galaxyPosition: Vec3;
  star: { color: string; radiusKm: number };
  planets: PlanetSpec[];
  /** Belts at a fixed place. `scatterBelts` adds more. */
  fields?: BeltSpec[];
}
interface BeltSpec {
  id: string;
  name: string;
  orbit: number;
  angle: number;
}

const radians = (degrees: number) => (degrees / 180) * Math.PI;
const polar = (radius: number, degrees: number, y = 0): Vec3 => ({
  x: Math.cos(radians(degrees)) * radius,
  y,
  z: Math.sin(radians(degrees)) * radius,
});

const MAX_EXTRA_BELTS = 3;
const BELT_NAMES = [
  "Gravel Run",
  "Broken Crown",
  "The Tailings",
  "Pale Belt",
  "Miser's Reach",
  "The Crumbs",
  "Hollow Belt",
  "Long Dust",
  "Rook's Scatter",
  "Ember Shoals",
  "Tinker's Belt",
  "The Remnant",
];

/**
 * Adds a random number of belts between the innermost and the outermost planet. Seeded with the system's id: the
 * number and the places never change, and are the same for everyone.
 */
function scatterBelts({ id: systemId, planets, fields = [] }: SystemSpec): BeltSpec[] {
  const random = createRandom(hash(systemId));
  const orbits = planets.map((planet) => planet.orbit);
  const [min, max] = [Math.min(...orbits), Math.max(...orbits)];
  // Roughly where things are on the map, which has a logarithmic scale.
  const onMap = ({ orbit, angle }: { orbit: number; angle: number }) =>
    polar(15 + (28 * Math.log(orbit / min)) / Math.log(max / min), angle);
  const taken = [...planets, ...fields].map(onMap);

  const belts = [...fields];
  const count = belts.length + Math.floor(random() * MAX_EXTRA_BELTS) + 1;
  const firstName = hash(`${systemId} belts`);
  while (belts.length < count) {
    const free = (belt: BeltSpec) => Math.min(...taken.map((other) => distance(other, onMap(belt))));
    const number = belts.length - fields.length + 1;
    const candidates = Array.from({ length: 12 }, () => ({
      id: `${systemId}-belt-${number}`,
      name: BELT_NAMES[(firstName + number) % BELT_NAMES.length]!,
      orbit: min * (max / min) ** (0.1 + 0.8 * random()),
      angle: random() * 360,
    }));
    const belt = candidates.reduce((a, b) => (free(a) >= free(b) ? a : b));
    belts.push(belt);
    taken.push(onMap(belt));
  }
  return belts;
}

function buildSystem(spec: SystemSpec): StarSystem {
  const { id: systemId, name, galaxyPosition, star, planets } = spec;
  const starRadius = star.radiusKm * KM;
  const starPlace: Star = {
    kind: "star",
    id: `${systemId}-star`,
    systemId,
    name: `${name} Star`,
    position: { x: 0, y: 0, z: 0 },
    radius: starRadius,
    color: star.color,
    rest: polar(starRadius * 6, 40, starRadius * 0.6),
  };
  const places: Place[] = [starPlace];

  for (const planet of planets) {
    const radius = planet.radiusKm * KM;
    const position = polar(planet.orbit * AU, planet.angle);
    const sunward = planet.angle + 180;
    places.push({
      kind: "planet",
      id: planet.id,
      systemId,
      name: planet.name,
      type: planet.type,
      color: planet.color,
      radius,
      position,
      rest: add(position, polar(radius * 2.9, sunward + planet.phase, radius * 0.25)),
    });
    for (const station of planet.stations ?? []) {
      const angle = sunward + station.phase;
      const center = add(position, polar(radius * station.orbit, angle, radius * 0.1));
      // Ships leave with the planet in view, but beside their path.
      const layout = createLayout(station.id, station.size, station.variant);
      const facing = radians(90 - (angle + 180 + 35));
      places.push({
        kind: "station",
        id: station.id,
        systemId,
        name: station.name,
        size: station.size,
        color: "#9fb4c7",
        radius: layout.radius,
        layout,
        position: center,
        facing,
        parentId: planet.id,
        rest: add(center, { x: Math.sin(facing) * layout.gate, y: 0, z: Math.cos(facing) * layout.gate }),
      });
    }
  }

  for (const field of scatterBelts(spec)) {
    const radius = 18 * KM;
    const position = polar(field.orbit * AU, field.angle);
    places.push({
      kind: "asteroids",
      id: field.id,
      systemId,
      name: field.name,
      color: "#8a7f72",
      radius,
      position,
      rest: add(position, polar(radius * 1.08, field.angle + 120, radius * 0.05)),
    });
  }
  return { id: systemId, name, galaxyPosition, star: starPlace, places };
}

/** The oldest ones. `generateSystems` adds many more around them. */
const CORE: readonly StarSystem[] = [
  buildSystem({
    id: "meridian",
    name: "Meridian",
    galaxyPosition: { x: 0, y: 0, z: 0 },
    star: { color: "#ffe2b0", radiusKm: 696_000 },
    planets: [
      { id: "cinder", name: "Cinder", type: "lava", color: "#d9643a", radiusKm: 4_200, orbit: 0.35, angle: 200, phase: 100 },
      {
        id: "verdance",
        name: "Verdance",
        type: "terran",
        color: "#4fae6a",
        radiusKm: 6_150,
        orbit: 0.95,
        angle: 35,
        phase: 60,
        stations: [{ id: "haven", name: "Haven Station", size: "medium", variant: "ring", orbit: 2, phase: 75 }],
      },
      { id: "frostfall", name: "Frostfall", type: "ice", color: "#8fd0e8", radiusKm: 5_100, orbit: 3.9, angle: 310, phase: 160 },
      {
        id: "goliath",
        name: "Goliath",
        type: "gas",
        color: "#d8b083",
        radiusKm: 64_000,
        orbit: 6.2,
        angle: 120,
        phase: 70,
        stations: [{ id: "tether", name: "Tether Station", size: "large", orbit: 1.9, phase: 110 }],
      },
    ],
    fields: [{ id: "drift", name: "The Drift", orbit: 2.3, angle: 255 }],
  }),
  buildSystem({
    id: "kestrel",
    name: "Kestrel",
    galaxyPosition: { x: 5.2, y: 0.8, z: -3.1 },
    star: { color: "#ff9a62", radiusKm: 310_000 },
    planets: [
      {
        id: "ochre",
        name: "Ochre",
        type: "desert",
        color: "#d3a05a",
        radiusKm: 5_400,
        orbit: 0.32,
        angle: 80,
        phase: 75,
        stations: [{ id: "perch", name: "Perch Station", size: "small", orbit: 2.1, phase: 60 }],
      },
      { id: "slate", name: "Slate", type: "barren", color: "#8c8f96", radiusKm: 2_300, orbit: 0.7, angle: 230, phase: 50 },
    ],
  }),
  buildSystem({
    id: "thule",
    name: "Thule",
    galaxyPosition: { x: -4.4, y: -1.2, z: -5.6 },
    star: { color: "#bcd4ff", radiusKm: 1_250_000 },
    planets: [
      { id: "anvil", name: "Anvil", type: "lava", color: "#e0562d", radiusKm: 7_300, orbit: 0.8, angle: 15, phase: 160 },
      {
        id: "hoarfrost",
        name: "Hoarfrost",
        type: "ice",
        color: "#a9dcf0",
        radiusKm: 8_800,
        orbit: 5.4,
        angle: 145,
        phase: 80,
        stations: [{ id: "lantern", name: "Lantern Station", size: "medium", orbit: 1.8, phase: 100 }],
      },
      { id: "borealis", name: "Borealis", type: "gas", color: "#7fa6d8", radiusKm: 48_000, orbit: 11, angle: 285, phase: 155 },
    ],
    fields: [{ id: "shards", name: "The Shards", orbit: 3, angle: 60 }],
  }),
  buildSystem({
    id: "orison",
    name: "Orison",
    galaxyPosition: { x: -6.3, y: 1.5, z: 3.7 },
    star: { color: "#fff4e0", radiusKm: 810_000 },
    planets: [
      { id: "psalm", name: "Psalm", type: "terran", color: "#5c9fc4", radiusKm: 7_000, orbit: 1.2, angle: 165, phase: 160 },
      {
        id: "vesper",
        name: "Vesper",
        type: "barren",
        color: "#a08d86",
        radiusKm: 3_100,
        orbit: 1.9,
        angle: 20,
        phase: 65,
        stations: [{ id: "chantry", name: "Chantry Station", size: "small", orbit: 2.2, phase: 45 }],
      },
    ],
  }),
];

export const SYSTEMS: readonly StarSystem[] = [
  ...CORE,
  ...generateSystems(CORE.map(({ galaxyPosition }) => galaxyPosition)).map(buildSystem),
];

export const START_STATION_ID = "haven";

const systemsById = new Map<unknown, StarSystem>(SYSTEMS.map((system) => [system.id, system]));
const placesById = new Map<unknown, Place>(
  SYSTEMS.flatMap((system) => system.places).map((place) => [place.id, place]),
);

export function findSystem(id: unknown): StarSystem | undefined {
  return systemsById.get(id);
}

export function findPlace(id: unknown): Place | undefined {
  return placesById.get(id);
}

/** Converts a point from station coordinates, where the entrance faces +z. */
export function fromStation({ position, facing }: Station, { x, y, z }: Vec3): Vec3 {
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  return add(position, { x: x * cos + z * sin, y, z: z * cos - x * sin });
}

/** The inverse of `fromStation`. */
export function toStation({ position, facing }: Station, point: Vec3): Vec3 {
  const { x, y, z } = sub(point, position);
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  return { x: x * cos - z * sin, y, z: x * sin + z * cos };
}

/**
 * Where a ship ends its trip to a place. Pilots gather close enough to see each other. `taken` are the berths of others
 * if the place is a station. Ships that are too large for all of its pads wait outside.
 */
export function parkingSpot(place: Place, shipId: string, size: ShipSize, taken: readonly Vec3[] = []): Vec3 {
  if (place.kind === "station") {
    const others = taken.map((spot) => toStation(place, spot));
    const berth = chooseBerth(place.layout, shipId, size, others);
    return berth ? fromStation(place, berth.position) : place.rest;
  }
  const seed = hash(shipId);
  const spread = PADS[size].reach / PADS.small.reach;
  const away = 120 + (Math.floor(seed / 360) % 5) * 90;
  return add(place.rest, polar(away * spread, seed % 360, ((seed % 7) * 15 - 45) * spread));
}

/** The direction a ship faces when it waits at a place. */
export function parkedHeading(place: Place, position: Vec3): Vec3 {
  if (place.kind === "station") {
    const angle = place.facing + (berthAt(place.layout, toStation(place, position))?.yaw ?? 0);
    return { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
  }
  return normalize(sub(place.position, position));
}

/** Whether a planet hides the sun at this position. */
export function isEclipsed(system: StarSystem, position: Vec3): boolean {
  const sunward = normalize(sub(system.star.position, position));
  return system.places.some((place) => {
    if (place.kind !== "planet") return false;
    const toPlace = sub(place.position, position);
    const along = dot(toPlace, sunward);
    return along > 0 && length(sub(toPlace, scale(sunward, along))) < place.radius;
  });
}

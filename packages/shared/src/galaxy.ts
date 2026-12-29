import { createRandom } from "./random";
import type { StationSize } from "./stationLayout";
import type { PlanetSpec, PlanetType, StationSpec, SystemSpec } from "./universe";
import { distance, type Vec3 } from "./vec";

/**
 * In order of their creation. Everything in a system is seeded with its name: add new ones at the end, and never
 * rename or move any, or pilots would find themselves somewhere else.
 */
const SYSTEM_NAMES = [
  "Calder", "Ashfall", "Tamsin", "Corvane", "Ilmarin", "Halcyon", "Brisa", "Oskarn", "Velis", "Marrow",
  "Pelagia", "Quill", "Sorrel", "Tarn", "Umbra", "Wexford", "Yarrow", "Zephra", "Aldine", "Bastion",
  "Cygnet", "Dunmere", "Eventide", "Farrow", "Galena", "Hesper", "Ionia", "Juniper", "Kelda", "Lodestar",
  "Morrow", "Nadir", "Oriel", "Palisade", "Quarrel", "Rookery", "Saffron", "Tiber", "Ursa Vale", "Vantage",
  "Wayland", "Xanthe", "Yonder", "Zenobia", "Argent", "Belisar", "Coldwater", "Drumlin", "Ember Reach", "Foxglove",
  "Greywater", "Harrow", "Isolde", "Jericho", "Kittering", "Lucerne", "Mistral", "Nocturne", "Obelisk", "Pilgrim",
] as const;

/** In light years. The nearest generated systems are just outside of the oldest four. */
const INNER = 8;
const OUTER = 36;
const MIN_GAP = 4.8;

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"] as const;

/** From red to blue, with radii in kilometres. */
const STARS: readonly { color: string; radiusKm: readonly [number, number] }[] = [
  { color: "#ff8a5c", radiusKm: [180_000, 380_000] },
  { color: "#ffb27a", radiusKm: [400_000, 620_000] },
  { color: "#ffe2b0", radiusKm: [600_000, 800_000] },
  { color: "#fff4e0", radiusKm: [750_000, 1_000_000] },
  { color: "#dfe8ff", radiusKm: [950_000, 1_400_000] },
  { color: "#a9c6ff", radiusKm: [1_300_000, 2_000_000] },
];

const PLANETS: Readonly<Record<PlanetType, { colors: readonly string[]; radiusKm: readonly [number, number] }>> = {
  lava: { colors: ["#d9643a", "#e0562d", "#c7482f"], radiusKm: [2_800, 7_500] },
  barren: { colors: ["#8c8f96", "#a08d86", "#77736c", "#b3a99b"], radiusKm: [2_100, 5_000] },
  desert: { colors: ["#d3a05a", "#c98a5e", "#dcc08a"], radiusKm: [3_500, 8_000] },
  terran: { colors: ["#4fae6a", "#5c9fc4", "#7fa860", "#4a9c94"], radiusKm: [4_500, 8_500] },
  ice: { colors: ["#8fd0e8", "#a9dcf0", "#c2d6ea"], radiusKm: [3_000, 9_500] },
  gas: { colors: ["#d8b083", "#7fa6d8", "#c98f7a", "#9f8fd0", "#8fc4b0"], radiusKm: [32_000, 72_000] },
};
/** From the inner to the outer orbits. */
const CLIMATES: readonly (readonly PlanetType[])[] = [
  ["lava", "barren", "desert"],
  ["desert", "terran", "barren", "terran"],
  ["terran", "gas", "ice", "barren"],
  ["gas", "ice", "gas"],
];

const STATION_NAMES = [
  "Anchor", "Beacon", "Candle", "Drydock", "Ferry", "Gantry", "Harbour", "Idler", "Junction", "Keystone",
  "Lattice", "Mooring", "Narrows", "Overlook", "Pillar", "Quay", "Roost", "Signal", "Threshold", "Vigil",
  "Windlass", "Alcove", "Bellwether", "Cradle", "Foundry", "Hearth",
] as const;
const SUFFIXES: Readonly<Record<StationSize, readonly string[]>> = {
  small: ["Outpost", "Relay", "Depot", "Landing"],
  medium: ["Station", "Exchange", "Terminal"],
  large: ["Citadel", "Port", "Shipyards"],
};

/** All systems but the oldest four. */
export function generateSystems(existing: readonly Vec3[]): SystemSpec[] {
  const random = createRandom(2_207);
  const taken = [...existing];
  const names = new Set<string>();
  return SYSTEM_NAMES.map((name) => {
    const galaxyPosition = findRoom(random, taken);
    taken.push(galaxyPosition);
    return generateSystem(name, galaxyPosition, names);
  });
}

/** Spread evenly over a flat disc, but never close to each other. */
function findRoom(random: () => number, taken: readonly Vec3[]): Vec3 {
  for (;;) {
    const away = Math.sqrt(INNER ** 2 + (OUTER ** 2 - INNER ** 2) * random());
    const angle = random() * 2 * Math.PI;
    const point = { x: Math.cos(angle) * away, y: (random() - 0.5) * 6, z: Math.sin(angle) * away };
    if (taken.every((other) => distance({ ...other, y: 0 }, { ...point, y: 0 }) >= MIN_GAP)) return point;
  }
}

function generateSystem(name: string, galaxyPosition: Vec3, stationNames: Set<string>): SystemSpec {
  const id = name.toLowerCase().replace(" ", "-");
  const random = createRandom([...name].reduce((seed, char) => (seed * 33 + char.charCodeAt(0)) >>> 0, 5_381));
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const between = ([min, max]: readonly [number, number]) => min + (max - min) * random();

  const star = pick(STARS);
  const count = 3 + Math.floor(random() * 4);
  const planets: PlanetSpec[] = [];
  let orbit = between([0.3, 0.6]);
  let angle = random() * 360;
  for (let i = 0; i < count; i++) {
    const climate = CLIMATES[Math.min(CLIMATES.length - 1, Math.floor((i / count) * CLIMATES.length))]!;
    const type = pick(climate);
    planets.push({
      id: `${id}-planet-${i + 1}`,
      name: `${name} ${NUMERALS[i]}`,
      type,
      color: pick(PLANETS[type].colors),
      radiusKm: Math.round(between(PLANETS[type].radiusKm)),
      orbit,
      angle,
      phase: between([50, 160]),
    });
    orbit *= between([1.5, 2]);
    // Neighbours are never on the same side of the star.
    angle = (angle + between([80, 280])) % 360;
  }

  const homes = [...planets];
  const stationCount = random() < 0.45 ? 1 : random() < 0.65 ? 2 : 3;
  for (let i = 0; i < stationCount; i++) {
    const [planet] = homes.splice(Math.floor(random() * homes.length), 1);
    const chance = random();
    const size: StationSize = chance < 0.45 ? "small" : chance < 0.8 ? "medium" : "large";
    let stationName: string;
    do stationName = `${pick(STATION_NAMES)} ${pick(SUFFIXES[size])}`;
    while (stationNames.has(stationName));
    stationNames.add(stationName);
    const station: StationSpec = {
      id: `${id}-station-${i + 1}`,
      name: stationName,
      size,
      orbit: between([1.7, 2.3]),
      phase: between([40, 115]),
    };
    planet!.stations = [station];
  }
  return {
    id,
    name,
    galaxyPosition,
    star: { color: star.color, radiusKm: Math.round(between(star.radiusKm)) },
    planets,
  };
}

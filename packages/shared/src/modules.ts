import type { ItemId, Recipe } from "./items";

/**
 * Where a module may go. Engines only fit the engine bays, and nothing else does. Mounted modules must cover at least
 * one hardpoint, and may reach into the hull. Hull modules fit everywhere else.
 */
export type ModuleSlot = "engine" | "mount" | "hull";

/** What a module adds. Speeds are in m/s, `ftl` and `mining` are fractions of the ship's own performance. */
export interface ModuleEffects {
  speed?: number;
  acceleration?: number;
  ftl?: number;
  hold?: number;
  mining?: number;
  shield?: number;
  firepower?: number;
}

export interface ShipModule {
  name: string;
  color: string;
  slot: ModuleSlot;
  /** Rows of its shape, `#` for each square it needs. */
  shape: readonly string[];
  effects: ModuleEffects;
  recipe: Recipe;
}

export const MODULE_IDS = [
  "cargoPod",
  "cargoBay",
  "ionThruster",
  "fusionDrive",
  "titanEngine",
  "foldCoil",
  "foldDrive",
  "stripLaser",
  "deepCoreLaser",
  "autocannon",
  "railgun",
  "plasmaLance",
  "deflector",
  "bulwark",
] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

const build = (seconds: number, inputs: Partial<Record<ItemId, number>>): Recipe => ({
  machine: "shipyard",
  seconds,
  inputs,
  output: 1,
});

export const MODULES: Readonly<Record<ModuleId, ShipModule>> = {
  cargoPod: {
    name: "Cargo pod",
    color: "#b08d57",
    slot: "hull",
    shape: ["##", "##"],
    effects: { hold: 25 },
    recipe: build(120, { frame: 6, steel: 12 }),
  },
  cargoBay: {
    name: "Cargo bay",
    color: "#94713f",
    slot: "hull",
    shape: ["###", "###", "###"],
    effects: { hold: 75 },
    recipe: build(240, { frame: 12, armour: 6 }),
  },
  ionThruster: {
    name: "Ion thruster",
    color: "#6fd3ff",
    slot: "engine",
    shape: ["#", "#", "#"],
    effects: { speed: 40, acceleration: 6 },
    recipe: build(80, { motor: 4, frame: 2 }),
  },
  fusionDrive: {
    name: "Fusion drive",
    color: "#3fa9e0",
    slot: "engine",
    shape: ["##", "##", "##"],
    effects: { speed: 120, acceleration: 16 },
    recipe: build(160, { driveCore: 4, powerCell: 4 }),
  },
  titanEngine: {
    name: "Titan engine",
    color: "#2479c4",
    slot: "engine",
    shape: ["###", "###", "###"],
    effects: { speed: 240, acceleration: 30 },
    recipe: build(320, { driveCore: 8, reactorCore: 4, armour: 8 }),
  },
  foldCoil: {
    name: "Fold coil",
    color: "#a58bff",
    slot: "hull",
    shape: ["##.", ".##"],
    effects: { ftl: 0.15 },
    recipe: build(80, { powerCell: 4, coil: 8, circuit: 2 }),
  },
  foldDrive: {
    name: "Fold drive",
    color: "#7d5cf0",
    slot: "hull",
    shape: ["###", "#.#", "#.#"],
    effects: { ftl: 0.4 },
    recipe: build(160, { reactorCore: 4, processor: 4 }),
  },
  stripLaser: {
    name: "Strip laser",
    color: "#7be08a",
    slot: "mount",
    shape: ["#", "#"],
    effects: { mining: 0.25 },
    recipe: build(80, { lens: 4, motor: 2 }),
  },
  deepCoreLaser: {
    name: "Deep-core laser",
    color: "#35b56a",
    slot: "mount",
    shape: ["#.", "#.", "##"],
    effects: { mining: 0.75 },
    recipe: build(160, { emitter: 4, processor: 2 }),
  },
  autocannon: {
    name: "Autocannon",
    color: "#ff9a62",
    slot: "mount",
    shape: ["#", "#", "#"],
    effects: { firepower: 20 },
    recipe: build(80, { motor: 4, rod: 8 }),
  },
  railgun: {
    name: "Railgun",
    color: "#f26d4b",
    slot: "mount",
    shape: ["#", "#", "#", "#", "#"],
    effects: { firepower: 50 },
    recipe: build(160, { coil: 16, powerCell: 4, frame: 4 }),
  },
  plasmaLance: {
    name: "Plasma lance",
    color: "#e0457b",
    slot: "mount",
    shape: [".#.", ".#.", "###"],
    effects: { firepower: 90 },
    recipe: build(160, { emitter: 4, reactorCore: 4 }),
  },
  deflector: {
    name: "Deflector",
    color: "#58d6c9",
    slot: "hull",
    shape: ["##", "#."],
    effects: { shield: 100 },
    recipe: build(80, { powerCell: 4, circuit: 2 }),
  },
  bulwark: {
    name: "Bulwark shield",
    color: "#2aa7a0",
    slot: "hull",
    shape: [".#.", "###", ".#."],
    effects: { shield: 300 },
    recipe: build(160, { reactorCore: 4, processor: 2, armour: 4 }),
  },
};

export function isModuleId(id: unknown): id is ModuleId {
  return typeof id === "string" && Object.hasOwn(MODULES, id);
}

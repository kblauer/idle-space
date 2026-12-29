import { AUTO_MINERS, MINER_IDS, type MinerId } from "./autoMiners";
import { MINERAL_IDS, type MineralId, MINERALS } from "./minerals";
import { MODULE_IDS, type ModuleId, MODULES } from "./modules";

interface Machine {
  name: string;
  /** Squares along each side. */
  size: number;
  /** In credits. Paid back in full when it is removed. */
  price: number;
  color: string;
}

export const MACHINES = {
  smelter: { name: "Smelter", size: 2, price: 100, color: "#d9643a" },
  press: { name: "Press", size: 2, price: 200, color: "#c9a24a" },
  assembler: { name: "Assembler", size: 3, price: 500, color: "#4f7fd0" },
  shipyard: { name: "Shipyard", size: 4, price: 2_000, color: "#8a6fd8" },
} as const satisfies Record<string, Machine>;

export type MachineId = keyof typeof MACHINES;
export const MACHINE_IDS = Object.keys(MACHINES) as MachineId[];

export interface Recipe {
  machine: MachineId;
  /** Units used per cycle. */
  inputs: Partial<Record<ItemId, number>>;
  /** Units made per cycle. */
  output: number;
  seconds: number;
}

interface Product {
  name: string;
  color: string;
  recipe: Recipe;
}

export const COMPONENT_IDS = [
  "steel",
  "silicon",
  "cobaltIngot",
  "titaniumPlate",
  "rod",
  "wafer",
  "coil",
  "filament",
  "frame",
  "motor",
  "circuit",
  "powerCell",
  "armour",
  "lens",
  "driveCore",
  "processor",
  "emitter",
  "reactorCore",
] as const;
export type ComponentId = (typeof COMPONENT_IDS)[number];

export type ItemId = MineralId | ComponentId | MinerId | ModuleId;
/** Every item comes after what it is made of. */
export const ITEM_IDS: readonly ItemId[] = [...MINERAL_IDS, ...COMPONENT_IDS, ...MINER_IDS, ...MODULE_IDS];

const make = (machine: MachineId, seconds: number, inputs: Recipe["inputs"], output = 1): Recipe => ({
  machine,
  inputs,
  output,
  seconds,
});

/**
 * The amounts are chosen so that small whole numbers of machines keep each other busy. One smelter feeds one press,
 * for example, and assemblers of drive cores need the output of one for motors and of half a one for frames.
 */
const COMPONENTS: Readonly<Record<ComponentId, Product>> = {
  steel: { name: "Steel", color: "#9aa6b8", recipe: make("smelter", 10, { ferrite: 2 }) },
  silicon: { name: "Silicon", color: "#6d7fa0", recipe: make("smelter", 10, { silicate: 3 }) },
  cobaltIngot: { name: "Cobalt ingot", color: "#3f63c9", recipe: make("smelter", 10, { cobalt: 2 }) },
  titaniumPlate: { name: "Titanium plate", color: "#e3eef2", recipe: make("smelter", 20, { titanium: 2 }) },

  rod: { name: "Steel rod", color: "#c3ccd8", recipe: make("press", 10, { steel: 1 }, 2) },
  wafer: { name: "Wafer", color: "#59c2b0", recipe: make("press", 10, { silicon: 1 }, 2) },
  coil: { name: "Coil", color: "#e08a4a", recipe: make("press", 10, { cobaltIngot: 1 }, 2) },
  filament: { name: "Filament", color: "#dba9ff", recipe: make("press", 20, { iridium: 1 }, 2) },

  frame: { name: "Frame", color: "#7f8a9c", recipe: make("assembler", 20, { steel: 2, rod: 4 }) },
  motor: { name: "Servo motor", color: "#d2b04c", recipe: make("assembler", 20, { coil: 4, rod: 2 }) },
  circuit: { name: "Circuit", color: "#3fae6a", recipe: make("assembler", 20, { wafer: 4, coil: 2 }) },
  powerCell: { name: "Power cell", color: "#f2d24b", recipe: make("assembler", 20, { cobaltIngot: 2, wafer: 2 }) },
  armour: { name: "Armour", color: "#b9c7cf", recipe: make("assembler", 20, { titaniumPlate: 2, steel: 1 }) },
  lens: { name: "Focus lens", color: "#8fe3ff", recipe: make("assembler", 20, { silicon: 2, filament: 1 }) },

  driveCore: { name: "Drive core", color: "#5bb8f0", recipe: make("assembler", 40, { motor: 2, frame: 1 }) },
  processor: { name: "Processor", color: "#2fd18b", recipe: make("assembler", 40, { circuit: 2, lens: 1 }) },
  emitter: { name: "Beam emitter", color: "#ff7a9c", recipe: make("assembler", 40, { lens: 2, powerCell: 1 }) },
  reactorCore: {
    name: "Reactor core",
    color: "#ffef9a",
    recipe: make("assembler", 40, { powerCell: 2, armour: 1, circuit: 1 }),
  },
};

export interface Item {
  name: string;
  color: string;
  /** Credits that stations pay per unit. */
  price: number;
  /** Minerals have none. */
  recipe?: Recipe;
  /** 0 for minerals, and otherwise more than for anything it is made of. */
  tier: number;
}

/** Each step of the production multiplies the value of what goes in by this much. */
const MARKUP = 1.2;

export const ITEMS = createItems();

function createItems(): Readonly<Record<ItemId, Item>> {
  const items = {} as Record<ItemId, Item>;
  for (const id of MINERAL_IDS) items[id] = { ...MINERALS[id], tier: 0 };
  const products: Partial<Record<ItemId, Product>> = { ...COMPONENTS, ...AUTO_MINERS, ...MODULES };
  for (const id of ITEM_IDS) {
    const product = products[id];
    if (!product) continue;
    const { name, color, recipe } = product;
    const inputs = inputsOf(recipe);
    const cost = inputs.reduce((sum, [input, units]) => sum + items[input].price * units, 0);
    items[id] = {
      name,
      color,
      recipe,
      price: Math.round((cost * MARKUP) / recipe.output),
      tier: 1 + Math.max(...inputs.map(([input]) => items[input].tier)),
    };
  }
  return items;
}

export function inputsOf({ inputs }: Recipe): [ItemId, number][] {
  return Object.entries(inputs) as [ItemId, number][];
}

/** What a machine can make. */
export function productsOf(machine: MachineId): ItemId[] {
  return ITEM_IDS.filter((id) => ITEMS[id].recipe?.machine === machine);
}

/** Everything that is made from an item, directly. */
export function usesOf(item: ItemId): ItemId[] {
  return ITEM_IDS.filter((id) => ITEMS[id].recipe?.inputs[item]);
}

/** What is needed to keep one machine busy with a product. Rates are in units per minute. */
export interface Production {
  rate: number;
  /** How many machines make that much. None for minerals. */
  machines: number;
}

/** All steps of making an item, including the item itself and the minerals. */
export function productionOf(product: ItemId): ReadonlyMap<ItemId, Production> {
  const { recipe } = ITEMS[product];
  const rates: Cargo = { [product]: recipe ? (60 / recipe.seconds) * recipe.output : 0 };
  const steps = new Map<ItemId, Production>();
  // Everything that uses an item comes after it, so its whole rate is known by then.
  for (const id of ITEM_IDS.toReversed()) {
    const rate = rates[id];
    if (rate === undefined) continue;
    const { recipe } = ITEMS[id];
    const cycles = recipe ? rate / recipe.output : 0;
    steps.set(id, { rate, machines: recipe ? (cycles * recipe.seconds) / 60 : 0 });
    if (recipe) for (const [input, units] of inputsOf(recipe)) rates[input] = (rates[input] ?? 0) + units * cycles;
  }
  return steps;
}

export function isItemId(id: unknown): id is ItemId {
  return typeof id === "string" && Object.hasOwn(ITEMS, id);
}

/** Units per item. Items that are not there are missing. */
export type Cargo = Partial<Record<ItemId, number>>;

/** Production leaves fractions behind, which are not exact. */
export const TOLERANCE = 1e-6;

export function unitsIn(cargo: Cargo): number {
  return ITEM_IDS.reduce((sum, id) => sum + (cargo[id] ?? 0), 0);
}

/** The value of all of it at a station. */
export function valueOf(cargo: Cargo): number {
  return ITEM_IDS.reduce((sum, id) => sum + (cargo[id] ?? 0) * ITEMS[id].price, 0);
}

export function addCargo(a: Cargo, b: Cargo): Cargo {
  const sum = { ...a };
  for (const id of ITEM_IDS) {
    if (b[id]) sum[id] = (sum[id] ?? 0) + b[id];
  }
  return sum;
}

/** Null when `a` does not contain all of `b`. */
export function takeCargo(a: Cargo, b: Cargo): Cargo | null {
  const rest = { ...a };
  for (const id of ITEM_IDS) {
    if (!b[id]) continue;
    const left = (rest[id] ?? 0) - b[id];
    if (left < -TOLERANCE) return null;
    if (left > TOLERANCE) rest[id] = left;
    else delete rest[id];
  }
  return rest;
}

/** Without the fractions that are still being made. */
export function wholeUnits(cargo: Cargo): Cargo {
  const whole: Cargo = {};
  for (const id of ITEM_IDS) {
    const units = Math.floor((cargo[id] ?? 0) + TOLERANCE);
    if (units > 0) whole[id] = units;
  }
  return whole;
}

/** Returns what to sell or move, or undefined for anything malformed or empty. */
export function parseCargo(value: unknown): Cargo | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const cargo: Cargo = {};
  for (const id of ITEM_IDS) {
    const units = (value as Record<string, unknown>)[id];
    if (units === undefined || units === 0) continue;
    if (!Number.isSafeInteger(units) || (units as number) < 0) return undefined;
    cargo[id] = units as number;
  }
  return unitsIn(cargo) > 0 ? cargo : undefined;
}

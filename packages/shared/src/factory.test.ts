import { describe, expect, it } from "vitest";
import {
  type Assets,
  buyFactory,
  type Cargo,
  chooseRecipes,
  createRandom,
  designFactory,
  type Direction,
  type Factory,
  findPlace,
  FLOOR_HEIGHT,
  FLOOR_WIDTH,
  floorSquaresOf,
  flowWith,
  type Holdings,
  inputsOf,
  isMachine,
  ITEM_IDS,
  type ItemId,
  ITEMS,
  type Layout,
  layoutPrice,
  loadCargo,
  NO_ASSETS,
  parseBlueprint,
  parseLayout,
  type Part,
  type PartKind,
  productionOf,
  type Recipe,
  sellStored,
  solveFlow,
  type Station,
  storageAt,
  storeCargo,
  suitsFloor,
  switchFactory,
  usesOf,
} from "./index";

const MINUTE = 60_000;
const haven = findPlace("haven") as Station;

const part = (kind: PartKind, x: number, y: number, direction: Direction = 0, item: ItemId | null = null): Part => ({
  kind,
  x,
  y,
  direction,
  item,
});
/** Belts to the right. */
const belts = (x: number, y: number, count: number) => Array.from({ length: count }, (_, i) => part("belt", x + i, y));
const isStocked = () => false;
const NO_RECIPE: Recipe = { machine: "smelter", inputs: {}, output: 1, seconds: 1 };

function check(...layout: Part[]): Factory {
  expect(parseLayout(layout)).toEqual(layout);
  return { layout };
}

/** Ferrite to steel at 6 per minute. */
const steelMill = check(
  part("import", 0, 0, 0, "ferrite"),
  ...belts(1, 0, 2),
  part("smelter", 3, 0, 0, "steel"),
  ...belts(5, 0, 14),
  part("export", 19, 0),
);

describe("recipes", () => {
  it("only need what is listed before them, and add value", () => {
    for (const id of ITEM_IDS) {
      const { recipe, price, tier } = ITEMS[id];
      if (!recipe) continue;
      const inputs = inputsOf(recipe);
      for (const [input] of inputs) {
        expect(ITEM_IDS.indexOf(input)).toBeLessThan(ITEM_IDS.indexOf(id));
        expect(ITEMS[input].tier).toBeLessThan(tier);
      }
      expect(price * recipe.output).toBeGreaterThan(inputs.reduce((sum, [input, n]) => sum + n * ITEMS[input].price, 0));
    }
  });

  it("keep small whole numbers of machines busy", () => {
    for (const id of ITEM_IDS) {
      const { recipe } = ITEMS[id];
      for (const [input, units] of recipe ? inputsOf(recipe) : []) {
        const maker = ITEMS[input].recipe;
        if (!maker) continue;
        const machines = units / recipe!.seconds / (maker.output / maker.seconds);
        expect(machines * 4, `${input} for ${id}`).toBeCloseTo(Math.round(machines * 4), 9);
      }
    }
  });

  it("form deep chains, and use every component", () => {
    expect(Math.max(...ITEM_IDS.map((id) => ITEMS[id].tier))).toBe(5);
    const used = new Set(ITEM_IDS.flatMap((id) => (ITEMS[id].recipe ? inputsOf(ITEMS[id].recipe) : [])).map(([id]) => id));
    const components = ITEM_IDS.filter((id) => ITEMS[id].recipe?.machine !== "shipyard");
    expect(components.filter((id) => !used.has(id))).toEqual([]);
  });
});

describe("the uses of an item", () => {
  it("are what is made from it directly", () => {
    expect(usesOf("rod")).toEqual(["frame", "motor", "autocannon"]);
    expect(usesOf("fusionDrive")).toEqual([]);
  });
});

describe("the production of an item", () => {
  it("adds up what several steps need, down to the minerals", () => {
    // A frame needs 2 steel, and 4 rods from 2 more.
    expect(Object.fromEntries(productionOf("frame"))).toEqual({
      frame: { rate: 3, machines: 1 },
      rod: { rate: 12, machines: 1 },
      steel: { rate: 12, machines: 2 },
      ferrite: { rate: 24, machines: 0 },
    });
  });
});

describe("the flow through a factory", () => {
  it("makes steel at the speed of the machine", () => {
    const { net, factories } = solveFlow([steelMill], isStocked);
    expect(net).toEqual({ ferrite: -12, steel: 6 });
    expect(factories[0]!.machines.get(3)).toEqual({ activity: 1, limit: null });
    expect(factories[0]!.parts[1]).toEqual({ ferrite: 12 });
  });

  it("is limited by the slowest input, without wasting the others", () => {
    const armour = check(
      part("import", 0, 0, 0, "titanium"),
      part("smelter", 1, 0, 0, "titaniumPlate"),
      part("import", 0, 2, 0, "steel"),
      ...belts(1, 2, 2),
      part("assembler", 3, 0, 0, "armour"),
      ...belts(6, 1, 13),
      part("export", 19, 1),
    );
    // One smelter makes half of the plates that the assembler could use.
    const { net, factories } = solveFlow([armour], isStocked);
    expect(net).toEqual({ steel: -1.5, titanium: -6, armour: 1.5 });
    expect(factories[0]!.machines.get(5)).toEqual({ activity: 0.5, limit: "titaniumPlate" });

    const frames = check(
      part("import", 0, 0, 0, "steel"),
      ...belts(1, 0, 4),
      part("import", 0, 2, 0, "rod"),
      ...belts(1, 2, 4),
      part("assembler", 5, 0, 0, "frame"),
      ...belts(8, 1, 11),
      part("export", 19, 1),
    );
    expect(solveFlow([frames], isStocked).net).toEqual({ steel: -6, rod: -12, frame: 3 });
  });

  it("shares a splitter by need, and joins belts", () => {
    const factory = check(
      part("import", 0, 3, 0, "ferrite"),
      ...belts(1, 3, 2),
      part("splitter", 3, 3),
      part("belt", 3, 2),
      part("belt", 3, 4),
      part("smelter", 4, 1, 0, "steel"),
      part("smelter", 4, 4, 0, "steel"),
      // Straight ahead there is nothing.
      part("belt", 6, 1, 1),
      part("belt", 6, 2, 1),
      part("belt", 6, 3),
      part("belt", 6, 4, 3),
      ...belts(7, 3, 12),
      part("export", 19, 3),
    );
    expect(solveFlow([factory], isStocked).net).toEqual({ ferrite: -24, steel: 12 });
  });

  it("keeps crossing belts apart, and ignores belts that go round in circles", () => {
    const factory = check(
      part("import", 0, 2, 0, "ferrite"),
      ...belts(1, 2, 3),
      part("crossing", 4, 2),
      part("smelter", 5, 2, 0, "steel"),
      part("export", 7, 13),
      part("import", 4, 0, 1, "silicate"),
      part("belt", 4, 1, 1),
      part("smelter", 4, 3 + 1, 1, "silicon"),
      part("belt", 4, 3, 1),
      part("belt", 10, 5, 0),
      part("belt", 11, 5, 1),
      part("belt", 11, 6, 2),
      part("belt", 10, 6, 3),
    );
    const { factories } = solveFlow([factory], isStocked);
    // Neither product goes anywhere.
    expect(factories[0]!.machines.get(5)?.limit).toBe("output");
    const connected = { layout: [...factory.layout, ...belts(7, 2, 12), part("export", 19, 2)] };
    expect(solveFlow([connected], isStocked).net).toEqual({ ferrite: -12, steel: 6 });
  });

  it("does not let storage go straight back into the storage", () => {
    const factory = check(part("import", 0, 0, 0, "ferrite"), ...belts(1, 0, 18), part("export", 19, 0));
    expect(solveFlow([factory], isStocked).net).toEqual({});
  });
});

describe("the sides of a machine", () => {
  /** The way from the smelter to the storage. */
  const rest = [part("smelter", 5, 1, 0, "steel"), ...belts(7, 1, 12), part("export", 19, 1)];

  it("take inputs along the whole back, and nothing from elsewhere", () => {
    const net = (...supply: Part[]) => solveFlow([check(...supply, ...rest)], isStocked).net;
    for (const y of [1, 2]) {
      expect(net(part("import", 0, y, 0, "ferrite"), ...belts(1, y, 4))).toEqual({ ferrite: -12, steel: 6 });
    }
    expect(net(part("import", 5, 0, 1, "ferrite"))).toEqual({});
  });

  it("share the product between all belts at the front", () => {
    const factory = check(
      part("import", 0, 0, 0, "ferrite"),
      part("smelter", 1, 0, 0, "steel"),
      ...belts(3, 0, 16),
      part("export", 19, 0),
      ...belts(3, 1, 16),
      part("export", 19, 1),
    );
    const { net, factories } = solveFlow([factory], isStocked);
    expect(net).toEqual({ ferrite: -12, steel: 6 });
    expect(factories[0]!.parts[2]).toEqual({ steel: 3 });
  });
});

describe("what arrives", () => {
  it("fills belts that lead nowhere, unless the storage is empty", () => {
    const factory = check(
      part("import", 0, 0, 0, "ferrite"),
      part("belt", 1, 0),
      part("smelter", 2, 0, 0, "steel"),
      part("belt", 4, 1),
    );
    const contents = (isEmpty: () => boolean) =>
      solveFlow([factory], isEmpty).factories[0]!.arrivals.map((items) => [...items]);
    expect(contents(isStocked)).toEqual([["ferrite"], ["ferrite"], ["ferrite"], ["steel"]]);
    expect(contents(() => true)).toEqual([[], [], [], []]);
  });

  const itemsOf = (layout: Layout) => layout.filter(({ kind }) => isMachine(kind)).map(({ item }) => item);

  it("decides what machines make, along the whole chain", () => {
    const before = [part("import", 0, 0, 0, "silicate"), part("smelter", 2, 0), part("press", 4, 0, 0, "rod")];
    const after = [...before, part("belt", 1, 0)];
    expect(itemsOf(chooseRecipes(after, before))).toEqual(["silicon", "wafer"]);
  });

  it("changes a recipe only for one that uses more, and never without something new", () => {
    const before = [
      part("import", 0, 0, 0, "steel"),
      part("import", 0, 2, 0, "titaniumPlate"),
      part("belt", 1, 0),
      part("assembler", 2, 0),
    ];
    const first = chooseRecipes(before, before.slice(0, 2));
    expect(itemsOf(first)).toEqual(["frame"]);
    expect(itemsOf(chooseRecipes([...first, part("belt", 1, 2)], first))).toEqual(["armour"]);
    const chosen = before.map((other) => (other.kind === "assembler" ? { ...other, item: "motor" as const } : other));
    expect(chooseRecipes(chosen, before)).toBe(chosen);
  });
});

describe("production over time", () => {
  const holdings = (storage: Cargo, ...factories: Factory[]): Holdings => ({ storage, factories, since: 0 });

  it("stops when the storage runs out", () => {
    const mill = holdings({ ferrite: 24 }, steelMill);
    expect(storageAt(mill, MINUTE)).toEqual({ ferrite: 12, steel: 6 });
    expect(storageAt(mill, 1e12)).toEqual({ steel: 12 });
  });

  it("lets one factory use what another one makes", () => {
    const rods = check(
      part("import", 0, 0, 0, "steel"),
      ...belts(1, 0, 2),
      part("press", 3, 0, 0, "rod"),
      ...belts(5, 0, 14),
      part("export", 19, 0),
    );
    expect(storageAt(holdings({ ferrite: 24 }, steelMill, rods), MINUTE)).toEqual({ ferrite: 12, rod: 12 });
    expect(storageAt(holdings({ ferrite: 24 }, steelMill, rods), 1e12)).toEqual({ rod: 24 });
  });

  /** A crowded floor where most things lead from the left to the right, and may fit together. */
  function randomFactory(random: () => number): Factory {
    const pick = <T>(all: readonly T[]): T => all[Math.floor(random() * all.length)]!;
    // One product and everything it is made of.
    const items = [pick(ITEM_IDS.slice(9))];
    for (const id of items) for (const [input] of inputsOf(ITEMS[id].recipe ?? NO_RECIPE)) items.push(input);
    const layout: Part[] = [];
    const taken = new Set<number>();
    const place = (kind: PartKind, x: number, y: number, item: ItemId | null = null) => {
      const direction = random() < 0.7 ? 0 : pick([1, 3] as const);
      const added = part(kind, x, y, direction, item);
      if (!suitsFloor(added) || floorSquaresOf(added).some((square) => taken.has(square))) return;
      for (const square of floorSquaresOf(added)) taken.add(square);
      layout.push(added);
    };
    for (let y = 0; y < FLOOR_HEIGHT; y++) {
      if (random() < 0.7) place("import", 0, y, pick(items));
      if (random() < 0.7) place("export", FLOOR_WIDTH - 1, y);
    }
    for (let i = 0; i < 25; i++) {
      const item = pick(items);
      const { recipe } = ITEMS[item];
      if (recipe) place(recipe.machine, Math.floor(random() * 17) + 1, Math.floor(random() * FLOOR_HEIGHT), item);
    }
    for (let square = 0; square < FLOOR_WIDTH * FLOOR_HEIGHT; square++) {
      const kind = pick<PartKind>(["belt", "belt", "belt", "splitter", "splitter", "crossing"]);
      place(kind, square % FLOOR_WIDTH, Math.floor(square / FLOOR_WIDTH));
    }
    return check(...layout);
  }

  /** What went into making it, down to the minerals. */
  function mineralsIn(cargo: Cargo): Cargo {
    const minerals: Cargo = {};
    const add = (id: ItemId, units: number) => {
      const { recipe } = ITEMS[id];
      if (!recipe) minerals[id] = (minerals[id] ?? 0) + units;
      else for (const [input, amount] of inputsOf(recipe)) add(input, (units * amount) / recipe.output);
    };
    for (const id of ITEM_IDS) add(id, cargo[id] ?? 0);
    return minerals;
  }

  it("never makes something from nothing, and does not depend on how often it is calculated", () => {
    const random = createRandom(7);
    let products = 0;
    for (let round = 0; round < 150; round++) {
      const storage: Cargo = {};
      for (const id of ITEM_IDS.slice(0, 23)) if (random() < 0.7) storage[id] = Math.floor(random() * 200);
      const start = holdings(storage, randomFactory(random), randomFactory(random));
      const end = storageAt(start, 90 * MINUTE);
      const before = mineralsIn(storage);
      const after = mineralsIn(end);
      for (const id of ITEM_IDS) {
        expect(end[id] ?? 0).toBeGreaterThanOrEqual(0);
        expect(after[id] ?? 0).toBeCloseTo(before[id] ?? 0, 2);
        if ((end[id] ?? 0) > (storage[id] ?? 0)) products++;
      }
      const middle = { ...start, storage: storageAt(start, 31 * MINUTE), since: 31 * MINUTE };
      const again = storageAt(middle, 90 * MINUTE);
      for (const id of ITEM_IDS) expect(again[id] ?? 0).toBeCloseTo(end[id] ?? 0, 2);
    }
    expect(products).toBeGreaterThan(100);
  });
});

describe("owning factories", () => {
  const rich: Assets = { ...NO_ASSETS, credits: 100_000, cargo: { ferrite: 24 } };

  it("costs credits, up to the limit of the station", () => {
    expect(buyFactory({ ...rich, credits: 999 }, haven, 0)).toBeNull();
    let assets = rich;
    for (let i = 0; i < 3; i++) assets = buyFactory(assets, haven, 0)!;
    expect(assets.credits).toBe(100_000 - 6_000);
    expect(buyFactory(assets, haven, 0)).toBeNull();
  });

  it("pays for new machines, gets old ones refunded, and keeps what was made before", () => {
    let assets = buyFactory(rich, haven, 0)!;
    assets = designFactory(assets, "haven", 0, steelMill.layout, 0)!;
    expect(assets.credits).toBe(99_000 - layoutPrice(steelMill.layout));
    assets = storeCargo(assets, "haven", { ferrite: 24 }, 0)!;
    expect(assets.cargo).toEqual({});
    const rebuilt = designFactory(assets, "haven", 0, [], MINUTE)!;
    expect(rebuilt.credits).toBe(99_000);
    expect(rebuilt.stations.haven!.storage).toEqual({ ferrite: 12, steel: 6 });
    expect(designFactory(assets, "haven", 1, [], MINUTE)).toBeNull();
    expect(designFactory({ ...rebuilt, credits: 99 }, "haven", 0, steelMill.layout, MINUTE)).toBeNull();
  });

  it("drops what was begun once no factory makes it any more", () => {
    let assets = buyFactory(rich, haven, 0)!;
    assets = designFactory(assets, "haven", 0, steelMill.layout, 0)!;
    assets = storeCargo(assets, "haven", { ferrite: 24 }, 0)!;
    // Two units of ferrite make one of steel, at 6 per minute.
    const later = 65_000;
    const kept = storeCargo({ ...assets, cargo: { rod: 1 } }, "haven", { rod: 1 }, later)!;
    expect(kept.stations.haven!.storage).toEqual({ ferrite: 11, steel: 6.5, rod: 1 });
    const rebuilt = designFactory(assets, "haven", 0, [], later)!;
    expect(rebuilt.stations.haven!.storage).toEqual({ ferrite: 11, steel: 6 });
  });

  it("switches off and on, which keeps the machines and what was begun", () => {
    let assets = buyFactory(rich, haven, 0)!;
    assets = designFactory(assets, "haven", 0, steelMill.layout, 0)!;
    assets = storeCargo(assets, "haven", { ferrite: 24 }, 0)!;
    expect(switchFactory(assets, "haven", 0, true, 0)).toBeNull();
    expect(switchFactory(assets, "haven", 1, false, 0)).toBeNull();
    const off = switchFactory(assets, "haven", 0, false, 65_000)!;
    expect(off.credits).toBe(assets.credits);
    expect(storageAt(off.stations.haven!, 10 * MINUTE)).toEqual({ ferrite: 11, steel: 6.5 });
    expect(flowWith(off.stations.haven!.factories, { ferrite: 11 }).net).toEqual({});
    // Stays off when it is rebuilt.
    const rebuilt = designFactory(off, "haven", 0, steelMill.layout.slice(0, -1), 2 * MINUTE)!;
    expect(rebuilt.stations.haven!.factories[0]!.off).toBe(true);
    const on = switchFactory(off, "haven", 0, true, 10 * MINUTE)!;
    expect(on.stations.haven!.factories).toEqual([steelMill]);
    expect(storageAt(on.stations.haven!, 11 * MINUTE).steel).toBeCloseTo(12);
  });

  it("moves and sells only what is there and fits", () => {
    const assets: Assets = { ...rich, stations: { haven: { storage: { steel: 90.5 }, factories: [], since: 0 } } };
    expect(storeCargo(assets, "haven", { ferrite: 25 }, 0)).toBeNull();
    expect(loadCargo(assets, "haven", { steel: 77 }, 0)).toBeNull();
    expect(loadCargo(assets, "tether", { steel: 1 }, 0)).toBeNull();
    const loaded = loadCargo(assets, "haven", { steel: 76 }, 0)!;
    expect(loaded.cargo).toEqual({ ferrite: 24, steel: 76 });
    // Nothing makes steel here, so the part of a unit would never be finished.
    expect(loaded.stations.haven!.storage).toEqual({ steel: 14 });
    expect(sellStored(assets, "haven", { steel: 91 }, 0)).toBeNull();
    expect(sellStored(assets, "haven", { steel: 90 }, 0)!.credits).toBe(100_000 + 90 * ITEMS.steel.price);
  });

  it("saves blueprints with ports that are not at an edge, but no other impossible parts", () => {
    const parts = [part("import", 5, 5, 0, "ferrite"), part("belt", 6, 5)];
    expect(parseLayout(parts)).toBeUndefined();
    expect(parseBlueprint({ name: " Ore ", parts })).toEqual({ name: "Ore", parts });
    expect(parseBlueprint({ name: " ", parts })).toBeUndefined();
    expect(parseBlueprint({ name: "Ore", parts: [] })).toBeUndefined();
    expect(parseBlueprint({ name: "Ore", parts: [part("belt", 6, 5), part("belt", 6, 5)] })).toBeUndefined();
    expect(parseBlueprint({ name: "Ore", parts: [part("shipyard", 17, 5)] })).toBeUndefined();
  });

  it("rejects layouts that cannot be built", () => {
    const bad: unknown[] = [
      null,
      "x",
      [null],
      [{}],
      [part("belt", -1, 0)],
      [part("belt", 0.5, 0)],
      [part("belt", 0, 0), part("smelter", 0, 0)],
      [part("shipyard", FLOOR_WIDTH - 3, 0)],
      [part("import", 5, 5, 0, "ferrite")],
      [part("smelter", 0, 0, 0, "rod")],
      [part("belt", 0, 0, 0, "rod")],
      [{ ...part("belt", 0, 0), direction: 4 }],
      [{ ...part("belt", 0, 0), kind: "toString" }],
      [{ ...part("smelter", 0, 0), item: "constructor" }],
    ];
    for (const layout of bad) expect(parseLayout(layout)).toBeUndefined();
    expect(parseLayout([{ ...part("belt", 0, 0), extra: 1 }])).toEqual([part("belt", 0, 0)]);
  });
});

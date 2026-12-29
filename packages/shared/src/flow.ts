import {
  type Direction,
  type Factory,
  floorSquaresOf,
  FLOOR_HEIGHT,
  FLOOR_WIDTH,
  isMachine,
  type Layout,
  type Part,
  squareId,
  squaresBeside,
  STEPS,
  turned,
} from "./factory";
import { type Cargo, inputsOf, ITEM_IDS, type ItemId, ITEMS, productsOf } from "./items";

// Factories are not simulated item by item. Their belts and machines form a network with steady rates, which only
// change when the storage runs out of something. All rates are in units per minute.

/** What a belt, splitter, crossing or port can carry, all items together. */
export const BELT_RATE = 60;

export interface MachineState {
  /** The share of its full speed at which the machine works, 0 to 1. */
  activity: number;
  /** What holds it back: an input, or an output that is not taken away. Null at full speed. */
  limit: ItemId | "output" | null;
}

export interface FactoryFlow {
  /** What each part of the layout carries. Empty for machines. */
  parts: Cargo[];
  /** By index in the layout. Conveyors and machines without a recipe are missing. */
  machines: Map<number, MachineState>;
  /** What gets to each part of the layout, even if it only waits there because nothing takes it. */
  arrivals: ReadonlySet<ItemId>[];
}

export interface StationFlow {
  /** What the storage gains and loses. */
  net: Cargo;
  factories: FactoryFlow[];
}

/**
 * One item on its way from one node to the next. Nodes agree on the flow by telling each other how much they could
 * send at most (`offer`) and how much they could take at most (`want`).
 */
interface Lane {
  offer: number;
  want: number;
  flow: number;
}

/** One item that passes through a conveyor. */
interface Channel {
  item: ItemId;
  /** From the storage. Export ports do not take it, so that nothing goes round in circles. */
  stored: boolean;
  ins: Lane[];
  outs: Lane[];
}

interface Conveyor {
  part: Part;
  factory: number;
  index: number;
  targets: Target[];
  channels: Channel[];
}

interface MachineNode {
  part: Part;
  factory: number;
  index: number;
  item: ItemId;
  /** Units per minute at full speed. */
  output: number;
  inputs: { item: ItemId; rate: number; lanes: Lane[] }[];
  outs: Lane[];
}

type Target =
  | { conveyor: Conveyor }
  | { machine: MachineNode }
  /** A machine without a recipe, by its index. */
  | { idle: number };

/** The storage of one item. */
interface Depot {
  item: ItemId;
  /** From export ports. */
  ins: Lane[];
  /** To import ports. */
  outs: Lane[];
}

interface Network {
  /** Every conveyor comes after those that lead to it. */
  conveyors: Conveyor[];
  /** Every machine comes after those that make its inputs. */
  machines: MachineNode[];
  depots: Map<ItemId, Depot>;
  lanes: Lane[];
}

const solved = new WeakMap<readonly Factory[], Map<string, StationFlow>>();

/**
 * How all factories of a pilot at one station work while the storage lacks some items. `income` is what the storage
 * gets from elsewhere, in units per minute.
 */
export function solveFlow(
  factories: readonly Factory[],
  isEmpty: (item: ItemId) => boolean,
  income: Cargo = {},
): StationFlow {
  let known = solved.get(factories);
  if (!known) {
    known = new Map();
    solved.set(factories, known);
  }
  const imported = new Set<ItemId>();
  for (const { layout, off } of factories) {
    if (off) continue;
    for (const { kind, item } of layout) if (kind === "import" && item) imported.add(item);
  }
  const empty = new Set([...imported].filter(isEmpty).sort());
  const key = `${[...empty].join()} ${JSON.stringify(income)}`;
  let flow = known.get(key);
  if (!flow) {
    flow = solve(factories, empty, income);
    known.set(key, flow);
  }
  return flow;
}

const MAX_ROUNDS = 80;
/** After this many rounds nodes only move half way, in case they keep contradicting each other. */
const PATIENCE = 40;

function solve(factories: readonly Factory[], empty: ReadonlySet<ItemId>, income: Cargo): StationFlow {
  const network = connect(factories);
  const { conveyors, machines, depots, lanes } = network;
  const upstream = [...conveyors].reverse();
  const consumersFirst = [...machines].reverse();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const before = lanes.map(({ offer, want }) => ({ offer, want }));
    for (const depot of depots.values()) {
      negotiateDepot(depot, empty.has(depot.item) ? (income[depot.item] ?? 0) : Infinity);
    }
    for (const conveyor of conveyors) negotiateConveyor(conveyor);
    for (const machine of machines) negotiateMachine(machine);
    for (const machine of consumersFirst) negotiateMachine(machine);
    for (const conveyor of upstream) negotiateConveyor(conveyor);

    if (lanes.every((lane, i) => isSame(lane.offer, before[i]!.offer) && isSame(lane.want, before[i]!.want))) break;
    if (round < PATIENCE) continue;
    lanes.forEach((lane, i) => {
      lane.offer = between(lane.offer, before[i]!.offer);
      lane.want = between(lane.want, before[i]!.want);
    });
  }
  return run(network, factories, empty, income);
}

const isSame = (a: number, b: number) => a === b || Math.abs(a - b) < 1e-9;
const between = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : a);

/** `supply` is what the depot can give away besides what export ports bring. */
function negotiateDepot({ ins, outs }: Depot, supply: number): void {
  for (const lane of ins) lane.want = Infinity;
  offerTo(outs, supply + sumOf(ins, "offer"));
}

function negotiateConveyor({ channels }: Conveyor): void {
  const supplies = channels.map(({ ins }) => sumOf(ins, "offer"));
  const demands = channels.map(({ outs }) => sumOf(outs, "want"));
  // The other items on the belt leave this much room.
  const rooms = openShares(
    BELT_RATE,
    supplies.map((supply, i) => Math.min(supply, demands[i]!)),
  );
  channels.forEach(({ ins, outs }, i) => {
    offerTo(outs, Math.min(rooms[i]!, supplies[i]!));
    askFrom(ins, Math.min(rooms[i]!, demands[i]!));
  });
}

function negotiateMachine({ inputs, output, outs }: MachineNode): void {
  const demand = Math.min(1, sumOf(outs, "want") / output);
  const supplies = inputs.map(({ rate, lanes }) => Math.min(1, sumOf(lanes, "offer") / rate));
  inputs.forEach(({ rate, lanes }, i) => {
    askFrom(lanes, rate * Math.min(demand, ...supplies.filter((_, other) => other !== i)));
  });
  offerTo(outs, output * Math.min(...supplies));
}

function offerTo(outs: readonly Lane[], supply: number): void {
  const shares = openShares(
    supply,
    outs.map(({ want }) => want),
  );
  outs.forEach((lane, i) => (lane.offer = shares[i]!));
}

function askFrom(ins: readonly Lane[], demand: number): void {
  const shares = openShares(
    demand,
    ins.map(({ offer }) => offer),
  );
  ins.forEach((lane, i) => (lane.want = shares[i]!));
}

function sumOf<K extends string>(all: readonly Record<K, number>[], key: K): number {
  let sum = 0;
  for (const one of all) sum += one[key];
  return sum;
}

/** How much of the total each of them would get in an even split where the others take no more than their size. */
function openShares(total: number, sizes: readonly number[]): number[] {
  if (sizes.length === 1) return [total];
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[a]! - sizes[b]!);
  return sizes.map((_, self) => {
    let left = total;
    let count = sizes.length;
    for (const other of order) {
      if (other === self) continue;
      if (sizes[other]! >= left / count) break;
      left -= sizes[other]!;
      count--;
    }
    return left / count;
  });
}

/** Hands out what is there, evenly but to nobody more than they want. */
function distribute(total: number, lanes: readonly Lane[]): void {
  let left = total;
  let count = lanes.length;
  for (const lane of [...lanes].sort((a, b) => a.want - b.want)) {
    lane.flow = Math.min(lane.want, left / count);
    left -= lane.flow;
    count--;
  }
}

/**
 * Follows the agreed rates from the minerals to the finished products. Even if the nodes could not agree, nothing comes
 * out that did not go in.
 */
function run(
  network: Network,
  factories: readonly Factory[],
  empty: ReadonlySet<ItemId>,
  income: Cargo,
): StationFlow {
  const lacking = new Set([...empty].filter((item) => !income[item]));
  const result: StationFlow = {
    net: {},
    factories: factories.map(({ layout, off }) => ({
      parts: layout.map(() => ({})),
      machines: new Map(),
      arrivals: off ? layout.map(() => new Set()) : arrivalsOf(layout, lacking),
    })),
  };
  const carry = (item: ItemId, stored: boolean) => {
    for (const { channels, factory, index } of network.conveyors) {
      const channel = channels.find((candidate) => candidate.item === item && candidate.stored === stored);
      if (!channel) continue;
      const total = sumOf(channel.ins, "flow");
      distribute(total, channel.outs);
      const carried = result.factories[factory]!.parts[index]!;
      if (total > 1e-6) carried[item] = (carried[item] ?? 0) + total;
    }
  };

  // Ordered so that whatever makes an item comes before whatever uses it.
  for (const item of ITEM_IDS) {
    for (const machine of network.machines) if (machine.item === item) runMachine(machine, result);
    carry(item, false);
    const depot = network.depots.get(item);
    const received = income[item] ?? 0;
    if (!depot) {
      if (received) result.net[item] = received;
      continue;
    }
    const gained = received + sumOf(depot.ins, "flow");
    distribute(empty.has(item) ? gained : Infinity, depot.outs);
    carry(item, true);
    const net = gained - sumOf(depot.outs, "flow");
    // Of an empty item nothing can be taken, and rounding errors must not pile up.
    if (net > 1e-6 || (net < -1e-6 && !empty.has(item))) result.net[item] = Math.round(net * 1e9) / 1e9;
  }
  return result;
}

function runMachine({ factory, index, inputs, output, outs }: MachineNode, result: StationFlow): void {
  const activity = Math.min(1, ...inputs.map(({ rate, lanes }) => sumOf(lanes, "flow") / rate));
  distribute(output * activity, outs);

  let limit: MachineState["limit"] = null;
  if (activity < 1 - 1e-6) {
    // What it takes depends on everything else, so look at what it could get.
    limit = "output";
    let lowest = Math.min(1, sumOf(outs, "want") / output) - 1e-6;
    for (const { item, rate, lanes } of inputs) {
      const supply = sumOf(lanes, "offer") / rate;
      if (supply < lowest) [lowest, limit] = [supply, item];
    }
  }
  result.factories[factory]!.machines.set(index, { activity: Math.round(activity * 1e6) / 1e6, limit });
}

function connect(factories: readonly Factory[]): Network {
  const network: Network = { conveyors: [], machines: [], depots: new Map(), lanes: [] };
  const outlets = new Map<MachineNode, readonly Target[]>();
  factories.forEach(({ layout, off }, factory) => {
    // Nothing moves in a factory that is switched off.
    if (off) return;
    const floor = new Floor(layout, factory);
    network.conveyors.push(...floor.finished.reverse());
    network.machines.push(...floor.machines);
    for (const machine of floor.machines) outlets.set(machine, floor.outlets.get(machine) ?? []);
  });
  network.machines.sort((a, b) => ITEMS[a.item].tier - ITEMS[b.item].tier);

  const newLane = (): Lane => {
    // Everybody is optimistic at first.
    const lane: Lane = { offer: Infinity, want: Infinity, flow: 0 };
    network.lanes.push(lane);
    return lane;
  };
  const depotOf = (item: ItemId): Depot => {
    let depot = network.depots.get(item);
    if (!depot) {
      depot = { item, ins: [], outs: [] };
      network.depots.set(item, depot);
    }
    return depot;
  };

  /** Lets an item go to a target, and from there to wherever it can. Null if nothing there takes it. */
  const send = (item: ItemId, stored: boolean, target: Target): Lane | null => {
    if ("idle" in target) return null;
    if ("machine" in target) {
      const input = target.machine.inputs.find((candidate) => candidate.item === item);
      if (!input) return null;
      const lane = newLane();
      input.lanes.push(lane);
      return lane;
    }
    const { part, targets, channels } = target.conveyor;
    if (part.kind === "export" && stored) return null;
    let channel = channels.find((candidate) => candidate.item === item && candidate.stored === stored);
    if (!channel) {
      channel = { item, stored, ins: [], outs: [] };
      channels.push(channel);
      if (part.kind === "export") {
        const out = newLane();
        channel.outs.push(out);
        depotOf(item).ins.push(out);
      }
      for (const next of targets) {
        const out = send(item, stored, next);
        if (out) channel.outs.push(out);
      }
    }
    if (channel.outs.length === 0) return null;
    const lane = newLane();
    channel.ins.push(lane);
    return lane;
  };

  for (const conveyor of network.conveyors) {
    const { kind, item } = conveyor.part;
    const lane = kind === "import" && item && send(item, true, { conveyor });
    if (lane) depotOf(item).outs.push(lane);
  }
  for (const machine of network.machines) {
    for (const target of outlets.get(machine) ?? []) {
      const out = send(machine.item, false, target);
      if (out) machine.outs.push(out);
    }
  }
  for (const conveyor of network.conveyors) {
    conveyor.channels = conveyor.channels.filter(({ outs }) => outs.length > 0);
  }
  return network;
}

/** What gets to each part of a layout. Machines pass on their product once they get everything that it needs. */
function arrivalsOf(layout: Layout, empty: ReadonlySet<ItemId> = new Set()): Set<ItemId>[] {
  const floor = new Floor(layout, 0);
  const arrivals = layout.map(() => new Set<ItemId>());
  // Both belts of a crossing are the same part.
  const passed = new Map<Conveyor, Set<ItemId>>();
  const send = (item: ItemId, target: Target) => {
    if ("conveyor" in target) {
      const { conveyor } = target;
      const items = passed.get(conveyor) ?? new Set();
      if (items.has(item)) return;
      passed.set(conveyor, items.add(item));
      arrivals[conveyor.index]!.add(item);
      for (const next of conveyor.targets) send(item, next);
      return;
    }
    const arrived = arrivals["idle" in target ? target.idle : target.machine.index]!;
    if (arrived.has(item)) return;
    arrived.add(item);
    if ("idle" in target || !target.machine.inputs.every((input) => arrived.has(input.item))) return;
    for (const next of floor.outlets.get(target.machine) ?? []) send(target.machine.item, next);
  };
  for (const conveyor of floor.finished) {
    const { kind, item } = conveyor.part;
    if (kind === "import" && item && !empty.has(item)) send(item, { conveyor });
  }
  return arrivals;
}

/**
 * The items that factories can take from the storage or add to it, whether they do so at the moment or not. Those that
 * are switched off count as well.
 */
export function itemsHandled(factories: readonly Factory[]): Set<ItemId> {
  const items = new Set<ItemId>();
  for (const { layout } of factories) {
    const arrivals = arrivalsOf(layout);
    layout.forEach(({ kind, item }, index) => {
      if (kind === "import" && item) items.add(item);
      if (kind === "export") for (const arrived of arrivals[index]!) items.add(arrived);
    });
  }
  return items;
}

/**
 * Lets machines make something from what newly gets to them, compared to the layout before a change. A recipe that was
 * already set stays unless another one uses more of what is there. Returns the same layout if nothing changes.
 */
export function chooseRecipes(layout: Layout, before: Layout): Layout {
  const keyOf = ({ kind, x, y }: Part) => `${kind}:${x}:${y}`;
  const arrivedBefore = arrivalsOf(before);
  const known = new Map(before.map((part, i) => [keyOf(part), arrivedBefore[i]!]));
  let current = layout;
  // Each recipe can bring something new to the next machine.
  for (let round = 0; round <= layout.length; round++) {
    const arrivals = arrivalsOf(current);
    const next = current.map((part, i) => {
      if (!isMachine(part.kind)) return part;
      const arrived = arrivals[i]!;
      const usedBy = (id: ItemId | null) => {
        const recipe = id && ITEMS[id].recipe;
        const inputs = recipe ? inputsOf(recipe).map(([item]) => item) : [];
        return { inputs, count: inputs.filter((item) => arrived.has(item)).length };
      };
      const own = usedBy(part.item);
      const seen = known.get(keyOf(part));
      if ([...arrived].every((item) => seen?.has(item) || own.inputs.includes(item))) return part;
      let best = { item: part.item, ...own };
      for (const item of productsOf(part.kind)) {
        const { inputs, count } = usedBy(item);
        const lacksLess = count === best.count && best.item !== part.item && inputs.length < best.inputs.length;
        if (count > best.count || lacksLess) best = { item, inputs, count };
      }
      return best.item === part.item ? part : { ...part, item: best.item };
    });
    if (next.every((part, i) => part === current[i])) break;
    current = next;
  }
  return current;
}

/** Finds out which part of a factory leads to which. */
class Floor {
  readonly machines: MachineNode[] = [];
  readonly outlets = new Map<MachineNode, readonly Target[]>();
  /** Every conveyor comes before those that lead to it. */
  readonly finished: Conveyor[] = [];
  private readonly indexBySquare = new Map<number, number>();
  /** By index, and for crossings also by direction: they are separate belts. */
  private readonly nodes = new Map<string, Target>();
  /** On the way to the conveyor that is being connected. */
  private readonly path = new Set<Conveyor>();

  constructor(
    private readonly layout: readonly Part[],
    private readonly factory: number,
  ) {
    layout.forEach((part, index) => {
      for (const square of floorSquaresOf(part)) this.indexBySquare.set(square, index);
    });
    layout.forEach((part, index) => {
      // Crossings are found from what leads to them.
      if (part.kind !== "crossing") this.nodeOf(index, part.direction);
    });
    for (const machine of this.machines) {
      const { part } = machine;
      const targets = squaresBeside(part, part.direction).map((square) => this.targetAt(square, part.direction));
      this.outlets.set(
        machine,
        targets.filter((target) => target !== null),
      );
    }
  }

  private nodeOf(index: number, heading: Direction): Target {
    const part = this.layout[index]!;
    const key = part.kind === "crossing" ? `${index}:${heading}` : `${index}`;
    const known = this.nodes.get(key);
    if (known) return known;
    if (!isMachine(part.kind)) {
      const conveyor: Conveyor = { part, factory: this.factory, index, targets: [], channels: [] };
      const node = { conveyor };
      this.nodes.set(key, node);
      this.follow(conveyor, heading);
      return node;
    }
    const recipe = part.item && ITEMS[part.item].recipe;
    if (!recipe) return { idle: index };
    const perMinute = 60 / recipe.seconds;
    const machine: MachineNode = {
      part,
      factory: this.factory,
      index,
      item: part.item!,
      output: recipe.output * perMinute,
      inputs: inputsOf(recipe).map(([item, units]) => ({ item, rate: units * perMinute, lanes: [] })),
      outs: [],
    };
    const node = { machine };
    this.nodes.set(key, node);
    this.machines.push(machine);
    return node;
  }

  private follow(conveyor: Conveyor, heading: Direction): void {
    const { kind, x, y, direction } = conveyor.part;
    let headings: Direction[] = [direction];
    if (kind === "splitter") headings = [direction, turned(direction, 1), turned(direction, -1)];
    else if (kind === "crossing") headings = [heading];
    else if (kind === "export") headings = [];
    this.path.add(conveyor);
    for (const next of headings) {
      const target = this.targetAt({ x: x + STEPS[next].x, y: y + STEPS[next].y }, next);
      // Belts that lead back to themselves end there.
      if (target && !("conveyor" in target && this.path.has(target.conveyor))) conveyor.targets.push(target);
    }
    this.path.delete(conveyor);
    this.finished.push(conveyor);
  }

  /** What takes the items that arrive at a square in this direction. */
  private targetAt({ x, y }: { x: number; y: number }, heading: Direction): Target | null {
    if (x < 0 || y < 0 || x >= FLOOR_WIDTH || y >= FLOOR_HEIGHT) return null;
    const index = this.indexBySquare.get(squareId(x, y));
    if (index === undefined) return null;
    const { kind, direction } = this.layout[index]!;
    if (kind === "import") return null;
    // Nothing enters a belt or a splitter against its direction.
    if ((kind === "belt" || kind === "splitter") && direction === turned(heading, 2)) return null;
    // Machines take what comes from behind.
    if (isMachine(kind) && direction !== heading) return null;
    return this.nodeOf(index, heading);
  }
}

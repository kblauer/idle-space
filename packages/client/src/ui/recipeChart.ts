import { inputsOf, ITEM_IDS, type ItemId, ITEMS, type Production, productionOf } from "@idle/shared";

/** In pixels. */
export const STEP_WIDTH = 134;
export const STEP_HEIGHT = 66;
const COLUMN = STEP_WIDTH + 50;
const MARGIN = 14;
/** Between the lines that lead into the same step. */
const LINE_GAP = 20;

/** An item in the column of its tier, or its line passing through a later column on the way to where it is used. */
interface Slot {
  item: ItemId;
  column: number;
  passing: boolean;
  /** Of its middle. */
  y: number;
}

export interface ChartStep extends Production {
  item: ItemId;
  x: number;
  y: number;
}

export interface ChartLine {
  key: string;
  /** What moves along it. */
  item: ItemId;
  path: string;
  /** Where it reaches the next step, and the units used per cycle there. Missing where it only passes a column. */
  end?: { x: number; y: number; units: number };
}

export interface RecipeChart {
  width: number;
  height: number;
  steps: ChartStep[];
  lines: ChartLine[];
}

const charts = new Map<ItemId, RecipeChart>();

/** How an item is made, from the minerals on the left to the item on the right. */
export function chartOf(product: ItemId): RecipeChart {
  let chart = charts.get(product);
  if (!chart) charts.set(product, (chart = createChart(product)));
  return chart;
}

function createChart(product: ItemId): RecipeChart {
  const production = productionOf(product);
  const items = ITEM_IDS.filter((id) => production.has(id));
  const inputs = (id: ItemId) => (ITEMS[id].recipe ? inputsOf(ITEMS[id].recipe) : []);
  const columns: Slot[][] = Array.from({ length: ITEMS[product].tier + 1 }, () => []);
  const slots = new Map<string, Slot>();
  const slotAt = (item: ItemId, column: number) => slots.get(`${item}:${column}`)!;
  for (const item of items) {
    const { tier } = ITEMS[item];
    const users = items.filter((user) => inputs(user).some(([input]) => input === item));
    const last = Math.max(tier, ...users.map((user) => ITEMS[user].tier - 1));
    for (let column = tier; column <= last; column++) {
      const slot = { item, column, passing: column > tier, y: 0 };
      slots.set(`${item}:${column}`, slot);
      columns[column]!.push(slot);
    }
  }
  const links: [Slot, Slot][] = [];
  for (const slot of slots.values()) {
    if (slot.passing) links.push([slotAt(slot.item, slot.column - 1), slot]);
    else for (const [input] of inputs(slot.item)) links.push([slotAt(input, slot.column - 1), slot]);
  }

  arrange(columns, links);

  const top = Math.min(...[...slots.values()].map(({ y }) => y)) - STEP_HEIGHT / 2 - MARGIN;
  for (const slot of slots.values()) slot.y -= top;
  const left = (column: number) => MARGIN + column * COLUMN;
  const lines: ChartLine[] = [];
  const lead = (from: Slot, x: number, y: number) => {
    const start = left(from.column) + STEP_WIDTH;
    const bend = (x - start) / 2;
    return `M${start} ${from.y}C${start + bend} ${from.y} ${x - bend} ${y} ${x} ${y}`;
  };
  for (const slot of slots.values()) {
    const x = left(slot.column);
    if (slot.passing) {
      const path = `${lead(slotAt(slot.item, slot.column - 1), x, slot.y)}H${x + STEP_WIDTH}`;
      lines.push({ key: `${slot.item}:${slot.column}`, item: slot.item, path });
      continue;
    }
    // In the order of where they come from, so that they do not cross at the end.
    const sources = inputs(slot.item)
      .map(([input, units]) => ({ from: slotAt(input, slot.column - 1), units }))
      .sort((a, b) => a.from.y - b.from.y);
    sources.forEach(({ from, units }, i) => {
      const y = slot.y + (i - (sources.length - 1) / 2) * LINE_GAP;
      lines.push({ key: `${from.item}>${slot.item}`, item: from.item, path: lead(from, x, y), end: { x, y, units } });
    });
  }
  return {
    width: left(columns.length - 1) + STEP_WIDTH + MARGIN,
    height: Math.max(...[...slots.values()].map(({ y }) => y)) + STEP_HEIGHT / 2 + MARGIN,
    steps: [...slots.values()]
      .filter(({ passing }) => !passing)
      .map(({ item, column, y }) => ({ item, x: left(column), y: y - STEP_HEIGHT / 2, ...production.get(item)! })),
    lines,
  };
}

/** Orders each column so that few lines cross, and moves everything close to what it is connected with. */
function arrange(columns: Slot[][], links: readonly [Slot, Slot][]): void {
  const neighbours = new Map<Slot, Slot[]>();
  for (const [from, to] of links) {
    neighbours.set(from, [...(neighbours.get(from) ?? []), to]);
    neighbours.set(to, [...(neighbours.get(to) ?? []), from]);
  }
  const wanted = (slot: Slot, side: number) => {
    const near = (neighbours.get(slot) ?? []).filter(({ column }) => side === 0 || column === slot.column + side);
    return near.length > 0 ? near.reduce((sum, { y }) => sum + y, 0) / near.length : slot.y;
  };
  const settle = (column: readonly Slot[], targets: readonly number[]) => {
    column.forEach((slot, i) => {
      const above = column[i - 1];
      slot.y = above ? Math.max(targets[i]!, above.y + distance(above, slot)) : targets[i]!;
    });
    // Pushing only goes down, so the column as a whole moves back up.
    const shift = column.reduce((sum, { y }, i) => sum + targets[i]! - y, 0) / column.length;
    for (const slot of column) slot.y += shift;
  };
  for (const column of columns) settle(column, column.map(() => 0));

  let best = { crossings: Infinity, orders: columns.map((column) => [...column]) };
  for (let round = 0; round < 12; round++) {
    const side = round % 2 === 0 ? -1 : 1;
    for (const column of side < 0 ? columns : columns.toReversed()) {
      const targets = new Map(column.map((slot) => [slot, wanted(slot, side)]));
      column.sort((a, b) => targets.get(a)! - targets.get(b)!);
      settle(column, column.map((slot) => targets.get(slot)!));
    }
    const crossings = countCrossings(links);
    if (crossings < best.crossings) best = { crossings, orders: columns.map((column) => [...column]) };
  }
  for (const order of best.orders) settle(order, order.map(() => 0));
  for (let round = 0; round < 12; round++) {
    for (const order of round % 2 === 0 ? best.orders : best.orders.toReversed()) {
      settle(order, order.map((slot) => wanted(slot, 0)));
    }
  }
}

/** Between the middles of two slots, one above the other. */
function distance(a: Slot, b: Slot): number {
  const space = ({ passing }: Slot) => (passing ? 10 : STEP_HEIGHT / 2 + 8);
  return space(a) + space(b);
}

function countCrossings(links: readonly [Slot, Slot][]): number {
  let crossings = 0;
  links.forEach(([from, to], i) => {
    for (const [otherFrom, otherTo] of links.slice(i + 1)) {
      if (from.column === otherFrom.column && (from.y - otherFrom.y) * (to.y - otherTo.y) < 0) crossings++;
    }
  });
  return crossings;
}

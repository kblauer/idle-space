import {
  type Direction,
  type Factory,
  floorSquaresOf,
  FLOOR_HEIGHT,
  FLOOR_WIDTH,
  isMachine,
  type Layout,
  type Part,
  type PartKind,
  sizeOf,
  type Square,
  squareId,
  STEPS,
  suitsFloor,
  turned,
} from "@idle/shared";
import { create } from "zustand";
import type { FactoryRef } from "./state";

interface Draft {
  /** Missing when there is nothing but what is built. */
  layout?: Layout;
  /** What undo and redo lead to, the next one last. */
  past: readonly Layout[];
  future: readonly Layout[];
}

const NO_DRAFT: Draft = { past: [], future: [] };
const MAX_STEPS = 200;
/** Designs that are not built yet, by factory. They are kept while the editor is closed. */
const useDrafts = create<Record<string, Draft>>()(() => ({}));
const keyOf = ({ stationId, index }: FactoryRef) => `${stationId}:${index}`;

export function useDraft(factory: FactoryRef): Draft {
  return useDrafts((drafts) => drafts[keyOf(factory)] ?? NO_DRAFT);
}

export function draftOf(factory: FactoryRef): Draft {
  return useDrafts.getState()[keyOf(factory)] ?? NO_DRAFT;
}

/** `before` is what undo returns to. Without it, the change belongs to the step before. */
export function setDraft(factory: FactoryRef, layout: Layout | undefined, before?: Layout): void {
  const { past } = draftOf(factory);
  const next = { layout, past: before ? [...past, before].slice(-MAX_STEPS) : past, future: [] };
  useDrafts.setState({ [keyOf(factory)]: next });
}

export function undo(factory: FactoryRef, current: Layout): void {
  const { past, future } = draftOf(factory);
  const layout = past.at(-1);
  if (layout) useDrafts.setState({ [keyOf(factory)]: { layout, past: past.slice(0, -1), future: [...future, current] } });
}

export function redo(factory: FactoryRef, current: Layout): void {
  const { past, future } = draftOf(factory);
  const layout = future.at(-1);
  if (layout) useDrafts.setState({ [keyOf(factory)]: { layout, past: [...past, current], future: future.slice(0, -1) } });
}

/** What was last copied, from the top left corner of the floor. Can be pasted into other factories. */
export const useClipboard = create<{ parts: Layout | null }>()(() => ({ parts: null }));

const plans = new WeakMap<Layout, readonly Factory[]>();

/** The factories with the draft of one of them. The same array for the same draft, by which the solver knows it. */
export function withDraft(factories: readonly Factory[], index: number, draft: Layout): readonly Factory[] {
  let plan = plans.get(draft);
  if (!plan || factories.some((factory, i) => i !== index && factory !== plan![i])) {
    plan = factories.with(index, { layout: draft });
    plans.set(draft, plan);
  }
  return plan;
}

/** Whether both have the same parts, no matter in which order they were placed. */
export function isSameLayout(a: Layout, b: Layout): boolean {
  if (a === b) return true;
  const describe = (layout: Layout) =>
    layout
      .map(({ kind, x, y, direction, item }) => [squareId(x, y), kind, direction, item].join())
      .sort()
      .join(";");
  return a.length === b.length && describe(a) === describe(b);
}

export function covers(part: Part, { x, y }: Square): boolean {
  const size = sizeOf(part.kind);
  return x >= part.x && x < part.x + size && y >= part.y && y < part.y + size;
}

export function partAt(layout: Layout, square: Square): Part | undefined {
  return layout.find((part) => covers(part, square));
}

export function replacePart(layout: Layout, old: Part, part: Part): Layout {
  return layout.map((other) => (other === old ? part : other));
}

export function removeAt(layout: Layout, square: Square): Layout {
  const part = partAt(layout, square);
  return part ? layout.filter((other) => other !== part) : layout;
}

/** Null when a machine is in the way or the part cannot be there. Belts and ports are replaced. */
export function placePart(layout: Layout, part: Part): Layout | null {
  return placeParts(layout, [part]);
}

/** The same for several parts, all or none. */
export function placeParts(layout: Layout, parts: Layout): Layout | null {
  if (parts.length === 0 || !parts.every(suitsFloor)) return null;
  const covered = new Set(parts.flatMap(floorSquaresOf));
  const inTheWay = (other: Part) => floorSquaresOf(other).some((square) => covered.has(square));
  if (layout.some((other) => isMachine(other.kind) && inTheWay(other))) return null;
  return [...layout.filter((other) => !inTheWay(other)), ...parts];
}

/** Without the parts that are at the same places as these. */
export function removeParts(layout: Layout, parts: Layout): Layout {
  const squares = new Set(parts.map(({ x, y }) => squareId(x, y)));
  return layout.filter(({ x, y }) => !squares.has(squareId(x, y)));
}

/** Without ports that are not at the edge. */
export function withoutStrayPorts(parts: Layout): Layout {
  return parts.filter((part) => (part.kind !== "import" && part.kind !== "export") || suitsFloor(part));
}

/** The parts at some squares, each once. */
export function partsAt(layout: Layout, squares: readonly Square[]): Layout {
  return layout.filter((part) => squares.some((square) => covers(part, square)));
}

export interface Box extends Square {
  width: number;
  height: number;
}

export function boxBetween(a: Square, b: Square): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

/** What is at least partly in the box. */
export function partsIn(layout: Layout, box: Box): Layout {
  return layout.filter(({ kind, x, y }) => {
    const size = sizeOf(kind);
    return x < box.x + box.width && y < box.y + box.height && x + size > box.x && y + size > box.y;
  });
}

/** The smallest box around all parts. */
export function boxAround(parts: Layout): Box {
  const x = Math.min(...parts.map((part) => part.x));
  const y = Math.min(...parts.map((part) => part.y));
  return {
    x,
    y,
    width: Math.max(...parts.map((part) => part.x + sizeOf(part.kind))) - x,
    height: Math.max(...parts.map((part) => part.y + sizeOf(part.kind))) - y,
  };
}

/** Moves the box around all parts to a square, or as close as the floor allows. */
export function movedParts(parts: Layout, to: Square): Layout {
  if (parts.length === 1) return [movedPart(parts[0]!, to)];
  const box = boxAround(parts);
  const dx = Math.max(0, Math.min(FLOOR_WIDTH - box.width, to.x)) - box.x;
  const dy = Math.max(0, Math.min(FLOOR_HEIGHT - box.height, to.y)) - box.y;
  return parts.map((part) => {
    const moved = { ...part, x: part.x + dx, y: part.y + dy };
    return part.kind === "import" && leadsAway(moved) ? { ...moved, direction: inwards(moved)! } : moved;
  });
}

/** From the top left corner of the floor. */
export function atCorner(parts: Layout): Layout {
  const { x, y } = boxAround(parts);
  return parts.map((part) => ({ ...part, x: part.x - x, y: part.y - y }));
}

/** Turns parts as a whole. The top left corner of the box around them stays. */
export function turnedParts(parts: Layout, by: 1 | -1): Layout {
  const box = boxAround(parts);
  return parts.map((part) => {
    const size = sizeOf(part.kind);
    const x = part.x - box.x;
    const y = part.y - box.y;
    return {
      ...part,
      x: box.x + (by === 1 ? box.height - y - size : y),
      y: box.y + (by === 1 ? x : box.width - x - size),
      direction: turned(part.direction, by),
    };
  });
}

/** A new part around a square, moved so that it is on the floor. */
export function partAround(kind: PartKind, { x, y }: Square, direction: Direction, item: Part["item"]): Part {
  const size = sizeOf(kind);
  const offset = Math.floor((size - 1) / 2);
  const part: Part = {
    kind,
    x: Math.min(FLOOR_WIDTH - size, Math.max(0, x - offset)),
    y: Math.min(FLOOR_HEIGHT - size, Math.max(0, y - offset)),
    direction,
    item,
  };
  return kind === "import" ? { ...part, direction: inwards(part) ?? direction } : part;
}

/** The same part somewhere else on the floor. */
function movedPart(part: Part, { x, y }: Square): Part {
  const size = sizeOf(part.kind);
  const moved = {
    ...part,
    x: Math.min(FLOOR_WIDTH - size, Math.max(0, x)),
    y: Math.min(FLOOR_HEIGHT - size, Math.max(0, y)),
  };
  // A port at another side of the floor must lead inwards from there.
  if (part.kind !== "import" || inwards(moved) === inwards(part)) return moved;
  return { ...moved, direction: inwards(moved) ?? part.direction };
}

/** Whether a port at the edge leads off the floor. */
function leadsAway(part: Part): boolean {
  const step = STEPS[part.direction];
  const x = part.x + step.x;
  const y = part.y + step.y;
  return inwards(part) !== undefined && (x < 0 || y < 0 || x >= FLOOR_WIDTH || y >= FLOOR_HEIGHT);
}

function inwards({ x, y }: Square): Direction | undefined {
  if (x === 0) return 0;
  if (x === FLOOR_WIDTH - 1) return 2;
  if (y === 0) return 1;
  if (y === FLOOR_HEIGHT - 1) return 3;
  return undefined;
}

/** The squares from one to another, one step at a time. Excludes the first. */
export function squaresBetween(from: Square, to: Square): Square[] {
  const squares: Square[] = [];
  let { x, y } = from;
  while (x !== to.x || y !== to.y) {
    if (Math.abs(to.x - x) >= Math.abs(to.y - y)) x += Math.sign(to.x - x);
    else y += Math.sign(to.y - y);
    squares.push({ x, y });
  }
  return squares;
}

export function directionOf(from: Square, to: Square): Direction {
  return STEPS.findIndex((step) => from.x + step.x === to.x && from.y + step.y === to.y) as Direction;
}

/**
 * Leads a belt from a square to the next one. `previous` is the direction in which the first one was reached: going
 * straight over another belt makes a crossing. What is already on the second square stays.
 */
export function leadBelt(layout: Layout, from: Square, to: Square, previous: Direction | null): Layout {
  const direction = directionOf(from, to);
  const start = partAt(layout, from);
  let next = layout;
  if (start?.kind === "belt" || start?.kind === "import") {
    const across = start.kind === "belt" && previous === direction && start.direction % 2 !== direction % 2;
    next = replacePart(layout, start, { ...start, kind: across ? "crossing" : start.kind, direction });
  }
  return partAt(next, to) ? next : [...next, { kind: "belt", ...to, direction, item: null }];
}

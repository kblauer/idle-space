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
} from "@idle/shared";
import { create } from "zustand";
import type { FactoryRef } from "./state";

/** Designs that are not built yet, by factory. They are kept while the editor is closed. */
const useDrafts = create<Record<string, Layout>>()(() => ({}));
const keyOf = ({ stationId, index }: FactoryRef) => `${stationId}:${index}`;

export function useDraft(factory: FactoryRef): Layout | undefined {
  return useDrafts((drafts) => drafts[keyOf(factory)]);
}

export function draftOf(factory: FactoryRef): Layout | undefined {
  return useDrafts.getState()[keyOf(factory)];
}

export function setDraft(factory: FactoryRef, layout: Layout): void {
  useDrafts.setState({ [keyOf(factory)]: layout });
}

export function dropDraft(factory: FactoryRef): void {
  const rest = { ...useDrafts.getState() };
  delete rest[keyOf(factory)];
  useDrafts.setState(rest, true);
}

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
  if (!suitsFloor(part)) return null;
  const covered = new Set(floorSquaresOf(part));
  const inTheWay = (other: Part) => floorSquaresOf(other).some((square) => covered.has(square));
  if (layout.some((other) => isMachine(other.kind) && inTheWay(other))) return null;
  return [...layout.filter((other) => !inTheWay(other)), part];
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
export function movedPart(part: Part, { x, y }: Square): Part {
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

import { isItemId, type ItemId, ITEMS, type MachineId, MACHINES } from "./items";
import type { StationSize } from "./universe";

/** Squares of every factory floor. */
export const FLOOR_WIDTH = 20;
export const FLOOR_HEIGHT = 14;

/** How many factories each pilot can own at a station. */
export const FACTORY_LIMITS: Readonly<Record<StationSize, number>> = { small: 2, medium: 3, large: 5 };
const FACTORY_PRICE = 1_000;

/** Every further factory at the same station costs more. */
export function factoryPrice(owned: number): number {
  return FACTORY_PRICE * (owned + 1);
}

/** Right, down, left, up. */
export type Direction = 0 | 1 | 2 | 3;
export const STEPS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

export function turned(direction: Direction, by: number): Direction {
  return ((direction + by + 4) % 4) as Direction;
}

export const CONVEYOR_IDS = ["belt", "splitter", "crossing", "import", "export"] as const;
/**
 * - `belt` moves items one square ahead. Several belts can lead into one.
 * - `splitter` divides what arrives between the squares ahead and to its sides, by what they can use.
 * - `crossing` lets two belts cross.
 * - `import` puts an item from the station's storage onto a belt, `export` puts what arrives into the storage. Both
 *   must be at the edge of the floor.
 */
export type ConveyorId = (typeof CONVEYOR_IDS)[number];
export type PartKind = ConveyorId | MachineId;

export interface Part {
  kind: PartKind;
  /** Its top left square. */
  x: number;
  y: number;
  /** Where its output goes. */
  direction: Direction;
  /** What an import port takes from the storage, or what a machine makes. */
  item: ItemId | null;
}

export type Layout = readonly Part[];

export interface Factory {
  layout: Layout;
}

export function isMachine(kind: string): kind is MachineId {
  return Object.hasOwn(MACHINES, kind);
}

/** Squares along each side. */
export function sizeOf(kind: PartKind): number {
  return isMachine(kind) ? MACHINES[kind].size : 1;
}

/** Numbers the squares of a floor, row by row. */
export function squareId(x: number, y: number): number {
  return y * FLOOR_WIDTH + x;
}

/** The ids of all squares that a part covers. */
export function floorSquaresOf({ kind, x, y }: Part): number[] {
  const size = sizeOf(kind);
  return Array.from({ length: size * size }, (_, i) => squareId(x + (i % size), y + Math.floor(i / size)));
}

/** The square outside of the part that its output goes to. Machines have one outlet, near the middle of a side. */
export function outletOf({ kind, x, y, direction }: Part): { x: number; y: number } {
  const size = sizeOf(kind);
  const along = Math.floor((size - 1) / 2);
  switch (direction) {
    case 0:
      return { x: x + size, y: y + along };
    case 1:
      return { x: x + size - 1 - along, y: y + size };
    case 2:
      return { x: x - 1, y: y + size - 1 - along };
    case 3:
      return { x: x + along, y: y - 1 };
  }
}

/** Whether a part may stand where it is, apart from others in the way. */
export function suitsFloor({ kind, x, y }: Part): boolean {
  const size = sizeOf(kind);
  if (x < 0 || y < 0 || x + size > FLOOR_WIDTH || y + size > FLOOR_HEIGHT) return false;
  if (kind !== "import" && kind !== "export") return true;
  return x === 0 || y === 0 || x === FLOOR_WIDTH - 1 || y === FLOOR_HEIGHT - 1;
}

/** What all machines together cost. Belts and ports are free. */
export function layoutPrice(layout: Layout): number {
  return layout.reduce((sum, { kind }) => sum + (isMachine(kind) ? MACHINES[kind].price : 0), 0);
}

/** Returns a layout that can be built, or undefined. */
export function parseLayout(value: unknown): Part[] | undefined {
  if (!Array.isArray(value) || value.length > FLOOR_WIDTH * FLOOR_HEIGHT) return undefined;
  const taken = new Set<number>();
  const layout: Part[] = [];
  for (const entry of value as unknown[]) {
    const part = parsePart(entry);
    if (!part || !suitsFloor(part)) return undefined;
    for (const square of floorSquaresOf(part)) {
      if (taken.has(square)) return undefined;
      taken.add(square);
    }
    layout.push(part);
  }
  return layout;
}

function isPartKind(kind: unknown): kind is PartKind {
  return typeof kind === "string" && (isMachine(kind) || (CONVEYOR_IDS as readonly string[]).includes(kind));
}

function isDirection(value: unknown): value is Direction {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

function parsePart(value: unknown): Part | undefined {
  const { kind, x, y, direction, item } = (value ?? {}) as Record<string, unknown>;
  if (!isPartKind(kind) || !Number.isInteger(x) || !Number.isInteger(y)) return undefined;
  if (!isDirection(direction)) return undefined;
  const part: Omit<Part, "item"> = { kind, x: x as number, y: y as number, direction };
  if (item === null) return { ...part, item: null };
  if (!isItemId(item)) return undefined;
  const allowed = isMachine(kind) ? ITEMS[item].recipe?.machine === kind : kind === "import";
  return allowed ? { ...part, item } : undefined;
}

import {
  type Direction,
  FLOOR_HEIGHT,
  FLOOR_WIDTH,
  floorSquaresOf,
  isMachine,
  type Layout,
  outletOf,
  type Part,
  type Square,
  squareId,
  STEPS,
  turned,
} from "@idle/shared";

/** The part on each square, by the id of the square. */
export type FloorGrid = ReadonlyMap<number, Part>;

export function gridOf(layout: Layout): FloorGrid {
  return new Map(layout.flatMap((part) => floorSquaresOf(part).map((square) => [square, part] as const)));
}

/** The line that items follow over a part that leads to the right. Bent ones come from above or below. */
export const TRACKS = {
  straight: "M-0.5 0H0.5",
  fromAbove: "M0 -0.5A0.5 0.5 0 0 0 0.5 0",
  fromBelow: "M0 0.5A0.5 0.5 0 0 1 0.5 0",
} as const;
export type Track = keyof typeof TRACKS;

/** A belt is bent when its only supply comes from one side. */
export function trackOf(grid: FloorGrid, { kind, x, y, direction }: Part): Track {
  if (kind !== "belt" || isFed(grid, { x, y }, direction)) return "straight";
  const above = isFed(grid, { x, y }, turned(direction, 1));
  const below = isFed(grid, { x, y }, turned(direction, -1));
  if (above === below) return "straight";
  return above ? "fromAbove" : "fromBelow";
}

/** Whether something leads into a square while moving in a direction. */
function isFed(grid: FloorGrid, square: Square, direction: Direction): boolean {
  const step = STEPS[direction];
  const from = { x: square.x - step.x, y: square.y - step.y };
  if (from.x < 0 || from.y < 0 || from.x >= FLOOR_WIDTH || from.y >= FLOOR_HEIGHT) return false;
  const part = grid.get(squareId(from.x, from.y));
  if (!part) return false;
  if (part.kind === "crossing") return isFed(grid, from, direction);
  if (part.kind === "splitter") return part.direction !== turned(direction, 2);
  if (part.kind === "export" || part.direction !== direction) return false;
  if (!isMachine(part.kind)) return true;
  const outlet = outletOf(part);
  return outlet.x === square.x && outlet.y === square.y;
}

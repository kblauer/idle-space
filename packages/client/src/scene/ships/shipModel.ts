import { type FittedModule, type ModuleId, MODULES, type ShipId, SHIPS, squaresOf } from "@idle/shared";
import { type Block, buildBlocks, type Model, type Triple } from "../geometry";
import { COLOSSUS } from "./colossus";
import { DARK, PALE, type ShipDesign, STEEL } from "./design";
import { HALBERD } from "./halberd";
import { WAYFARER } from "./wayfarer";

export const DESIGNS: Readonly<Record<ShipId, ShipDesign>> = {
  wayfarer: WAYFARER,
  halberd: HALBERD,
  colossus: COLOSSUS,
};

const average = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Each fires towards +z. Its origin is where it is attached, on its upper side. */
const MOUNTS: Partial<Record<ModuleId, (color: string) => Block[]>> = {
  autocannon: (color) => [
    { size: [1.7, 1.6, 3.6], at: [0, -0.8, -1.2], color: DARK, surface: "smooth", taper: [0.85, 0.85] },
    { size: [1.8, 0.4, 1.4], at: [0, -0.6, -1.4], color, surface: "smooth" },
    { size: [1.1, 1.1, 1.4], at: [1, -1, -1.6], color: STEEL, surface: "machinery", sides: 10, rotate: [0, Math.PI / 2, 0], grain: 0.3 },
    ...[-0.4, 0.4].flatMap((x): Block[] => [
      { size: [0.36, 0.36, 4.2], at: [x, -0.8, 2.4], color: STEEL, sides: 8 },
      { size: [0.56, 0.56, 0.9], at: [x, -0.8, 4.4], color: DARK, surface: "ribbed", sides: 8, grain: 0.1 },
    ]),
  ],
  railgun: (color) => [
    { size: [1.9, 1.7, 3.4], at: [0, -0.85, -3.8], color: PALE, surface: "smooth" },
    { size: [1.2, 1.9, 1.2], at: [0, -0.95, -2.2], color, surface: "smooth" },
    ...[-0.45, 0.45].map((x): Block => ({ size: [0.35, 0.8, 9.6], at: [x, -0.85, 2.4], color: DARK, surface: "smooth" })),
    ...[-0.6, 1.4, 3.4, 5.4].map((z): Block => ({ size: [1.6, 1.3, 0.5], at: [0, -0.85, z], color: "#b87a4a", surface: "ribbed", grain: 0.1 })),
    { size: [1.4, 1.1, 0.6], at: [0, -0.85, 7], color: STEEL },
  ],
  plasmaLance: (color) => [
    { size: [2.5, 2.3, 3.4], at: [0, -1.1, -1.8], color: DARK, surface: "machinery", sides: 6, grain: 0.5 },
    { size: [2.7, 2.5, 0.5], at: [0, -1.1, -0.2], color, surface: "smooth", sides: 6 },
    { size: [1.8, 1.7, 2.8], at: [0, -1.1, 1.4], color: PALE, surface: "smooth", sides: 6, taper: [0.55, 0.55] },
    ...[0, 1, 2].map((i): Block => {
      const angle = (i / 3) * 2 * Math.PI + Math.PI / 2;
      return { size: [0.3, 0.3, 3], at: [Math.cos(angle) * 0.9, -1.1 + Math.sin(angle) * 0.85, 3], color: STEEL, rotate: [Math.sin(angle) * 0.14, Math.cos(angle) * -0.14, 0] };
    }),
  ],
  stripLaser: (color) => [
    { size: [1.5, 1.3, 2.4], at: [0, -0.65, -0.6], color: PALE, surface: "smooth" },
    { size: [1.6, 0.35, 1.2], at: [0, -0.5, -0.8], color, surface: "smooth" },
    { size: [2.3, 0.9, 1.2], at: [0, -0.75, 1.1], color: DARK, surface: "machinery", taper: [1.1, 0.7], grain: 0.3 },
  ],
  deepCoreLaser: (color) => [
    { size: [2, 2, 3.4], at: [0, -1, -1.4], color: "#ffffff", surface: "hazard", sides: 8, grain: 0.3 },
    { size: [2.2, 2.2, 0.7], at: [0, -1, 0.4], color, surface: "smooth", sides: 8 },
    { size: [1.3, 1.3, 2.2], at: [0, -1, 1.7], color: STEEL, surface: "ribbed", sides: 8, taper: [0.7, 0.7], grain: 0.2 },
    ...[-1, 1].map((x): Block => ({ size: [0.35, 0.8, 3.4], at: [x * 1.05, -1, 2.2], color: DARK, rotate: [0, x * -0.14, 0] })),
  ],
};

/** What glows on a weapon or a mining laser. */
const MOUNT_LIGHTS: Partial<Record<ModuleId, Omit<Block, "color">>> = {
  railgun: { size: [0.3, 0.25, 8.6], at: [0, -0.85, 2.2] },
  plasmaLance: { size: [0.6, 0.6, 0.6], at: [0, -1.1, 3.4], sides: 6 },
  stripLaser: { size: [2.2, 0.3, 0.1], at: [0, -0.75, 1.74] },
  deepCoreLaser: { size: [0.7, 0.7, 0.4], at: [0, -1, 2.9], sides: 8 },
};

/** Where a module is attached to the ship, and whether it stands upside down on top of it. */
export function placeOf(
  ship: ShipId,
  module: FittedModule,
  mounts: readonly FittedModule[],
): { at: Triple; flip: boolean } {
  const { hull } = SHIPS[ship];
  const { square, mount } = DESIGNS[ship];
  const columnOf = (fitted: FittedModule) => squaresOf(fitted).find(({ x, y }) => hull[y]?.[x] === "T")!.x;
  const rowOf = (fitted: FittedModule) => average(squaresOf(fitted).map(({ y }) => y + 0.5));
  const [column, row] = [columnOf(module), rowOf(module)];
  // Seen from above with the nose up, the right is towards -x.
  const x = ((hull[0]!.length - 1) / 2 - column) * square.x;
  const { y, side, thickness = 0, front = Infinity } = mount(column, row);
  // Every second one goes on top, so that none fires through the one in front of it.
  const ahead = mounts.filter((other) => columnOf(other) === column && rowOf(other) < row).length;
  const flip = side === "above" || (side === "alternating" && ahead % 2 === 1);
  return { at: [x, y + (flip ? thickness : -thickness) / 2, Math.min(square.front - row * square.z, front)], flip };
}

/** The weapons and mining lasers of a ship. */
export function mountBlocks(ship: ShipId, mounts: readonly FittedModule[]): { body: Block[]; lights: Block[] } {
  const scale = DESIGNS[ship].mountScale;
  const [body, lights]: [Block[], Block[]] = [[], []];
  for (const mount of mounts) {
    const { color } = MODULES[mount.module];
    const { at, flip } = placeOf(ship, mount, mounts);
    const place = (block: Block): Block => {
      const [x, y, z] = block.at;
      const [width, height, depth] = block.size;
      // Upside down is a mirror image, which looks the same for these shapes.
      const [rx, ry, rz] = (block.rotate ?? [0, 0, 0]) as Triple;
      return {
        ...block,
        size: [width * scale, height * scale, depth * scale],
        at: [at[0] + x * scale, at[1] + (flip ? -y : y) * scale, at[2] + z * scale],
        rotate: flip ? [-rx, ry, -rz] : [rx, ry, rz],
      };
    };
    body.push(...(MOUNTS[mount.module]?.(color) ?? []).map(place));
    // A clamp that holds it.
    body.push(place({ size: [1.2, 0.7, 1.6], at: [0, 0.1, -0.8], color: STEEL, surface: "smooth" }));
    const light = MOUNT_LIGHTS[mount.module];
    if (light) lights.push(place({ ...light, color }));
  }
  return { body, lights };
}

export interface ShipModel {
  body: Model;
  /** Glows by itself. */
  lights: Model;
}

function build(body: readonly Block[], lights: readonly Block[], tile: number): ShipModel {
  return { body: buildBlocks(body, tile), lights: buildBlocks(lights, tile) };
}

/** Null if there are none. */
export function buildMounts(ship: ShipId, mounts: readonly FittedModule[]): ShipModel | null {
  const { body, lights } = mountBlocks(ship, mounts);
  return body.length > 0 ? build(body, lights, DESIGNS[ship].tile) : null;
}

const cache = new Map<string, ShipModel>();

/** A ship without its weapons. */
export function shipModel(ship: ShipId, accent: string): ShipModel {
  const key = `${ship} ${accent}`;
  let model = cache.get(key);
  if (!model) {
    const { blocks, lights, tile } = DESIGNS[ship];
    cache.set(key, (model = build(blocks(accent), lights, tile)));
  }
  return model;
}

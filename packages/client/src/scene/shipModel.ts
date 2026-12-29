import { type FittedModule, HULL, HULL_WIDTH, type ModuleId, MODULES, squaresOf } from "@idle/shared";
import { type BufferGeometry, ConeGeometry, Float32BufferAttribute } from "three";
import { type Block, buildBlocks, type Model, type Triple } from "./geometry";

const HULL_COLOR = "#8b95a5";
const PALE = "#b4bcc8";
const DARK = "#3c4452";
const STEEL = "#636d7d";
/** The textures repeat after this many metres. */
const TILE = 9;

/**
 * The starter ship, half freighter and half gunboat: cargo containers clamped to both flanks, and hardpoints under the
 * nose and at the tips of the stub wings. 36 m long, with its nose towards +z. Weapons are added by `mountBlocks`.
 */
function starterShip(accent: string): Block[] {
  const blocks: Block[] = [
    // Fuselage: a plated middle between a tiled nose and the machinery at the back.
    { size: [6.4, 5, 13], at: [0, 0, 2.5], color: HULL_COLOR },
    { size: [6, 4.7, 7.4], at: [0, 0, -7.5], color: STEEL, surface: "machinery" },
    { size: [6.6, 5.2, 0.7], at: [0, 0, -4], color: accent, surface: "paint" },
    { size: [6.6, 5.2, 0.5], at: [0, 0, 8.8], color: DARK, surface: "plates" },
    { size: [6.4, 5, 7], at: [0, 0, 12.5], color: PALE, surface: "tiles", taper: [0.53, 0.5], grain: 0.6 },
    { size: [3.4, 2.5, 2.2], at: [0, 0, 17.1], color: DARK, surface: "plates", taper: [0.6, 0.5] },
    // Spine with vents, and the belly.
    { size: [3.4, 1.6, 17], at: [0, 3.1, -3], color: STEEL, surface: "ribbed", taper: [0.7, 0.5], grain: 0.5 },
    { size: [2.2, 0.7, 5], at: [0, 4, -7.6], color: DARK, surface: "machinery", grain: 0.5 },
    { size: [1.4, 0.5, 3], at: [0, 3.9, -2.4], color: accent, surface: "paint" },
    { size: [4.4, 1.2, 14], at: [0, -2.9, -1], color: DARK, surface: "machinery" },
    { size: [2.6, 0.5, 6], at: [0, -3.6, -2], color: "#d9a441", surface: "foil", grain: 0.5 },
    // Cockpit, with a frame across the canopy.
    { size: [3.2, 1.5, 6], at: [0, 2.5, 10.5], color: "#8fc4e8", surface: "glass", taper: [0.45, 0.15], rotate: [0.13, 0, 0], grain: 0.4 },
    { size: [3.4, 0.25, 0.3], at: [0, 3.36, 8.6], color: DARK },
    { size: [2.5, 0.25, 0.3], at: [0, 2.85, 10.8], color: DARK },
    { size: [0.25, 0.3, 5.4], at: [0, 2.86, 10.4], color: DARK, rotate: [0.23, 0, 0] },
    { size: [3.8, 0.8, 1.2], at: [0, 2.9, 7.2], color: accent, surface: "paint" },
    // Sensor dome and antennas, all of them flat or upright.
    { size: [1.5, 1.5, 0.7], at: [0, 4.5, -5.4], color: PALE, surface: "paint", sides: 10, rotate: [-Math.PI / 2, 0, 0], taper: [0.5, 0.5] },
    { size: [0.14, 0.14, 3.2], at: [0.9, 5.2, -8.4], color: STEEL, rotate: [-Math.PI / 2 - 0.2, 0, 0] },
    { size: [0.14, 0.14, 2.2], at: [-0.9, 4.8, -8.4], color: STEEL, rotate: [-Math.PI / 2 - 0.2, 0, 0] },
    // Docking port at the back, between the engines.
    { size: [3.2, 3.2, 1.2], at: [0, 0, -11.7], color: DARK, surface: "plates", sides: 8 },
    { size: [2.2, 2.2, 0.4], at: [0, 0, -12.4], color: "#ffffff", surface: "hazard", sides: 8, grain: 0.3 },
    // The hardpoint under the nose.
    { size: [1.6, 0.5, 5.4], at: [0, -2.4, 11.6], color: STEEL, surface: "plates" },
  ];

  for (const side of [-1, 1]) {
    // Three containers in a clamped rack.
    [-6.6, -1.4, 3.8].forEach((z, i) => {
      const color = i === 1 ? accent : (i === 0) === side > 0 ? "#75684f" : "#5d6f78";
      blocks.push(
        { size: [4, 4.2, 4.6], at: [side * 5.5, -0.4, z], color, surface: "cargo", grain: i === 1 ? 0.7 : 0.5 },
        { size: [4.3, 0.4, 0.5], at: [side * 5.5, 1.8, z], color: DARK },
        { size: [0.35, 4.4, 0.5], at: [side * 7.55, -0.4, z], color: DARK },
        { size: [0.5, 0.6, 0.9], at: [side * 7.6, 1.9, z], color: "#ffffff", surface: "hazard", grain: 0.15 },
      );
    });
    blocks.push(
      { size: [0.7, 0.7, 16.5], at: [side * 7.5, 1.9, -1.4], color: STEEL, surface: "ribbed", grain: 0.2 },
      { size: [0.7, 0.7, 16.5], at: [side * 7.5, -2.7, -1.4], color: STEEL, surface: "ribbed", grain: 0.2 },
      // Tanks above the containers.
      { size: [1.4, 1.4, 6.4], at: [side * 4, 2.6, 1.6], color: PALE, surface: "foil", sides: 8, grain: 0.5 },
      { size: [1.6, 1.6, 0.4], at: [side * 4, 2.6, 3.4], color: DARK, sides: 8 },
      { size: [1.6, 1.6, 0.4], at: [side * 4, 2.6, -0.2], color: DARK, sides: 8 },
      // Stub wing with radiators, a flap, and a flat plate with hardpoints at its tip.
      { size: [7.5, 0.7, 6.5], at: [side * 10.6, 1.1, -3.5], color: PALE, surface: "paint", taper: [0.75, 0.5], rotate: [0, 0, side * -0.12] },
      { size: [3.4, 0.16, 3], at: [side * 10.4, 1.5, -3.9], color: DARK, surface: "ribbed", rotate: [0, 0, side * -0.12], grain: 0.4 },
      { size: [7.6, 0.75, 0.8], at: [side * 10.6, 1.12, -5.2], color: accent, surface: "paint", rotate: [0, 0, side * -0.12] },
      { size: [6, 0.3, 1.4], at: [side * 10.4, 1.05, -7.3], color: STEEL, surface: "plates", rotate: [0, 0, side * -0.12] },
      { size: [1.9, 0.3, 9.4], at: [side * 14, 0.6, -0.2], color: PALE, surface: "plates", taper: [0.6, 1] },
      { size: [1.3, 0.42, 5], at: [side * 14, 0.6, -1.4], color: "#ffffff", surface: "hazard", grain: 0.15 },
      { size: [0.5, 0.5, 6.4], at: [side * 10.6, 0.8, 1.6], color: DARK, surface: "lattice", rotate: [0, side * 1.05, 0], grain: 0.08 },
      // Engine with intake, cooling fins and nozzle.
      { size: [3.8, 3.8, 5.4], at: [side * 4.2, 1.6, -11.7], color: HULL_COLOR, surface: "plates", sides: 8, taper: [0.8, 0.7] },
      { size: [3.9, 3.9, 0.6], at: [side * 4.2, 1.6, -14.5], color: accent, surface: "paint", sides: 8 },
      { size: [3.7, 3.7, 3], at: [side * 4.2, 1.6, -16.2], color: STEEL, surface: "ribbed", sides: 8, grain: 0.35 },
      { size: [2.4, 1.6, 1.2], at: [side * 4.2, 2.9, -9.4], color: DARK, surface: "machinery", taper: [0.8, 0.6], grain: 0.4 },
      { size: [3, 3, 1.6], at: [side * 4.2, 1.6, -18.4], color: DARK, surface: "tiles", sides: 8, rotate: [0, Math.PI, 0], taper: [1.2, 1.2], grain: 0.3 },
      // Tail fin with a painted tip.
      { size: [0.5, 5, 5], at: [side * 5, 5.4, -15.5], color: HULL_COLOR, surface: "plates", taper: [0.6, 0.4], rotate: [0, 0, side * -0.35] },
      { size: [0.6, 0.9, 4], at: [side * 5.8, 7.6, -16.2], color: accent, surface: "paint", taper: [0.6, 0.6], rotate: [0, 0, side * -0.35] },
      // Manoeuvring thrusters and hatches.
      { size: [0.9, 1.1, 1.4], at: [side * 2.9, 1.2, 13], color: DARK, surface: "machinery", grain: 0.2 },
      { size: [0.9, 0.9, 1.2], at: [side * 3.3, -1.7, -10], color: DARK, surface: "machinery", grain: 0.2 },
      { size: [0.2, 1.9, 1.5], at: [side * 3.24, 0.1, 7.2], color: PALE, surface: "paint", grain: 0.4 },
    );
  }
  return blocks;
}

const shipLights: Block[] = [-1, 1].flatMap((side): Block[] => [
  // Red on the left of the pilot and green on the right, who looks towards +z.
  { size: [0.3, 0.3, 0.6], at: [side * 14.5, 1.1, -4.6], color: side > 0 ? "#ff5a4a" : "#5aff8a" },
  { size: [0.12, 0.35, 2.4], at: [side * 3.24, 0.9, 4.4], color: "#ffd9a0" },
  { size: [0.2, 0.2, 0.2], at: [side * 6.7, 7.9, -17], color: "#ffffff" },
]);

/** From the grid of the hull, which shows the ship from above, to metres. */
const SQUARE = { x: 2.33, z: 2.4 } as const;
const zOfRow = (row: number) => 21 - (row + 1) * SQUARE.z;
const average = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Each fires towards +z. Its origin is where it is attached, on its upper side. */
const MOUNTS: Partial<Record<ModuleId, (color: string) => Block[]>> = {
  autocannon: (color) => [
    { size: [1.7, 1.6, 3.6], at: [0, -0.8, -1.2], color: DARK, surface: "plates", taper: [0.85, 0.85] },
    { size: [1.8, 0.4, 1.4], at: [0, -0.6, -1.4], color, surface: "paint" },
    { size: [1.1, 1.1, 1.4], at: [1, -1, -1.6], color: STEEL, surface: "machinery", sides: 10, rotate: [0, Math.PI / 2, 0], grain: 0.3 },
    ...[-0.4, 0.4].flatMap((x): Block[] => [
      { size: [0.36, 0.36, 4.2], at: [x, -0.8, 2.4], color: STEEL, sides: 8 },
      { size: [0.56, 0.56, 0.9], at: [x, -0.8, 4.4], color: DARK, surface: "ribbed", sides: 8, grain: 0.1 },
    ]),
  ],
  railgun: (color) => [
    { size: [1.9, 1.7, 3.4], at: [0, -0.85, -3.8], color: PALE, surface: "tiles", grain: 0.3 },
    { size: [1.2, 1.9, 1.2], at: [0, -0.95, -2.2], color, surface: "paint" },
    ...[-0.45, 0.45].map((x): Block => ({ size: [0.35, 0.8, 9.6], at: [x, -0.85, 2.4], color: DARK, surface: "plates" })),
    ...[-0.6, 1.4, 3.4, 5.4].map((z): Block => ({ size: [1.6, 1.3, 0.5], at: [0, -0.85, z], color: "#b87a4a", surface: "ribbed", grain: 0.1 })),
    { size: [1.4, 1.1, 0.6], at: [0, -0.85, 7], color: STEEL },
  ],
  plasmaLance: (color) => [
    { size: [2.5, 2.3, 3.4], at: [0, -1.1, -1.8], color: DARK, surface: "machinery", sides: 6, grain: 0.5 },
    { size: [2.7, 2.5, 0.5], at: [0, -1.1, -0.2], color, surface: "paint", sides: 6 },
    { size: [1.8, 1.7, 2.8], at: [0, -1.1, 1.4], color: PALE, surface: "tiles", sides: 6, taper: [0.55, 0.55], grain: 0.3 },
    ...[0, 1, 2].map((i): Block => {
      const angle = (i / 3) * 2 * Math.PI + Math.PI / 2;
      return { size: [0.3, 0.3, 3], at: [Math.cos(angle) * 0.9, -1.1 + Math.sin(angle) * 0.85, 3], color: STEEL, rotate: [Math.sin(angle) * 0.14, Math.cos(angle) * -0.14, 0] };
    }),
  ],
  stripLaser: (color) => [
    { size: [1.5, 1.3, 2.4], at: [0, -0.65, -0.6], color: PALE, surface: "paint" },
    { size: [1.6, 0.35, 1.2], at: [0, -0.5, -0.8], color, surface: "paint" },
    { size: [2.3, 0.9, 1.2], at: [0, -0.75, 1.1], color: DARK, surface: "machinery", taper: [1.1, 0.7], grain: 0.3 },
  ],
  deepCoreLaser: (color) => [
    { size: [2, 2, 3.4], at: [0, -1, -1.4], color: "#ffffff", surface: "hazard", sides: 8, grain: 0.3 },
    { size: [2.2, 2.2, 0.7], at: [0, -1, 0.4], color, surface: "paint", sides: 8 },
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

/** Where a module sits: under the nose, or under or on top of the plate at the tip of a wing. */
function placeOf(module: FittedModule, mounts: readonly FittedModule[]): { at: Triple; flip: boolean } {
  const columnOf = (mount: FittedModule) => squaresOf(mount).find(({ x, y }) => HULL[y]?.[x] === "T")!.x;
  const rowOf = (mount: FittedModule) => average(squaresOf(mount).map(({ y }) => y + 0.5));
  const column = columnOf(module);
  // Seen from above with the nose up, the right is towards -x.
  const side = Math.sign((HULL_WIDTH - 1) / 2 - column);
  const z = zOfRow(rowOf(module));
  if (side === 0) return { at: [0, -2.6, Math.min(z, 13)], flip: false };
  // Every second one goes on top, so that none fires through the one in front of it.
  const ahead = mounts.filter((other) => columnOf(other) === column && rowOf(other) < rowOf(module)).length;
  const flip = ahead % 2 === 1;
  return { at: [side * 6 * SQUARE.x, flip ? 0.85 : 0.35, z], flip };
}

export interface MountModel {
  body: Model;
  lights: Model;
}

/** The weapons and mining lasers of a ship. Null if it has none. */
export function buildMounts(mounts: readonly FittedModule[]): MountModel | null {
  const [body, lights]: [Block[], Block[]] = [[], []];
  for (const mount of mounts) {
    const { color } = MODULES[mount.module];
    const { at, flip } = placeOf(mount, mounts);
    const place = (block: Block): Block => {
      const [x, y, z] = block.at;
      // Upside down is a mirror image, which looks the same for these shapes.
      const [rx, ry, rz] = (block.rotate ?? [0, 0, 0]) as Triple;
      return { ...block, at: [at[0] + x, at[1] + (flip ? -y : y), at[2] + z], rotate: flip ? [-rx, ry, -rz] : [rx, ry, rz] };
    };
    body.push(...(MOUNTS[mount.module]?.(color) ?? []).map(place));
    // A clamp that holds it.
    body.push(place({ size: [1.2, 0.7, 1.6], at: [0, 0.1, -0.8], color: STEEL, surface: "plates" }));
    const light = MOUNT_LIGHTS[mount.module];
    if (light) lights.push(place({ ...light, color }));
  }
  return body.length > 0 ? { body: buildBlocks(body, TILE), lights: buildBlocks(lights, TILE) } : null;
}

export const ENGINE_NOZZLES = [
  [-4.2, 1.6, -19.2],
  [4.2, 1.6, -19.2],
] as const;

/** A four-sided flame that points backwards and fades out towards its tip. */
export function createPlume(): BufferGeometry {
  const length = 13;
  const geometry = new ConeGeometry(1.9, length, 4, 6, true).rotateY(Math.PI / 4).rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -length / 2);
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const heat = (1 + position.getZ(i) / length) ** 2.2;
    colors.push(0.25 * heat, 0.6 * heat, 1.1 * heat);
  }
  return geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
}

const cache = new Map<string, Model>();

export function shipModel(accent: string): Model {
  let model = cache.get(accent);
  if (!model) {
    model = buildBlocks(starterShip(accent), TILE);
    cache.set(accent, model);
  }
  return model;
}

export const SHIP_LIGHTS = buildBlocks(shipLights, TILE).geometry;

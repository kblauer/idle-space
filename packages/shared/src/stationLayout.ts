import { createRandom, hash } from "./random";
import { add, distance, scale, type Vec3 } from "./vec";

/** Decides how many factories fit in, and what the station looks like. */
export type StationSize = "small" | "medium" | "large";

export const STATION_VARIANTS = {
  small: ["terrace", "pier", "mast"],
  medium: ["ring", "spire", "cluster"],
  large: ["citadel", "disc", "dockyard"],
} as const satisfies Record<StationSize, readonly string[]>;
export type StationVariant = (typeof STATION_VARIANTS)[StationSize][number];

/** From small to large. A ship can use pads of its own size and larger ones. */
export const SHIP_SIZES = ["small", "medium", "large"] as const;
export type ShipSize = (typeof SHIP_SIZES)[number];

interface PadSpec {
  /** Across the pad. */
  width: number;
  /** How far the largest ships that fit reach to their sides, and up and down. */
  reach: number;
  height: number;
  /** Ships turn off this far in front of the pad, and this far above it. */
  lead: number;
  rise: number;
}

export const PADS: Readonly<Record<ShipSize, PadSpec>> = {
  small: { width: 80, reach: 20, height: 9, lead: 150, rise: 50 },
  medium: { width: 140, reach: 42, height: 17, lead: 200, rise: 80 },
  large: { width: 240, reach: 75, height: 30, lead: 260, rise: 130 },
};

/** Where one ship stands. */
export interface Berth {
  size: ShipSize;
  position: Vec3;
  /** Rotation of the ship around the y axis. At 0 it faces the way out. */
  yaw: number;
}

export interface Box {
  min: Vec3;
  max: Vec3;
}

/** The tunnel between the hall and space, centred on the z axis. */
export interface Entry {
  halfWidth: number;
  halfHeight: number;
  /** The tunnel begins where the hall ends, and ends here. */
  front: number;
}

/**
 * What flights need to know about the inside of a station, in station coordinates: the way in is along the z axis,
 * from +z. The model must keep the room and the entry free, apart from what the ships stand on.
 */
export interface StationLayout {
  variant: StationVariant;
  /** For everything about the model that flights do not need to know. */
  seed: number;
  /** No part of the model may reach beyond this. */
  radius: number;
  /** Ships line up at this distance, straight in front, before docking and after undocking. */
  gate: number;
  /** The hall with the berths, or the free space over the platforms if there is no hall. */
  room: Box;
  /** Null for stations with their berths outside. */
  entry: Entry | null;
  berths: readonly Berth[];
}

/** From the origin of a parked ship down to what it stands on. The same for ships of all sizes. */
export const PAD_DROP = 5;
/** At least this far between the wall with the tunnel and the point where ships turn. */
const DOOR_MARGIN = 40;

/** Seeded with the station's id, so that it is the same for everyone. */
export function createLayout(id: string, size: StationSize, variant?: StationVariant): StationLayout {
  const seed = hash(id);
  const random = createRandom(seed);
  const variants = STATION_VARIANTS[size];
  const picked = variants[Math.floor(random() * variants.length)]!;
  const between = (min: number, max: number) => min + (max - min) * random();
  const common = { seed, variant: variant ?? picked };
  switch (size) {
    case "small":
      return { ...common, ...platforms(common.variant, between) };
    case "medium":
      return {
        ...common,
        ...hall(between, {
          radius: 1_800,
          halfWidth: [330, 400],
          halfHeight: [150, 190],
          back: [630, 810],
          front: 320,
          entry: { halfWidth: between(130, 155), halfHeight: between(68, 82), front: 640 },
          tiers: 1,
          rows: between(0, 1) < 0.5 ? ["large", "medium", "small"] : ["large", "medium", "medium", "small"],
          gap: 25,
          inset: 150,
        }),
      };
    case "large":
      return {
        ...common,
        ...hall(between, {
          radius: 4_500,
          halfWidth: [620, 840],
          halfHeight: [400, 500],
          back: [970, 1_470],
          front: 1_100,
          entry: { halfWidth: between(220, 290), halfHeight: between(120, 160), front: 1_900 },
          tiers: 2 + Math.floor(random() * 2),
          rows: ["large", "medium", "medium", "small"],
          gap: 100,
          inset: 200,
        }),
      };
  }
}

type Between = (min: number, max: number) => number;
type Shape = Pick<StationLayout, "radius" | "gate" | "room" | "entry" | "berths">;

interface HallSpec {
  radius: number;
  halfWidth: [number, number];
  halfHeight: [number, number];
  back: [number, number];
  front: number;
  entry: Entry;
  /** Rows of berths above each other on both sides. */
  tiers: number;
  /** The sizes of the pads from the back to the front. Halls with more room begin again, or go on with small ones. */
  rows: readonly ShipSize[];
  gap: number;
  /** From the walls to the berths. */
  inset: number;
}

/** Berths along both sides of a hall, with the ships turned towards the middle and the way out. */
function hall(between: Between, spec: HallSpec): Shape {
  const halfWidth = between(...spec.halfWidth);
  const halfHeight = between(...spec.halfHeight);
  const { radius, front, entry, tiers, rows, gap, inset } = spec;
  const back = -between(...spec.back);
  // The camera of a parked ship is behind it. The rows begin with a large one.
  const first = back + 240;
  const yaw = between(0.3, 0.65);
  const low = -halfHeight + 45;
  const high = halfHeight - 260;
  const berths: Berth[] = [];
  for (let tier = 0; tier < tiers; tier++) {
    const y = tiers > 1 ? low + ((high - low) * tier) / (tiers - 1) : low;
    let z = first - PADS[rows[0]!].width / 2;
    for (let row = 0; ; row++) {
      const size = tiers > 1 ? rows[row % rows.length]! : (rows[row] ?? "small");
      const { width } = PADS[size];
      if (z + width > front - 20) break;
      for (const side of [-1, 1]) {
        berths.push({ size, position: { x: side * (halfWidth - inset), y, z: z + width / 2 }, yaw: -side * yaw });
      }
      z += width + gap;
    }
  }
  return {
    radius,
    gate: Math.round(radius * 1.22),
    room: { min: { x: -halfWidth, y: -halfHeight, z: back }, max: { x: halfWidth, y: halfHeight, z: front } },
    entry,
    berths,
  };
}

/** Berths in open space, in front of the station. There is no room for large ships. */
function platforms(variant: StationVariant, between: Between): Shape {
  const radius = 1_000;
  const gate = 1_220;
  const berths: Berth[] = [];
  const add = (size: ShipSize, x: number, y: number, z: number, yaw: number) =>
    berths.push({ size, position: { x, y, z }, yaw });
  if (variant === "pier") {
    const y = between(-90, -50);
    const rows = between(0, 1) < 0.5 ? (["medium", "small", "small"] as const) : (["medium", "medium", "small"] as const);
    const yaw = between(0.3, 0.8);
    let z = 350;
    for (const size of rows) {
      const { width } = PADS[size];
      for (const side of [-1, 1]) add(size, side * (width / 2 + 45), y, z + width / 2, side * yaw);
      z += width + 30;
    }
  } else if (variant === "mast") {
    const sizes = between(0, 1) < 0.5 ? (["small", "medium", "small"] as const) : (["small", "medium", "medium", "small"] as const);
    const gap = between(25, 45);
    let x = -sizes.reduce((sum, size) => sum + PADS[size].width + gap, -gap) / 2;
    for (const size of sizes) {
      const { width } = PADS[size];
      const middle = x + width / 2;
      add(size, middle, between(-110, -30), 450 + between(0, 90), Math.sign(middle) * between(0, 0.4));
      x += width + gap;
    }
  } else {
    const y = between(-100, -60);
    const columns = between(0, 1) < 0.5 ? 3 : 4;
    const step = between(100, 120);
    for (const side of [-1, 1]) add("medium", side * between(85, 110), y, 440, 0);
    for (let i = 0; i < columns; i++) add("small", (i - (columns - 1) / 2) * step, y, 580, 0);
  }
  const low = Math.min(...berths.map(({ position }) => position.y));
  return {
    radius,
    gate,
    room: { min: { x: -480, y: low - PAD_DROP, z: 320 }, max: { x: 480, y: 420, z: gate + 50 } },
    entry: null,
    berths,
  };
}

export function isInside({ min, max }: Box, { x, y, z }: Vec3): boolean {
  return x >= min.x && x <= max.x && y >= min.y && y <= max.y && z >= min.z && z <= max.z;
}

/** In the tunnel, or in the free corridor in front of it. */
function isInEntry({ room, entry }: StationLayout, { x, y, z }: Vec3): boolean {
  return !!entry && z > room.max.z && Math.abs(x) <= entry.halfWidth && Math.abs(y) <= entry.halfHeight;
}

/** Where ships can fly: in the room, and through the entry. */
export function isFree(layout: StationLayout, point: Vec3): boolean {
  return isInside(layout.room, point) || isInEntry(layout, point);
}

/**
 * The way from the gate to a free place in a station, in station coordinates. Ships only leave the middle close to
 * their berth. Includes the place, but not the gate.
 */
export function wayIn(layout: StationLayout, { x, y, z }: Vec3): Vec3[] {
  const { room, entry, gate } = layout;
  const { lead, rise, reach } = PADS[berthAt(layout, { x, y, z })?.size ?? "small"];
  if (!entry) {
    const lane = { x, y: Math.min(y + rise, room.max.y), z: Math.min(z + lead, gate) };
    return [lane, { x, y, z }];
  }
  if (z > room.max.z) return [{ x: 0, y: 0, z: Math.min(z + lead, gate) }, { x, y, z }];
  const door = room.max.z - Math.max(DOOR_MARGIN, reach + 20);
  const lane = { x: 0, y: Math.min(y + rise, room.max.y), z: Math.min(z + lead, door) };
  return [{ x: 0, y: 0, z: door }, lane, { x, y, z }];
}

/** The berth at a position, if there is one. */
export function berthAt({ berths }: StationLayout, position: Vec3): Berth | undefined {
  return berths.find((berth) => distance(berth.position, position) < 1);
}

/** Which sizes of pads a station has. */
export function padSizes({ berths }: StationLayout): ShipSize[] {
  return SHIP_SIZES.filter((size) => berths.some((berth) => berth.size === size));
}

/**
 * A berth that nobody else has, on the smallest pad that the ship fits on. Which one it is depends on the ship, so that
 * they spread out. When all are taken, the ship shares one: everybody sees their own ship there, and not the other.
 * Undefined if all pads are too small.
 */
export function chooseBerth(
  { berths }: StationLayout,
  shipId: string,
  shipSize: ShipSize,
  taken: readonly Vec3[],
): Berth | undefined {
  const inOrder = SHIP_SIZES.slice(SHIP_SIZES.indexOf(shipSize)).flatMap((size) => {
    const pads = berths.filter((berth) => berth.size === size);
    const first = hash(shipId) % pads.length;
    return pads.length > 0 ? [...pads.slice(first), ...pads.slice(0, first)] : [];
  });
  return inOrder.find(({ position }) => !taken.some((other) => distance(other, position) < 1)) ?? inOrder[0];
}

/** The middle of the room. */
export function centreOf({ min, max }: Box): Vec3 {
  return scale(add(min, max), 0.5);
}

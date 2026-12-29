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

/** Where one ship stands. */
export interface Berth {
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

/** From the centre of a parked ship down to what it stands on. */
export const PAD_DROP = 5;
/** Ships turn off this far in front of their berth, and this far above it. */
const LANE_LEAD = 150;
const LANE_RISE = 50;
/** Between the two ends of the tunnel and the points where ships turn. */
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
          halfWidth: [290, 370],
          halfHeight: [130, 180],
          back: [380, 560],
          front: 320,
          entry: { halfWidth: between(115, 145), halfHeight: between(62, 78), front: 640 },
          tiers: 1,
          spacing: 125,
          inset: 125,
        }),
      };
    case "large":
      return {
        ...common,
        ...hall(between, {
          radius: 4_500,
          halfWidth: [620, 840],
          halfHeight: [340, 440],
          back: [900, 1_400],
          front: 1_100,
          entry: { halfWidth: between(220, 290), halfHeight: between(120, 160), front: 1_900 },
          tiers: 2 + Math.floor(random() * 2),
          spacing: 300,
          inset: 190,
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
  spacing: number;
  /** From the walls to the berths. */
  inset: number;
}

/** Berths along both sides of a hall, with the ships turned towards the middle and the way out. */
function hall(between: Between, spec: HallSpec): Shape {
  const halfWidth = between(...spec.halfWidth);
  const halfHeight = between(...spec.halfHeight);
  const { radius, front, entry, tiers, spacing, inset } = spec;
  const back = -between(...spec.back);
  // The camera of a parked ship is behind it.
  const first = back + 170;
  const rows = Math.floor((front - 60 - first) / spacing) + 1;
  const yaw = between(0.3, 0.65);
  const low = -halfHeight + 45;
  const high = halfHeight - 160;
  const berths: Berth[] = [];
  for (let tier = 0; tier < tiers; tier++) {
    const y = tiers > 1 ? low + ((high - low) * tier) / (tiers - 1) : low;
    for (let row = 0; row < rows; row++) {
      for (const side of [-1, 1]) {
        berths.push({ position: { x: side * (halfWidth - inset), y, z: first + row * spacing }, yaw: -side * yaw });
      }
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

/** Berths in open space, in front of the station. */
function platforms(variant: StationVariant, between: Between): Shape {
  const radius = 900;
  const gate = 1_100;
  const berths: Berth[] = [];
  const add = (x: number, y: number, z: number, yaw: number) => berths.push({ position: { x, y, z }, yaw });
  if (variant === "pier") {
    const y = between(-90, -50);
    const rows = between(0, 1) < 0.5 ? 2 : 3;
    const yaw = between(0.3, 0.8);
    for (let row = 0; row < rows; row++) for (const side of [-1, 1]) add(side * 85, y, 420 + row * 125, side * yaw);
  } else if (variant === "mast") {
    const count = between(0, 1) < 0.5 ? 3 : 4;
    const step = between(125, 150);
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * step;
      add(x, between(-110, -30), 440 + between(0, 90), Math.sign(x) * between(0, 0.4));
    }
  } else {
    const y = between(-100, -60);
    const columns = between(0, 1) < 0.5 ? 2 : 3;
    const step = between(105, 135);
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < columns; i++) add((i - (columns - 1) / 2) * step, y, 430 + row * 130, 0);
    }
  }
  const low = Math.min(...berths.map(({ position }) => position.y));
  return {
    radius,
    gate,
    room: { min: { x: -420, y: low - PAD_DROP, z: 320 }, max: { x: 420, y: 420, z: gate + 50 } },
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
  if (!entry) {
    const lane = { x, y: Math.min(y + LANE_RISE, room.max.y), z: Math.min(z + LANE_LEAD, gate) };
    return [lane, { x, y, z }];
  }
  if (z > room.max.z) return [{ x: 0, y: 0, z: Math.min(z + LANE_LEAD, gate) }, { x, y, z }];
  const door = room.max.z - DOOR_MARGIN;
  const lane = { x: 0, y: Math.min(y + LANE_RISE, room.max.y), z: Math.min(z + LANE_LEAD, door) };
  return [{ x: 0, y: 0, z: door }, lane, { x, y, z }];
}

/** The berth at a position, if there is one. */
export function berthAt({ berths }: StationLayout, position: Vec3): Berth | undefined {
  return berths.find((berth) => distance(berth.position, position) < 1);
}

/**
 * A berth that nobody else has. Which one it is depends on the ship, so that they spread out. When all are taken, the
 * ship shares one: everybody sees their own ship there, and not the other.
 */
export function chooseBerth({ berths }: StationLayout, shipId: string, taken: readonly Vec3[]): Berth {
  const first = hash(shipId) % berths.length;
  const inOrder = [...berths.slice(first), ...berths.slice(0, first)];
  return inOrder.find(({ position }) => !taken.some((other) => distance(other, position) < 1)) ?? inOrder[0]!;
}

/** The middle of the room. */
export function centreOf({ min, max }: Box): Vec3 {
  return scale(add(min, max), 0.5);
}

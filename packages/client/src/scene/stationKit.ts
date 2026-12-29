import { type Berth, type Box, createRandom, PAD_DROP, PADS, type StationLayout, wayIn } from "@idle/shared";
import { Vector3 } from "three";
import { along, type Block, distanceTo, type Triple } from "./geometry";
import type { Surface } from "./surfaces";

interface Palette {
  hull: string;
  alt: string;
  dark: string;
  /** Painted accents. */
  trim: string;
  /** Light strips. */
  glow: string;
}

/** In this order, Haven Station is grey. */
const PALETTES: readonly Palette[] = [
  { hull: "#a3806a", alt: "#86695a", dark: "#64534d", trim: "#d9d0bd", glow: "#ff9d5c" },
  { hull: "#c9c4b8", alt: "#9a8f7d", dark: "#6b6258", trim: "#a8442f", glow: "#ffc27a" },
  { hull: "#d3d8de", alt: "#8ea0b8", dark: "#4a5a78", trim: "#2f6fb0", glow: "#9fd0ff" },
  { hull: "#8d9684", alt: "#6d7768", dark: "#525d52", trim: "#d0b04a", glow: "#b8ff9a" },
  { hull: "#97a3b3", alt: "#7d8794", dark: "#5b6577", trim: "#c98a3c", glow: "#7fe0ff" },
  { hull: "#6f7683", alt: "#8b8f98", dark: "#484e5b", trim: "#d8c23a", glow: "#fff0a8" },
  { hull: "#a9a4bd", alt: "#7f7898", dark: "#575174", trim: "#4fb0a2", glow: "#c9a2ff" },
];

export const RED = "#ff5a4a";
export const GREEN = "#5aff8a";
export const CARGO_COLORS = ["#b0573a", "#4f7a9c", "#8a8f5a", "#c49a4a", "#7c8794"] as const;

/** Room to spare around ships. */
const SPARE = 6;
const FORWARD = new Vector3(0, 0, 1);

type Options = Omit<Block, "size" | "at" | "color">;

interface Cladding {
  /** Which way the panels face. */
  axis: "x" | "y" | "z";
  sign: -1 | 1;
  /** Where the wall is on that axis. */
  at: number;
  /** The area on the other two axes: z and y, x and z, or x and y. */
  u: readonly [number, number];
  v: readonly [number, number];
  /** The largest panel. */
  cell: number;
  depth: readonly [number, number];
  /** What the few panels are made of that are not calm. */
  surfaces: readonly Surface[];
  /** How many of the panels have windows. */
  windows?: number;
}

/** Collects the blocks of one station. All random choices follow from its seed. */
export class StationKit {
  readonly hull: Block[] = [];
  readonly lights: Block[] = [];
  readonly palette: Palette;
  private readonly random: () => number;
  /** Points along the ways of ships, close enough to each other to leave no gaps. */
  private readonly ways: { point: Vector3; clearance: number }[] = [];

  constructor(readonly layout: StationLayout) {
    // Not the same numbers that the layout was made of.
    this.random = createRandom(layout.seed ^ 0x5bd1e995);
    this.palette = this.pick(PALETTES);
    const seen = new Set<string>();
    for (const { position, size } of layout.berths) {
      const clearance = PADS[size].reach + SPARE;
      const way = [{ x: 0, y: 0, z: layout.gate }, ...wayIn(layout, position)].map(({ x, y, z }) => new Vector3(x, y, z));
      way.slice(1).forEach((to, i) => {
        const from = way[i]!;
        const steps = Math.ceil(from.distanceTo(to) / 12);
        for (let step = 0; step <= steps; step++) {
          const point = from.clone().lerp(to, step / steps);
          const key = [size, ...point.toArray().map(Math.round)].join();
          if (!seen.has(key)) this.ways.push({ point, clearance });
          seen.add(key);
        }
      });
    }
  }

  between(min: number, max: number): number {
    return min + (max - min) * this.random();
  }

  whole(min: number, max: number): number {
    return Math.floor(this.between(min, max + 1));
  }

  chance(probability: number): boolean {
    return this.random() < probability;
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)]!;
  }

  /** Mostly the main colours. */
  color(): string {
    const { hull, alt, dark, trim } = this.palette;
    return this.pick([hull, hull, hull, hull, hull, alt, alt, alt, dark, trim]);
  }

  /** Mostly a calm one, so that the detailed ones stand out. */
  surface(detailed: readonly Surface[]): Surface {
    return this.chance(0.7) ? this.pick(["smooth", "smooth", "panels"] as const) : this.pick(detailed);
  }

  add(size: Triple, at: Triple, color: string, surface: Surface, options: Options = {}): void {
    this.hull.push({ size, at, color, surface, ...options });
  }

  light(size: Triple, at: Triple, color = this.palette.glow, rotate?: Block["rotate"]): void {
    this.lights.push({ size, at, color, rotate });
  }

  /** Adds something that nobody would miss, unless it is in the way of ships. */
  loose(block: Block): boolean {
    const reach = Math.hypot(...block.size);
    const at = new Vector3(...block.at);
    const blocked = this.ways.some(
      ({ point, clearance }) => point.distanceTo(at) < reach + clearance && distanceTo(block, point) < clearance,
    );
    if (!blocked) this.hull.push(block);
    return !blocked;
  }

  /** A straight beam. Its width is sideways, and its height towards `up`. */
  beam(
    from: Triple,
    to: Triple,
    width: number,
    height: number,
    color: string,
    surface: Surface,
    { up, ...options }: Options & { up?: Vector3 } = {},
  ): void {
    const [a, b] = [new Vector3(...from), new Vector3(...to)];
    const direction = b.clone().sub(a);
    const { x, y, z } = a.add(b).multiplyScalar(0.5);
    const rotate = along(direction, up);
    this.add([width, height, direction.length()], [x, y, z], color, surface, { rotate, ...options });
  }

  /** A vertical prism with its base at `at`, that rises or hangs down. */
  column(
    [x, y, z]: Triple,
    up: 1 | -1,
    width: number,
    depth: number,
    height: number,
    color: string,
    surface: Surface,
    options: Options = {},
  ): void {
    const rotate = [(up * -Math.PI) / 2, 0, 0] as const;
    this.add([width, depth, height], [x, y + (up * height) / 2, z], color, surface, { rotate, ...options });
  }

  /** Panels of random sizes and depths that cover a wall. Most look the same, and some are detailed. */
  clad({ axis, sign, at, u, v, cell, depth, surfaces, windows = 0 }: Cladding): void {
    const calm = this.pick(["smooth", "panels"] as const);
    const main = this.chance(0.7) ? this.palette.hull : this.palette.alt;
    const cover = (u0: number, u1: number, v0: number, v1: number) => {
      const [width, height] = [u1 - u0, v1 - v0];
      const longest = Math.max(width, height);
      if (longest > cell || (longest > cell * 0.45 && this.chance(0.4))) {
        const share = this.between(0.35, 0.65);
        if (width >= height) {
          cover(u0, u0 + width * share, v0, v1);
          cover(u0 + width * share, u1, v0, v1);
        } else {
          cover(u0, u1, v0, v0 + height * share);
          cover(u0, u1, v0 + height * share, v1);
        }
        return;
      }
      const thick = this.between(...depth);
      const gap = Math.min(width, height) * 0.04;
      const [w, h] = [width - gap, height - gap];
      const [cu, cv, cn] = [(u0 + u1) / 2, (v0 + v1) / 2, at + (sign * thick) / 2];
      const lit = this.chance(windows);
      // Windows look odd in between girders.
      const detailed = this.chance(0.16);
      const surface = detailed ? this.pick(lit ? surfaces.filter((id) => id !== "lattice") : surfaces) : calm;
      const color = detailed ? this.color() : main;
      const options = { windows: lit };
      if (axis === "x") this.add([thick, h, w], [cn, cv, cu], color, surface, options);
      else if (axis === "y") this.add([w, thick, h], [cu, cn, cv], color, surface, options);
      else this.add([w, h, thick], [cu, cv, cn], color, surface, options);
    };
    cover(...u, ...v);
  }

  /** Stacked sections that get narrower. */
  tower([x, base, z]: Triple, up: 1 | -1, width: number, sections: number, height: readonly [number, number]): void {
    const { trim, dark } = this.palette;
    const sides = this.pick([4, 4, 6, 8, 8, 12]);
    const narrowing = this.between(0.68, 0.85);
    let y = base;
    for (let i = 0; i < sections; i++) {
      const size = this.between(...height);
      const taper = this.between(0.72, 1);
      const surface = this.surface(["plates", "paint", "glass", "ribbed", "tiles"]);
      const options = { sides, taper: [taper, taper], windows: true } as const;
      this.column([x, y, z], up, width, width * 0.92, size, this.color(), surface, options);
      y += up * size;
      if (this.chance(0.7)) {
        const collar = width * this.between(0.9, 1.25);
        const material = this.pick(["machinery", "hazard", "plates"] as const);
        this.column([x, y - up * 10, z], up, collar, collar, 22, this.chance(0.5) ? trim : dark, material, { sides });
      }
      width *= narrowing * Math.sqrt(taper);
    }
    const mast = this.between(90, 220);
    this.column([x, y, z], up, 14, 14, mast, dark, "lattice", { taper: [0.4, 0.4], grain: 0.3 });
    this.light([16, 16, 16], [x, y + up * mast, z], RED);
  }

  /** A crowd of buildings on a level surface. `height` depends on the place. */
  city(
    y: number,
    up: 1 | -1,
    count: number,
    place: () => readonly [number, number],
    height: (x: number, z: number) => number,
    width: readonly [number, number],
  ): void {
    for (let i = 0; i < count; i++) {
      const [x, z] = place();
      const wide = this.between(...width);
      const tall = height(x, z) * this.between(0.5, 1.2);
      const surface = this.surface(["plates", "glass", "glass", "paint", "ribbed", "tiles", "machinery"]);
      const taper = this.chance(0.5) ? 1 : this.between(0.55, 0.9);
      const options = { sides: this.pick([4, 4, 4, 4, 6, 8]), taper: [taper, taper], windows: true } as const;
      this.column([x, y, z], up, wide, wide * this.between(0.6, 1.4), tall, this.color(), surface, options);
      if (tall > 250 && this.chance(0.5)) this.light([12, 12, 12], [x, y + up * (tall + 6), z], RED);
    }
  }

  /** A polygon of beams around the z axis, with a module on each corner. Its spokes begin in the walls of the hub. */
  ring(radius: number, z: number, sides: number, thick: number, hub: { x: number; y: number }): void {
    const { hull, alt, dark, trim, glow } = this.palette;
    const second = this.pick(["ribbed", "glass", "tiles", "machinery"] as const);
    const surfaces = [this.pick(["smooth", "panels"] as const), second] as const;
    const module = this.whole(0, 2);
    const spokes = this.pick([1, 2]);
    const at = (angle: number, away: number, depth = z): Triple => [Math.cos(angle) * away, Math.sin(angle) * away, depth];
    for (let i = 0; i < sides; i++) {
      const [a, b] = [((i - 0.5) / sides) * 2 * Math.PI, ((i + 0.5) / sides) * 2 * Math.PI];
      const odd = i % 2 === 1;
      const options = { up: FORWARD, windows: true };
      this.beam(at(a, radius), at(b, radius), thick, thick * 1.7, odd ? alt : hull, surfaces[odd ? 1 : 0], options);
      const outer = radius + thick * 0.4;
      this.beam(at(a, outer), at(b, outer), thick * 0.5, thick * 2.1, dark, "machinery", { up: FORWARD });
      const inner = radius - thick * 0.54;
      this.strip(at(a, inner), at(b, inner), 6, glow);

      const turn: Triple = [0, 0, b];
      if (module === 0) {
        const front = { rotate: turn, taper: [0.6, 0.6] } as const;
        this.add([thick * 2.1, thick * 1.9, thick * 2], at(b, radius, z - thick), hull, "smooth", { rotate: turn, windows: true });
        this.add([thick * 2, thick * 1.8, thick * 2.2], at(b, radius, z + thick), dark, "machinery", front);
        this.add([thick * 2.2, thick * 0.3, thick], at(b, radius, z - thick), trim, "hazard", { rotate: turn });
      } else if (module === 1) {
        this.tank(at(b, radius, z), thick * 1.7, thick * 4.4);
      } else {
        const glass = { sides: 8, rotate: turn, windows: true };
        this.add([thick * 1.8, thick * 1.8, thick * 3], at(b, radius), alt, "glass", glass);
        this.add([thick * 2.2, thick * 2.2, thick * 0.5], at(b, radius, z + thick), trim, "paint", { sides: 8, rotate: turn });
      }
      if (i % spokes) continue;
      this.beam(at(b, edgeOf(hub, b) - 15), at(b, radius), thick * 0.5, thick * 0.65, dark, "lattice", {
        up: FORWARD,
        grain: 0.5,
      });
    }
  }

  /** A light that is a little shorter than the way between two points. */
  strip(from: Triple, to: Triple, width: number, color = this.palette.glow): void {
    const [a, b] = [new Vector3(...from), new Vector3(...to)];
    const direction = b.clone().sub(a);
    const { x, y, z } = a.add(b).multiplyScalar(0.5);
    this.light([width, width, direction.length() * 0.85], [x, y, z], color, along(direction, FORWARD));
  }

  /** A pressure tank along the z axis, or turned around the y axis. */
  tank(at: Triple, width: number, length: number, yaw = 0): void {
    const { dark, trim } = this.palette;
    const surface = this.pick(["smooth", "smooth", "foil", "ribbed"] as const);
    const color = surface === "foil" ? "#d9a441" : this.color();
    const [body, cap] = [length * 0.7, length * 0.15];
    const place = (z: number): Triple => [at[0] + Math.sin(yaw) * z, at[1], at[2] + Math.cos(yaw) * z];
    const rotate: Triple = [0, yaw, 0];
    this.add([width, width, body], at, color, surface, { sides: 10, rotate, windows: this.chance(0.5) });
    for (const end of [0, 1]) {
      const options = { sides: 10, rotate: [0, yaw + end * Math.PI, 0], taper: [0.45, 0.45] } as const;
      this.add([width, width, cap], place(((end ? -1 : 1) * (body + cap)) / 2), dark, "smooth", options);
      const band = place((end ? -0.3 : 0.3) * body);
      this.add([width * 1.06, width * 1.06, body * 0.07], band, trim, "machinery", { sides: 10, rotate });
    }
  }

  /** Panels on a boom that starts at `at` and leads to the left or right. */
  solarWing([x, y, z]: Triple, side: number, length: number, panels: number, width: number): void {
    const { dark } = this.palette;
    const rotate = [this.between(-0.5, 0.5), 0, 0] as const;
    this.beam([x, y, z], [x + side * length, y, z], length * 0.025, length * 0.025, dark, "lattice", { grain: 0.4 });
    const step = (length * 0.85) / panels;
    for (let i = 0; i < panels; i++) {
      const px = x + side * (length * 0.15 + step * (i + 0.5));
      this.add([step * 0.9, 5, width], [px, y, z], "#ffffff", "solar", { rotate });
      this.add([step * 0.94, 9, width * 0.03], [px, y, z], dark, "machinery", { rotate });
    }
  }

  /** An antenna on a short mast that points away from the station. */
  dish(at: Triple, width: number, direction: Vector3): void {
    const rotate = along(direction);
    const place = (away: number): Triple => {
      const { x, y, z } = direction.clone().setLength(away).add(new Vector3(...at));
      return [x, y, z];
    };
    const { dark, hull } = this.palette;
    this.add([width * 0.14, width * 0.14, width * 0.6], place(width * 0.3), dark, "lattice", { rotate, grain: 0.3 });
    const bowl = { sides: 12, taper: [3.2, 3.2], rotate } as const;
    this.add([width * 0.3, width * 0.3, width * 0.22], place(width * 0.7), hull, "smooth", bowl);
    this.add([width * 0.04, width * 0.04, width * 0.4], place(width * 0.95), dark, "plates", { rotate });
  }

  /** What a ship stands on, with its lights, clamps and fuel tower. */
  pad({ position: { x, y, z }, yaw, size }: Berth): void {
    const { dark, trim, hull, glow } = this.palette;
    const { width, reach } = PADS[size];
    /** Relative to the small one. */
    const scale = width / PADS.small.width;
    const top = y - PAD_DROP;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    /** From the ship's own directions. */
    const beside = (right: number, up: number, ahead: number): Triple => [
      x + right * cos + ahead * sin,
      top + up,
      z - right * sin + ahead * cos,
    ];
    const rotate: Triple = [0, yaw, 0];
    this.column([x, top, z], -1, width, width, 5, hull, "deck", { sides: 8, grain: 0.5 * scale });
    this.column([x, top - 1.5, z], -1, width + 5, width + 5, 3, "#ffffff", "hazard", { sides: 8, grain: 0.12 });
    this.column([x, top - 5, z], -1, width * 0.8, width * 0.8, 9, dark, "machinery", { sides: 8, taper: [0.6, 0.6], grain: 0.4 * scale });
    for (const side of [-1, 1]) {
      for (const ahead of [-7, 4]) {
        const at = beside(side * reach * 0.375, 1.1, ahead * scale);
        this.add([1.6 * scale, 2.2, 2.6 * scale], at, trim, "paint", { rotate, grain: 0.05 });
      }
      // Lines that guide the ship in.
      this.light([0.7 * scale, 0.5, width * 0.55], beside(side * width * 0.22, 0.1, 0), glow, rotate);
      this.light([1.4, 1.4, 1.4], beside(side * width * 0.19, 0.6, width * 0.45), GREEN, rotate);
      this.light([1.4, 1.4, 1.4], beside(side * width * 0.19, 0.6, width * -0.45), RED, rotate);
    }
    // On the first side where it is not in the way of others.
    const first = this.pick([-1, 1]);
    const tower = (side: number): Block => ({
      size: [4 * scale, 22 * scale, 4 * scale],
      at: beside(side * width * 0.41, 9 * scale, width * -0.35),
      color: dark,
      surface: "lattice",
      rotate,
      grain: 0.05,
    });
    const side = [first, -first].find((candidate) => this.loose(tower(candidate)));
    if (!side) return;
    this.add([9 * scale, 5 * scale, 7 * scale], beside(side * width * 0.41, 2 * scale, width * -0.35), this.color(), "machinery", { rotate, grain: 0.1 });
    this.add([14 * scale, 1.2 * scale, 1.2 * scale], beside(side * (width * 0.41 - 6 * scale), 16 * scale, width * -0.35), trim, "paint", { rotate, grain: 0.05 });
    this.light([5 * scale, 0.8, 0.8], beside(side * (width * 0.41 - 4 * scale), 15 * scale, width * -0.35), "#e8f3ff", rotate);
  }

  /** Stacked containers with their base at `at`, unless they are in the way of ships. */
  crates([x, y, z]: Triple, scale: number): void {
    const rotate = [0, this.pick([0, 0, Math.PI / 2]), 0] as const;
    const levels = this.whole(1, 3);
    for (let level = 0; level < levels; level++) {
      const added = this.loose({
        size: [scale, scale * 0.9, scale * 2.4],
        at: [x + this.between(-0.1, 0.1) * scale, y + scale * 0.9 * (level + 0.5), z],
        color: this.pick([...CARGO_COLORS, this.palette.trim]),
        surface: "cargo",
        grain: scale / 90,
        rotate,
      });
      if (!added) return;
    }
  }
}

/** The solid body around a hall. */
export interface Hub {
  /** Half of its size to the sides, and above and below. */
  x: number;
  y: number;
  back: number;
  front: number;
}

/** How far the walls of a hub are from the z axis in some direction. */
export function edgeOf({ x, y }: { x: number; y: number }, angle: number): number {
  return Math.min(x / Math.max(1e-9, Math.abs(Math.cos(angle))), y / Math.max(1e-9, Math.abs(Math.sin(angle))));
}

/** Walls around the hall and the tunnel, both furnished, and with panels all over the outside. */
export function buildHub(kit: StationKit, wall: number): Hub {
  const { room, entry, berths, gate } = kit.layout;
  const { x: hw, y: hh, z: front } = room.max;
  const back = room.min.z;
  const { halfWidth: ew, halfHeight: eh, front: mouth } = entry!;
  const { hull, dark, trim, glow } = kit.palette;
  const hub: Hub = { x: hw + wall, y: hh + wall, back: back - wall, front: front + wall };
  const depth = hub.front - hub.back;
  const middle = (hub.front + hub.back) / 2;
  const neck = wall * 0.6;
  const length = mouth - front;

  kit.add([hw * 2, hh * 2, wall], [0, 0, back - wall / 2], dark, "plates");
  for (const side of [-1, 1]) {
    kit.add([hub.x * 2, wall, depth], [0, side * (hh + wall / 2), middle], dark, "plates");
    kit.add([wall, hh * 2, depth], [side * (hw + wall / 2), 0, middle], dark, "plates");
    // The front leaves the tunnel open. Its walls are a little further in, so that they do not flicker.
    kit.add([hw * 2, hh - eh - 1, wall], [0, side * (eh + 1 + (hh - eh - 1) / 2), front + wall / 2], dark, "plates");
    kit.add([hw - ew - 1, eh * 2, wall], [side * (ew + 1 + (hw - ew - 1) / 2), 0, front + wall / 2], dark, "plates");
    // The tunnel, with a frame around its mouth.
    kit.add([(ew + neck) * 2, neck, length], [0, side * (eh + neck / 2), front + length / 2], hull, "panels");
    kit.add([neck, eh * 2, length], [side * (ew + neck / 2), 0, front + length / 2], hull, "smooth", { windows: true });
    const frame = mouth + neck * 0.5;
    kit.add([ew * 2 + neck * 1.6, neck * 0.5, neck], [0, side * (eh + neck * 0.25), frame], "#ffffff", "hazard", {
      grain: wall / 180,
    });
    kit.add([neck * 0.5, eh * 2, neck], [side * (ew + neck * 0.25), 0, frame], trim, "paint");
    kit.light([ew * 2, wall / 18, 8], [0, side * (eh + 3), mouth + neck * 0.9], glow);
    kit.light([wall / 18, eh * 2, 8], [side * (ew + 3), 0, mouth + neck * 0.9], glow);
    for (let z = front + 30; z < mouth; z += wall * 0.7) kit.light([3, eh * 1.6, 5], [side * (ew - 1), 0, z], glow);
    // Buttresses beside the tunnel.
    const buttress = [(hub.x - ew) * 0.5, eh * 1.5, length * 0.8] as const;
    kit.add(buttress, [side * (ew + neck + buttress[0] / 2), 0, front + wall + buttress[2] / 2], dark, "panels", {
      taper: [0.35, 0.6],
    });
    // Beacons that mark the way.
    for (let z = mouth + 250; z < gate; z += gate / 9) {
      kit.light([7, 7, 7], [side * (ew + 20), -eh, z], side < 0 ? RED : GREEN);
    }
  }

  const outside = { cell: wall * 3.2, depth: [wall * 0.08, wall * 0.45] as const, windows: 0.45 };
  const surfaces = ["plates", "plates", "paint", "ribbed", "tiles", "machinery"] as const;
  const width = [-hub.x, hub.x] as const;
  const lengthwise = [hub.back, hub.front] as const;
  for (const sign of [-1, 1] as const) {
    const flanks = [...surfaces, "glass"] as const;
    kit.clad({ ...outside, axis: "x", sign, at: sign * hub.x, u: lengthwise, v: [-hub.y, hub.y], surfaces: flanks });
    const roof = { surfaces: [...surfaces, "deck", "lattice"], windows: 0.2 } as const;
    kit.clad({ ...outside, axis: "y", sign, at: sign * hub.y, u: width, v: lengthwise, ...roof });
    const above = sign > 0 ? ([eh + neck, hub.y] as const) : ([-hub.y, -eh - neck] as const);
    kit.clad({ ...outside, axis: "z", sign: 1, at: hub.front, u: width, v: above, surfaces });
  }
  const stern = ["machinery", "lattice", "plates"] as const;
  kit.clad({ ...outside, axis: "z", sign: -1, at: hub.back, u: width, v: [-hub.y, hub.y], surfaces: stern });

  furnishHall(kit, room, berths);
  return hub;
}

function furnishHall(kit: StationKit, room: Box, berths: readonly Berth[]): void {
  const { x: hw, y: hh, z: front } = room.max;
  const back = room.min.z;
  const length = front - back;
  const middle = (front + back) / 2;
  const large = hw > 500;
  const { hull, alt, dark, trim, glow } = kit.palette;
  const { halfWidth: ew, halfHeight: eh } = kit.layout.entry!;

  // Different walls, floor and ceiling.
  const inside = { cell: large ? 320 : 170, depth: [2, large ? 16 : 9] as const };
  const walls = ["plates", "ribbed", "machinery", "paint", "glass"] as const;
  const width = [-hw, hw] as const;
  const height = [-hh, hh] as const;
  const lengthwise = [back, front] as const;
  const floor = { surfaces: ["deck"], depth: [2, 3], cell: inside.cell * 1.5 } as const;
  kit.clad({ ...floor, axis: "y", sign: 1, at: -hh, u: width, v: lengthwise });
  const ceiling = ["lattice", "machinery", "ribbed"] as const;
  kit.clad({ ...inside, axis: "y", sign: -1, at: hh, u: width, v: lengthwise, surfaces: ceiling });
  kit.clad({ ...inside, axis: "z", sign: 1, at: back, u: width, v: height, surfaces: walls, windows: 0.3 });
  for (const sign of [-1, 1] as const) {
    kit.clad({ ...inside, axis: "x", sign, at: -sign * hw, u: lengthwise, v: height, surfaces: walls, windows: 0.25 });
    const beside = sign > 0 ? ([ew, hw] as const) : ([-hw, -ew] as const);
    kit.clad({ ...inside, axis: "z", sign: -1, at: front, u: beside, v: height, surfaces: walls, windows: 0.2 });
    const above = sign > 0 ? ([eh, hh] as const) : ([-hh, -eh] as const);
    kit.clad({ ...inside, axis: "z", sign: -1, at: front, u: [-ew, ew], v: above, surfaces: ["plates", "machinery"] });
  }

  // Frames that carry the ceiling, and long lights between them.
  const rib = large ? 30 : 14;
  const step = large ? 300 : 125;
  for (let z = back + step / 2; z < front; z += step) {
    kit.add([hw * 2, rib, rib], [0, hh - rib / 2, z], dark, "lattice", { grain: 0.3 });
    for (const side of [-1, 1]) {
      kit.add([rib, hh * 2, rib], [side * (hw - rib / 2), 0, z], kit.chance(0.3) ? trim : dark, "smooth");
      kit.light([1.5, hh * 0.8, rib * 0.3], [side * (hw - rib - 0.5), hh * 0.3, z], glow);
    }
  }
  for (const x of [-0.55, -0.2, 0.2, 0.55]) {
    kit.light([large ? 14 : 6, 3, length * 0.92], [x * hw, hh - rib - 3, middle], "#e8f3ff");
  }
  // The way through the middle of the floor.
  for (const side of [-1, 1]) kit.light([3, 1, length - 60], [side * ew * 0.6, -hh + 4, middle], "#ffb454");

  // The control room at the far end.
  const [wide, tall, deep] = [hw * 0.55, hh * 0.32, large ? 130 : 60];
  const level = hh * 0.38;
  kit.add([wide, tall, deep], [0, level, back + deep / 2], hull, "glass", { windows: true });
  kit.add([wide * 1.1, tall * 0.2, deep * 1.15], [0, level - tall * 0.6, back + deep / 2], trim, "paint");
  kit.light([wide * 0.8, 4, 3], [0, level - tall * 0.6, back + deep * 1.08], glow);

  // Pads stand on the floor, or hang on the walls above it.
  const low = Math.min(...berths.map(({ position }) => position.y));
  for (const berth of berths) {
    kit.pad(berth);
    const { x, y, z } = berth.position;
    const { width: across } = PADS[berth.size];
    const base = y - PAD_DROP - 14;
    const side = Math.sign(x);
    // The bridge to the wall.
    kit.beam([x + side * across * 0.45, base + 7, z], [side * hw, base + 7, z], across * 0.25, 6, alt, "deck", { grain: 0.3 });
    if (y === low) {
      const foot = { sides: 8, taper: [1.5, 1.5], grain: 0.4 } as const;
      kit.column([x, base, z], -1, across * 0.42, across * 0.42, base + hh, alt, "machinery", foot);
    } else {
      kit.beam([x, base - 4, z], [side * hw, base - hh * 0.22, z], across * 0.25, 22, dark, "lattice", { grain: 0.3 });
    }
  }
  if (large) {
    // Balconies behind the pads.
    const across = hw - Math.abs(berths[0]!.position.x) - 45;
    for (const y of new Set(berths.map(({ position }) => position.y))) {
      if (y === low) continue;
      const top = y - PAD_DROP - 8;
      for (const side of [-1, 1]) {
        const x = side * (hw - across / 2);
        kit.add([across, 16, length - 80], [x, top - 8, middle], alt, "deck");
        kit.add([across * 0.96, 8, length - 80], [x, top - 20, middle], dark, "lattice", { grain: 0.5 });
        kit.light([3, 3, length - 90], [side * (hw - across - 1), top - 6, middle], glow);
      }
    }
  }

  // Cranes under the ceiling.
  const cranes = kit.whole(2, large ? 5 : 3);
  for (let i = 0; i < cranes; i++) {
    const z = kit.between(back + 60, front - 60);
    const x = kit.between(-0.5, 0.5) * hw;
    const beam = large ? 26 : 12;
    const y = hh - rib - beam;
    kit.add([hw * 2 - rib * 2, beam, beam], [0, y, z], "#ffffff", "hazard", { grain: 0.4 });
    const cable = kit.between(0.1, 0.4) * hh;
    const size = [beam * 2.4, beam * 1.4, beam * 2.4] as const;
    if (!kit.loose({ size, at: [x, y - beam * 0.8, z], color: dark, surface: "machinery", grain: 0.4 })) continue;
    kit.loose({ size: [1.5, cable, 1.5], at: [x, y - beam * 1.4 - cable / 2, z], color: dark });
  }

  // Cargo that waits on the floor.
  for (let i = 0; i < (large ? 90 : 24); i++) {
    const scale = kit.between(9, large ? 26 : 13);
    kit.crates([kit.between(-0.92, 0.92) * hw, -hh + 3, kit.between(back + 40, front - 40)], scale);
  }
}

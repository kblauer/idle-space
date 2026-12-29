import { PADS, type StationLayout, type StationVariant } from "@idle/shared";
import { Vector3 } from "three";
import type { Block, Triple } from "./geometry";
import { buildHub, CARGO_COLORS, edgeOf, GREEN, type Hub, RED, StationKit } from "./stationKit";

/** The textures of stations repeat after this many metres. */
export const STATION_TILE = 180;

const BUILDERS: Readonly<Record<StationVariant, (kit: StationKit) => void>> = {
  terrace: buildTerrace,
  pier: buildPier,
  mast: buildMast,
  ring: buildRing,
  spire: buildSpire,
  cluster: buildCluster,
  citadel: buildCitadel,
  disc: buildDisc,
  dockyard: buildDockyard,
};

/** All blocks of a station, in station coordinates. Every layout gives a different one, and always the same. */
export function stationBlocks(layout: StationLayout): { hull: Block[]; lights: Block[] } {
  const kit = new StationKit(layout);
  BUILDERS[layout.variant](kit);
  return kit;
}

// Small stations: a body with its berths on platforms in front of it.

/** Stacked drums, with pods, tanks and antennas around them. */
function buildCore(kit: StationKit, sections: number, width: number): void {
  const { dark, trim, glow } = kit.palette;
  const z = 40;
  const heights = Array.from({ length: sections }, () => kit.between(90, 170));
  const bottom = -heights.reduce((a, b) => a + b, 0) * 0.55;
  let y = bottom;
  for (const height of heights) {
    const wide = width * kit.between(0.75, 1.1);
    const surface = kit.surface(["plates", "paint", "ribbed", "glass", "tiles"]);
    kit.column([0, y, z], 1, wide, wide, height, kit.color(), surface, { sides: kit.pick([6, 8, 12]), windows: true });
    const band = kit.pick(["machinery", "hazard"] as const);
    kit.column([0, y - 9, z], 1, wide * 1.08, wide * 1.08, 18, kit.chance(0.5) ? trim : dark, band, { sides: 12 });
    kit.light([wide * 0.5, 4, 4], [0, y + height * 0.75, z + wide / 2 + 3], glow);
    y += height;
  }
  kit.tower([0, y, z], 1, width * 0.5, kit.whole(1, 2), [50, 110]);
  kit.tower([0, bottom, z], -1, width * 0.55, 1, [60, 120]);

  // Pods on arms to the sides and the back.
  const pods = kit.whole(2, 4);
  for (let i = 0; i < pods; i++) {
    const angle = Math.PI * (0.5 + (i + 0.5) / pods);
    const away = kit.between(300, 400);
    const at: Triple = [Math.sin(angle) * away, kit.between(-120, 160), z + Math.cos(angle) * away];
    kit.beam([0, at[1], z], at, 26, 26, dark, "lattice", { grain: 0.3 });
    if (kit.chance(0.5)) kit.tank(at, kit.between(80, 130), kit.between(170, 260), angle);
    else {
      const size = kit.between(90, 140);
      const surface = kit.surface(["paint", "glass", "plates"]);
      const options = { sides: kit.pick([4, 6, 8]), windows: true };
      kit.column([at[0], at[1] - size * 0.6, at[2]], 1, size, size, size * 1.2, kit.color(), surface, options);
    }
  }
  for (const side of [-1, 1]) {
    const wing: Triple = [side * width * 0.4, kit.between(170, 260), z - 60];
    if (kit.chance(0.75)) kit.solarWing(wing, side, 430, kit.whole(2, 4), kit.between(110, 190));
    const direction = new Vector3(side, 0.8, kit.between(-1, 0.6));
    if (kit.chance(0.6)) kit.dish([side * width * 0.3, y - 30, z + 20], kit.between(50, 90), direction);
  }
  for (let i = 0; i < 26; i++) {
    const angle = kit.between(0, 2 * Math.PI);
    const size = kit.between(12, 34);
    const at: Triple = [
      Math.sin(angle) * width * 0.5,
      kit.between(bottom + 30, y - 30),
      z + Math.cos(angle) * width * 0.5,
    ];
    const surface = kit.surface(["machinery", "plates", "foil"]);
    kit.add([size, size * kit.between(0.5, 1.6), size], at, kit.color(), surface, { rotate: [0, angle, 0], grain: 0.4 });
  }
}

/** Buoys that mark the way to a station without a tunnel. */
function placeBuoys(kit: StationKit): void {
  const { gate, berths } = kit.layout;
  for (let z = 900; z < gate - 60; z += 90) {
    for (const side of [-1, 1]) kit.light([5, 5, 5], [side * 150, berths[0]!.position.y, z], side < 0 ? RED : GREEN);
  }
}

/** The area that contains all berths, and how high the decks below them are. */
function padsOf(kit: StationKit) {
  const pads = kit.layout.berths.map(({ position, size }) => ({ ...position, half: PADS[size].width / 2 }));
  return {
    top: Math.min(...pads.map(({ y }) => y)) - 9,
    side: Math.max(...pads.map(({ x, half }) => Math.abs(x) + half)),
    back: Math.min(...pads.map(({ z, half }) => z - half)),
    front: Math.max(...pads.map(({ z, half }) => z + half)),
  };
}

/** One wide deck for all ships. */
function buildTerrace(kit: StationKit): void {
  buildCore(kit, kit.whole(3, 4), kit.between(240, 320));
  const { alt, dark, trim, glow } = kit.palette;
  const { top, side, back, front } = padsOf(kit);
  const [half, from, to] = [side + 36, 150, front + 30];
  const middle = (from + to) / 2;
  kit.add([half * 2, 20, to - from], [0, top - 10, middle], alt, "deck");
  kit.add([half * 2 - 16, 26, to - from - 16], [0, top - 32, middle], dark, "machinery");
  kit.add([half * 2 + 6, 8, 6], [0, top - 7, to], "#ffffff", "hazard", { grain: 0.3 });
  kit.light([half * 1.6, 3, 3], [0, top - 2, to + 4], glow);
  for (const sign of [-1, 1]) {
    kit.add([6, 8, to - from], [sign * half, top - 7, middle], trim, "paint");
    kit.light([3, 3, to - back + 10], [sign * (half + 4), top - 2, (back - 10 + to) / 2], glow);
    kit.beam([sign * half * 0.7, top - 40, to - 80], [sign * 60, top - 240, 90], 24, 24, dark, "lattice", { grain: 0.3 });
    // A hut and some cargo at the edge.
    kit.add([36, 30, 60], [sign * (half - 24), top + 15, 260], kit.color(), "paint", { windows: true });
    for (let i = 0; i < 6; i++) kit.crates([sign * (half - kit.between(12, 60)), top, kit.between(300, back - 15)], 9);
  }
  for (const berth of kit.layout.berths) kit.pad(berth);
  placeBuoys(kit);
}

/** A long and narrow pier with ships on both sides. */
function buildPier(kit: StationKit): void {
  buildCore(kit, kit.whole(2, 3), kit.between(300, 380));
  const { alt, dark, trim, glow } = kit.palette;
  const { top, front } = padsOf(kit);
  const [from, to] = [150, front + 60];
  const middle = (from + to) / 2;
  kit.add([46, 22, to - from], [0, top - 11, middle], alt, "deck", { grain: 0.5 });
  kit.add([34, 30, to - from - 10], [0, top - 36, middle], dark, "lattice", { grain: 0.4 });
  for (const side of [-1, 1]) kit.light([2, 2, to - from - 60], [side * 22, top + 1, middle], glow);
  for (const berth of kit.layout.berths) {
    const { x, z } = berth.position;
    kit.pad(berth);
    kit.beam([0, top - 16, z], [x, top - 16, z], 26, 14, trim, "smooth");
  }
  for (let z = 230; z < front - 30; z += 125) kit.tank([0, top - 85, z], 60, 120);
  placeBuoys(kit);
}

/** Single platforms at different heights, each at the end of its own arm. */
function buildMast(kit: StationKit): void {
  buildCore(kit, kit.whole(4, 5), kit.between(170, 230));
  const { alt, dark } = kit.palette;
  for (const berth of kit.layout.berths) {
    const { x, y, z } = berth.position;
    const { width } = PADS[berth.size];
    const root = x * 0.3;
    kit.pad(berth);
    kit.column([x, y - 19, z], -1, width * 0.65, width * 0.65, 34, dark, "machinery", { sides: 8, taper: [0.5, 0.5], grain: 0.5 });
    kit.beam([root, y - 30, 60], [x, y - 30, z], 20, 18, alt, "panels", { grain: 0.5 });
    kit.beam([root, y - 130, 60], [x, y - 44, z - 14], 12, 12, dark, "lattice", { grain: 0.2 });
    kit.strip([root, y - 20, 100], [x, y - 20, z - width * 0.58], 2);
  }
  placeBuoys(kit);
}

// Medium stations: a hub around the hall.

/** The hub in a large wheel. */
function buildRing(kit: StationKit): void {
  const hub = buildHub(kit, 90);
  for (const up of [-1, 1] as const) {
    const roof = up * (hub.y + 5);
    kit.tower([0, roof, -150], up, kit.between(300, 380), kit.whole(2, 4), up > 0 ? [170, 250] : [130, 190]);
    for (const side of [-1, 1]) {
      if (kit.chance(0.5)) kit.tower([side * 260, roof, kit.between(-350, 150)], up, 120, 2, [80, 160]);
    }
  }
  kit.ring(1_430, -140, 2 * kit.whole(3, 6), kit.between(80, 105), hub);
  if (kit.chance(0.45)) {
    kit.ring(kit.between(820, 1_000), -140 - kit.between(150, 260), 2 * kit.whole(3, 5), 60, hub);
  }
  finishMedium(kit, hub);
}

/** Tall towers up and down, and arms to all sides but the front. */
function buildSpire(kit: StationKit): void {
  const hub = buildHub(kit, 90);
  const { dark, trim } = kit.palette;
  const z = -120;
  for (const up of [-1, 1] as const) {
    const base = up * (hub.y + 5);
    const width = kit.between(380, 470);
    const foot = { sides: 8, taper: [0.8, 0.8] } as const;
    kit.column([0, base, z], up, width * 1.35, width * 1.35, 60, dark, "machinery", foot);
    kit.tower([0, base + up * 60, z], up, width, kit.whole(3, 4), [190, 250]);
    const collar = base + up * kit.between(200, 420);
    const disc = { sides: 16, windows: true, taper: [0.9, 0.9] } as const;
    kit.column([0, collar, z], up, 760, 760, 50, kit.color(), "smooth", disc);
    kit.column([0, collar + up * 50, z], up, 640, 640, 18, trim, "solar", { sides: 16 });
  }
  const arms = kit.whole(3, 6);
  for (let i = 0; i < arms; i++) {
    // 0 is the front, where ships come from.
    const angle = Math.PI * (0.4 + (1.2 * i) / (arms - 1));
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const away = kit.between(1_050, 1_350);
    const inner = edgeOf({ x: cos > 0 ? hub.front : -hub.back, y: hub.x }, angle) - 15;
    kit.beam([sin * inner, 0, cos * inner], [sin * away, 0, cos * away], 60, 70, dark, "lattice", { grain: 0.5 });
    for (const up of [-1, 1] as const) {
      const tip: Triple = [sin * away, up * 40, cos * away];
      kit.tower(tip, up, kit.between(150, 210), kit.whole(1, 3), [90, 160]);
    }
    const surface = kit.surface(["paint", "plates", "glass"]);
    kit.column([sin * away, -45, cos * away], 1, 280, 280, 90, kit.color(), surface, { sides: 8, windows: true });
  }
  finishMedium(kit, hub);
}

/** Long drums tied to the hub. */
function buildCluster(kit: StationKit): void {
  const hub = buildHub(kit, 90);
  const { dark, trim, glow } = kit.palette;
  const count = kit.whole(5, 8);
  const turn = kit.between(0, 1);
  for (let i = 0; i < count; i++) {
    const angle = ((i + turn) / count) * 2 * Math.PI;
    const width = kit.between(230, 370);
    const edge = edgeOf(hub, angle);
    const away = edge + width * 0.5 + kit.between(110, 330);
    const [x, y] = [Math.cos(angle) * away, Math.sin(angle) * away];
    const z = kit.between(-330, 0);
    const length = kit.between(620, 1_100);
    const surface = kit.surface(["plates", "paint", "ribbed", "glass", "tiles"]);
    const sides = kit.pick([8, 10, 12]);
    kit.add([width, width, length], [x, y, z], kit.color(), surface, { sides, windows: true });
    for (const end of [-1, 1]) {
      const rim = end > 0 ? trim : dark;
      kit.add([width * 1.08, width * 1.08, 40], [x, y, z + (end * length) / 2], rim, "machinery", { sides });
      kit.add([width * 0.7, width * 0.7, 50], [x, y, z + end * (length / 2 + 40)], kit.color(), "smooth", { sides });
      const tie = z + end * 150;
      const wall: Triple = [Math.cos(angle) * (edge - 15), Math.sin(angle) * (edge - 15), tie];
      kit.beam(wall, [x, y, tie], 50, 60, dark, "lattice", { grain: 0.4 });
    }
    kit.light([width * 0.4, 6, 6], [x, y, z + length / 2 + 68], glow);
  }
  const up = kit.pick([-1, 1] as const);
  kit.tower([0, up * (hub.y + 5), -450], up, 220, kit.whole(3, 4), [150, 240]);
  finishMedium(kit, hub);
}

function finishMedium(kit: StationKit, hub: Hub): void {
  const { dark } = kit.palette;
  // The reactor.
  const z = hub.back - 150;
  const reactor = { rotate: [0, Math.PI, 0], taper: [0.6, 0.6], sides: kit.pick([4, 8]) } as const;
  kit.add([520, 400, 220], [0, 0, z], dark, "machinery", reactor);
  kit.light([180, 120, 6], [0, 0, z - 114]);
  if (kit.chance(0.7)) {
    const [panels, width] = [kit.whole(3, 5), kit.between(300, 460)];
    for (const side of [-1, 1]) kit.solarWing([side * 200, 0, z], side, 1_000, panels, width);
  }
  placeDishes(kit, hub, kit.whole(2, 5), [70, 150]);
  scatter(kit, hub, 70, 1);
}

/** On the roof and below. */
function placeDishes(kit: StationKit, hub: Hub, count: number, width: readonly [number, number]): void {
  for (let i = 0; i < count; i++) {
    const up = kit.pick([-1, 1]);
    const direction = new Vector3(kit.between(-1, 1), up * kit.between(0.5, 1), kit.between(-0.4, 1));
    const z = kit.between(hub.back + 60, hub.front - 60);
    kit.dish([kit.between(-0.85, 0.85) * hub.x, up * hub.y, z], kit.between(...width), direction);
  }
}

/** Small structures on the roof and below. */
function scatter(kit: StationKit, hub: Hub, count: number, scale: number): void {
  for (let i = 0; i < count; i++) {
    const [w, h, d] = [kit.between(20, 90) * scale, kit.between(20, 60) * scale, kit.between(20, 110) * scale];
    const y = kit.pick([-1, 1]) * (hub.y + h / 2);
    const at: Triple = [kit.between(-1, 1) * (hub.x - w / 2), y, kit.between(hub.back + d, hub.front - d)];
    const surface = kit.surface(["machinery", "plates", "ribbed", "foil", "cargo", "paint"]);
    kit.add([w, h, d], at, kit.color(), surface, { grain: 0.5 });
  }
}

// Large stations: several times the size of the others.

/** Several rings around a hub that carries a town. */
function buildCitadel(kit: StationKit): void {
  const hub = buildHub(kit, 160);
  const rings = kit.whole(2, 3);
  for (let i = 0; i < rings; i++) {
    const radius = 2_050 + (i * 1_900) / (rings - 1);
    kit.ring(radius, -350 + kit.between(-250, 250), 2 * kit.whole(5, 9), kit.between(110, 160) + i * 20, hub);
  }
  for (const up of [-1, 1] as const) {
    const roof = up * hub.y;
    const height = up > 0 ? 900 : 550;
    kit.city(roof, up, 90, placeOn(kit, hub), (x) => height * (1 - 0.7 * Math.abs(x / hub.x)), [70, 210]);
    kit.tower([0, roof, -300], up, kit.between(420, 560), kit.whole(4, 5), up > 0 ? [420, 520] : [260, 360]);
  }
  finishLarge(kit, hub);
}

/** Two huge discs above and below the hub, with cities on them. */
function buildDisc(kit: StationKit): void {
  const hub = buildHub(kit, 160);
  const { hull, alt, dark, trim, glow } = kit.palette;
  const z = -700;
  const sides = kit.pick([8, 12, 24]);
  for (const up of [-1, 1] as const) {
    const radius = up > 0 ? kit.between(2_700, 3_250) : kit.between(1_500, 2_500);
    const base = up * (hub.y + 40);
    const slab = (y: number, share: number, thick: number) =>
      [[0, base + up * y, z] as const, up, radius * share, radius * share, thick] as const;
    kit.column(...slab(0, 2, 170), hull, "panels", { sides, windows: true, grain: 2 });
    kit.column(...slab(60, 2.06, 50), dark, "machinery", { sides, grain: 2 });
    kit.column(...slab(170, 1.88, 26), alt, "deck", { sides, grain: 3 });
    kit.column(...slab(170, 0.9, 110), trim, "smooth", { sides, windows: true });
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * 2 * Math.PI;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const inner = 1_250;
      // Girders under the overhang.
      if (radius > inner + 200) {
        const to: Triple = [sin * radius * 0.97, base, z + cos * radius * 0.97];
        kit.beam([sin * inner, base, z + cos * inner], to, 70, 60, dark, "lattice");
      }
      kit.light([20, 20, 20], [sin * radius * 1.03, base + up * 85, z + cos * radius * 1.03], glow);
      // Avenues.
      const avenue: Triple = [sin * radius * 0.7, base + up * 198, z + cos * radius * 0.7];
      kit.light([8, 3, radius * 0.4], avenue, glow, [0, angle, 0]);
    }
    const centre = radius * 0.45;
    const place = () => {
      const angle = kit.between(0, 2 * Math.PI);
      const away = centre + (radius * 0.9 - centre) * kit.between(0, 1) ** 1.3;
      return [Math.sin(angle) * away, z + Math.cos(angle) * away] as const;
    };
    const height = (x: number, at: number) => (up > 0 ? 800 : 480) * (1.15 - Math.hypot(x, at - z) / radius);
    kit.city(base + up * 190, up, up > 0 ? 330 : 170, place, height, [70, 230]);
    const middle = base + up * 270;
    kit.tower([0, middle, z], up, radius * 0.3, kit.whole(3, 4), up > 0 ? [420, 560] : [250, 380]);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * 2 * Math.PI + 0.3;
      const at: Triple = [Math.sin(angle) * radius * 0.32, middle, z + Math.cos(angle) * radius * 0.32];
      kit.tower(at, up, 260, 3, up > 0 ? [250, 420] : [130, 250]);
    }
  }
  finishLarge(kit, hub);
}

/** A spine behind the hub, with frames around ships that are being built. */
function buildDockyard(kit: StationKit): void {
  const hub = buildHub(kit, 160);
  const { hull, alt, dark, trim, glow } = kit.palette;
  const end = -4_000;
  for (const y of [-230, 230]) {
    kit.beam([0, y, hub.back + 10], [0, y, end], 170, 130, alt, "panels", { windows: true });
  }
  kit.beam([0, 0, hub.back + 10], [0, 0, end], 90, 330, dark, "lattice", { grain: 2 });
  const frames = kit.whole(4, 6);
  const sides = kit.pick([6, 8, 10]);
  const step = (hub.back - end - 300) / frames;
  const zOf = (frame: number) => hub.back - 250 - frame * step;
  for (let i = 0; i <= frames; i++) {
    const widest = Math.min(1_350, Math.sqrt(4_250 ** 2 - zOf(i) ** 2) - 250);
    kit.ring(widest * kit.between(0.85, 1), zOf(i), sides, 70, { x: 85, y: 290 });
  }
  // Unfinished hulls between the frames, on both sides of the spine.
  for (let i = 0; i < frames; i++) {
    for (const side of [-1, 1]) {
      if (kit.chance(0.2)) continue;
      const z = zOf(i + 0.5);
      const x = side * kit.between(430, 560);
      const width = kit.between(130, 230);
      const length = step * kit.between(0.8, 1.3);
      const done = kit.between(0.3, 0.8);
      const plated: Triple = [x, 0, z + (length * (1 - done)) / 2];
      const surface = kit.surface(["plates", "paint", "tiles"]);
      kit.add([width, width * 0.8, length * done], plated, hull, surface, { sides: 8, taper: [0.7, 0.6] });
      kit.add([width * 0.85, width * 0.65, length], [x, 0, z], dark, "lattice", { sides: 8 });
      kit.beam([side * 40, 0, z], [x, 0, z], 40, 40, "#ffffff", "hazard");
      kit.light([14, 14, length * 0.8], [x, width * 0.8, z], "#ffe2a0");
    }
  }
  const engine = { sides: 12, rotate: [0, Math.PI, 0], taper: [0.7, 0.7], grain: 2 } as const;
  kit.add([760, 760, 260], [0, 0, end + 60], dark, "machinery", engine);
  kit.light([330, 330, 20], [0, 0, end - 75], glow);
  for (const up of [-1, 1] as const) {
    const roof = up * hub.y;
    kit.city(roof, up, 60, placeOn(kit, hub), () => (up > 0 ? 420 : 260), [90, 260]);
    for (const side of [-1, 1]) {
      const at: Triple = [side * hub.x * 0.6, roof, kit.between(-700, 600)];
      kit.tower(at, up, kit.between(260, 360), kit.whole(3, 4), [260, 420]);
    }
  }
  // Arms with containers.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = hub.back + 350 + i * 750;
      const reach = kit.between(1_900, 2_900);
      kit.beam([side * (hub.x - 15), 0, z], [side * reach, 0, z], 110, 130, trim, "lattice");
      for (let x = hub.x + 260; x < reach - 100; x += 230) {
        for (const up of [-1, 1]) {
          if (kit.chance(0.2)) continue;
          const size = [200, kit.between(120, 260), kit.between(260, 440)] as const;
          kit.add(size, [side * x, up * (60 + size[1] / 2), z], kit.pick(CARGO_COLORS), "cargo");
        }
      }
      kit.light([24, 24, 24], [side * (reach + 12), 0, z], RED);
    }
  }
  finishLarge(kit, hub);
}

/** Random places on the roof of a hub. */
function placeOn(kit: StationKit, hub: Hub) {
  return () => [kit.between(-0.9, 0.9) * hub.x, kit.between(hub.back + 120, hub.front - 120)] as const;
}

function finishLarge(kit: StationKit, hub: Hub): void {
  scatter(kit, hub, 130, 1.8);
  placeDishes(kit, hub, kit.whole(3, 6), [160, 330]);
}

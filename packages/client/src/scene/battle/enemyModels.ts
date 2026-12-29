import { type EnemyId } from "@idle/shared";
import { Vector3 } from "three";
import { along, type Block, buildBlocks, type Model, type Triple } from "../geometry";

/**
 * The Riven look grown rather than built: ribs, claws and horns around a glowing core, in dark violet and dried red.
 * Nothing on them is a box, and nothing is blue, so that nobody takes them for the ship of a pilot.
 */
const CHITIN = "#4d3d5c";
const SHELL = "#8a2f3d";
const BONE = "#a08a86";
const FLESH = "#2f2338";
export const EMBER = "#ff4a22";

/** A horn or a limb from one point to another, which gets narrower. */
function horn(from: Triple, to: Triple, width: number, color: string, tip = 0.1, flat = 1): Block {
  const [a, b] = [new Vector3(...from), new Vector3(...to)];
  const middle = a.clone().add(b).multiplyScalar(0.5);
  return {
    size: [width, width * flat, a.distanceTo(b)],
    at: [middle.x, middle.y, middle.z],
    color,
    surface: "smooth",
    sides: 5,
    taper: [tip, tip],
    rotate: along(b.clone().sub(a)),
  };
}

/** A limb with a joint. */
const claw = (root: Triple, joint: Triple, tip: Triple, width: number, color = CHITIN, edge = SHELL): Block[] => [
  horn(root, joint, width, color, 0.75, 0.6),
  horn(joint, tip, width * 0.85, edge, 0.05, 0.5),
];

const eye = (at: Triple, size: number): Block => ({ size: [size, size, size], at, color: EMBER, sides: 6, taper: [0.4, 0.4] });

const mirrored = (part: (side: 1 | -1) => Block[]): Block[] => [...part(1), ...part(-1)];

export interface EnemyDesign {
  /** With the nose towards +z. */
  blocks: readonly Block[];
  lights: readonly Block[];
  /** Where the flames begin, and how wide they are. */
  engines: readonly { at: Triple; width: number }[];
  /** Where heavy shots come from, or all shots of those that have none. */
  muzzle: Triple;
  /** From its nose to its tail, in metres. */
  length: number;
}

/** Three hooks around an eye. 16 m long. */
const gnat: EnemyDesign = {
  blocks: [
    horn([0, 0, -7], [0, 0, 4], 4.4, CHITIN, 0.7),
    horn([0, 0, -4], [0, 0, -8.5], 3.4, FLESH, 0.5),
    ...[0, 1, 2].flatMap((i) => {
      const angle = Math.PI / 2 + (i / 3) * 2 * Math.PI;
      const at = (radius: number, z: number): Triple => [Math.cos(angle) * radius, Math.sin(angle) * radius, z];
      return claw(at(1.4, -3), at(6, -0.5), at(3.2, 8), 2);
    }),
  ],
  lights: [eye([0, 0, 4.4], 2)],
  engines: [{ at: [0, 0, -8.4], width: 1.8 }],
  muzzle: [0, 0, 5],
  length: 16,
};

/** A crescent that flies with its tips ahead. 32 m long. */
const talon: EnemyDesign = {
  blocks: [
    horn([0, 0, -8], [0, 0, 9], 6, CHITIN, 0.35, 0.7),
    horn([0, 0, -6], [0, 1, -16], 4.6, FLESH, 0.3, 0.7),
    horn([0, 1.6, -5], [0, 7.5, -13], 2.4, SHELL, 0.1),
    ...mirrored((side) => [
      horn([side * 1.5, 0, -4], [side * 12, 0.8, -5], 5, CHITIN, 0.7, 0.35),
      horn([side * 11.5, 0.8, -5.5], [side * 17, 0, 3], 3.6, SHELL, 0.7, 0.4),
      horn([side * 16.8, 0, 2], [side * 12, -0.6, 16], 2.6, BONE, 0.05, 0.5),
      horn([side * 6, 0.4, -5], [side * 8, 2.5, -12], 1.8, SHELL),
    ]),
  ],
  lights: [eye([0, 0.4, 8.4], 2.2), ...mirrored((side) => [horn([side * 3, 1.2, -4], [side * 11, 1.8, -5], 0.8, EMBER, 0.4)])],
  engines: [-4.5, 4.5].map((x) => ({ at: [x, 0, -7.5], width: 2 })),
  muzzle: [0, 0, 10],
  length: 32,
};

/** A hunched body behind two raised arms. 70 m long. */
const mantis: EnemyDesign = {
  blocks: [
    horn([0, 0, -12], [0, 1, 16], 16, CHITIN, 0.6, 0.8),
    horn([0, 1, 14], [0, -1, 27], 9, SHELL, 0.4, 0.8),
    horn([0, 0, -9], [0, -2, -22], 15, FLESH, 0.7, 0.8),
    horn([0, -2, -20], [0, 3, -37], 10, CHITIN, 0.1, 0.8),
    ...[-12, -4, 4, 12].map((z) => horn([0, 5, z], [0, 12 - Math.abs(z) * 0.2, z - 9], 3, SHELL)),
    ...mirrored((side) => [
      horn([side * 5, 3, 8], [side * 19, 11, 12], 6, CHITIN, 0.7, 0.7),
      horn([side * 18.5, 11, 10], [side * 17, 2, 31], 5, SHELL, 0.5, 0.6),
      horn([side * 17, 2.5, 29], [side * 6, -4, 36], 3, BONE, 0.05, 0.6),
      ...claw([side * 6, -1, -4], [side * 17, -7, -10], [side * 14, -9, 8], 4),
      ...claw([side * 6, -1, -14], [side * 15, -5, -24], [side * 17, -8, -10], 3.4),
    ]),
  ],
  lights: [
    eye([0, 0, 27], 4.6),
    ...mirrored((side) => [
      horn([side * 7, 3, -6], [side * 6, 4, 10], 1.2, EMBER, 0.5),
      horn([side * 18.8, 9.4, 14], [side * 17.6, 4, 27], 1, EMBER, 0.4),
    ]),
  ],
  engines: [-6.5, 6.5].map((x) => ({ at: [x, -2, -21], width: 4 })),
  muzzle: [0, 0, 30],
  length: 70,
};

/** A blade above and one below a ribbed spine. 150 m long. */
const reaper: EnemyDesign = {
  blocks: [
    horn([0, 0, -34], [0, 0, 42], 24, CHITIN, 0.55, 0.8),
    horn([0, 0, -30], [0, 2, -72], 21, FLESH, 0.35, 0.8),
    horn([0, 0, 40], [0, -3, 56], 13, SHELL, 0.45),
    // The scythes.
    horn([0, 6, -22], [0, 46, -16], 15, CHITIN, 0.65, 0.5),
    horn([0, 43, -20], [0, 52, 20], 11, SHELL, 0.7, 0.45),
    horn([0, 52, 17], [0, 30, 74], 8, BONE, 0.03, 0.4),
    horn([0, -6, -14], [0, -32, -10], 12, CHITIN, 0.65, 0.5),
    horn([0, -30, -13], [0, -35, 14], 8, SHELL, 0.7, 0.45),
    horn([0, -35, 12], [0, -20, 54], 6, BONE, 0.03, 0.4),
    ...mirrored((side) => [
      ...[-24, -8, 8, 24].flatMap((z) => claw([side * 9, 2, z], [side * 25, 8, z - 9], [side * 20, -8, z + 12], 5, CHITIN, z > 0 ? BONE : SHELL)),
      horn([side * 9, 3, -40], [side * 32, 14, -68], 8, SHELL, 0.1, 0.4),
    ]),
  ],
  lights: [
    eye([0, -2, 55], 8),
    horn([0, 45, -8], [0, 49, 16], 2, EMBER, 0.6),
    horn([0, -31, -6], [0, -33, 12], 1.6, EMBER, 0.6),
    ...mirrored((side) => [-16, 0, 16].map((z) => horn([side * 11, 4, z - 3], [side * 10.5, 4, z + 6], 2, EMBER, 0.6))),
  ],
  engines: [
    { at: [0, 1, -69], width: 9 },
    ...[-11, 11].map((x) => ({ at: [x, 0, -50] as const, width: 6 })),
  ],
  muzzle: [0, -2, 60],
  length: 150,
};

/** Jaws around a furnace, and a body like that of a whale. 340 m long. */
const leviathan: EnemyDesign = {
  blocks: [
    horn([0, 0, -30], [0, 0, 84], 62, CHITIN, 0.8, 0.8),
    horn([0, 0, -20], [0, 6, -112], 58, CHITIN, 0.45, 0.8),
    horn([0, 6, -104], [0, 18, -168], 28, FLESH, 0.15, 0.8),
    horn([0, 0, 80], [0, 0, 96], 48, FLESH, 0.8),
    // The jaws.
    ...[0, 1, 2, 3].flatMap((i) => {
      const angle = Math.PI / 4 + (i / 4) * 2 * Math.PI;
      const at = (radius: number, z: number): Triple => [Math.cos(angle) * radius, Math.sin(angle) * radius * 0.85, z];
      return [
        horn(at(22, 66), at(50, 100), 24, SHELL, 0.7, 0.6),
        horn(at(49, 96), at(42, 136), 17, SHELL, 0.6, 0.6),
        horn(at(42, 132), at(12, 172), 10, BONE, 0.03, 0.6),
      ];
    }),
    // A crest that gets lower towards the tail.
    ...[60, 32, 4, -24, -52, -80].map((z, i) => horn([0, 20, z], [0, 62 - i * 6, z - 34], 12, i % 2 ? BONE : SHELL, 0.05, 0.6)),
    ...mirrored((side) => [
      ...[48, 14, -20, -54].flatMap((z, i) =>
        claw([side * 24, 0, z], [side * (66 - i * 6), 14, z - 20], [side * (56 - i * 6), -26, z + 14], 13, CHITIN, i % 2 ? SHELL : BONE),
      ),
      // Fins at the tail.
      horn([side * 14, 6, -96], [side * 74, 26, -150], 22, SHELL, 0.1, 0.3),
      horn([side * 14, 0, -84], [side * 52, -30, -128], 15, CHITIN, 0.1, 0.3),
    ]),
  ],
  lights: [
    { size: [34, 34, 6], at: [0, 0, 96], color: EMBER, sides: 8, taper: [0.7, 0.7] },
    ...mirrored((side) => [
      eye([side * 17, 17, 84], 6),
      ...[34, 0, -34, -66].map((z) => horn([side * 27, 9, z - 9], [side * 27, 9, z + 9], 4, EMBER, 0.6)),
    ]),
  ],
  engines: [
    { at: [0, 14, -158], width: 12 },
    ...[-24, 24].map((x) => ({ at: [x, 4, -100] as const, width: 15 })),
  ],
  muzzle: [0, 0, 110],
  length: 340,
};

export const ENEMY_DESIGNS: Readonly<Record<EnemyId, EnemyDesign>> = { gnat, talon, mantis, reaper, leviathan };

const cache = new Map<EnemyId, { body: Model; lights: Model }>();

export function enemyModel(id: EnemyId): { body: Model; lights: Model } {
  let model = cache.get(id);
  if (!model) {
    const { blocks, lights, length } = ENEMY_DESIGNS[id];
    const tile = 6 + length / 12;
    cache.set(id, (model = { body: buildBlocks(blocks, tile), lights: buildBlocks(lights, tile) }));
  }
  return model;
}

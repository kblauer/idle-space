export const ENEMY_IDS = ["gnat", "talon", "mantis", "reaper", "leviathan"] as const;
export type EnemyId = (typeof ENEMY_IDS)[number];

/** A type of ship of the Riven, the raiders that contracts are about. */
export interface EnemyType {
  name: string;
  /** How easy it is to hit. */
  size: "small" | "medium" | "large";
  health: number;
  /** Of an ordinary shot. */
  damage: number;
  reloadMs: number;
  /** A shot that cannot be evaded. It charges for a while first, which everyone can see. */
  heavy?: { damage: number; pauseMs: number };
  /** What contracts pay for it, in credits. */
  bounty: number;
}

/** From the smallest to the largest. */
export const ENEMIES: Readonly<Record<EnemyId, EnemyType>> = {
  gnat: { name: "Gnat", size: "small", health: 45, damage: 4, reloadMs: 2_000, bounty: 40 },
  talon: { name: "Talon", size: "small", health: 160, damage: 13, reloadMs: 1_800, bounty: 130 },
  mantis: {
    name: "Mantis",
    size: "medium",
    health: 800,
    damage: 32,
    reloadMs: 2_200,
    heavy: { damage: 150, pauseMs: 11_000 },
    bounty: 520,
  },
  reaper: {
    name: "Reaper",
    size: "large",
    health: 4_200,
    damage: 90,
    reloadMs: 2_000,
    heavy: { damage: 650, pauseMs: 13_000 },
    bounty: 2_100,
  },
  leviathan: {
    name: "Leviathan",
    size: "large",
    health: 21_000,
    damage: 260,
    reloadMs: 1_600,
    heavy: { damage: 2_600, pauseMs: 15_000 },
    bounty: 9_000,
  },
};

/** One of them in a battle. All times are server epoch ms. */
export interface Enemy {
  /** Its number in the battle, from 0. */
  id: number;
  type: EnemyId;
  health: number;
  spawnAt: number;
  nextShotAt: number;
  /** When the next heavy shot begins to charge. */
  nextChargeAt: number;
  /** When the heavy shot goes off, while it is charging. */
  chargedAt: number | null;
  stunnedUntil: number;
  destroyedAt: number | null;
}

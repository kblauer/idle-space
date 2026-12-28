export const MINERALS = {
  silicate: { name: "Silicate", color: "#a39a8c", price: 4, weight: 40 },
  ferrite: { name: "Ferrite", color: "#b5694a", price: 7, weight: 28 },
  cobalt: { name: "Cobalt", color: "#4f7fd0", price: 14, weight: 17 },
  titanium: { name: "Titanium", color: "#c9dbe3", price: 26, weight: 10 },
  iridium: { name: "Iridium", color: "#c58af0", price: 60, weight: 5 },
} as const satisfies Record<string, Mineral>;

interface Mineral {
  name: string;
  color: string;
  /** Credits that stations pay per unit. */
  price: number;
  /** How common it is, relative to the others. */
  weight: number;
}

export type MineralId = keyof typeof MINERALS;
export const MINERAL_IDS = Object.keys(MINERALS) as MineralId[];

const TOTAL_WEIGHT = MINERAL_IDS.reduce((sum, id) => sum + MINERALS[id].weight, 0);

/** `roll` is in [0, 1). */
export function pickMineral(roll: number): MineralId {
  let left = roll * TOTAL_WEIGHT;
  return MINERAL_IDS.find((id) => (left -= MINERALS[id].weight) < 0) ?? MINERAL_IDS[0]!;
}

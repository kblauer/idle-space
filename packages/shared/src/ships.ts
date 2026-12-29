import type { ShipSize } from "./stationLayout";

export const SHIP_IDS = ["wayfarer", "halberd", "colossus"] as const;
export type ShipId = (typeof SHIP_IDS)[number];

/** A type of ship, as it is without any modules. */
export interface ShipType {
  name: string;
  description: string;
  /** Which pads it can land on. */
  size: ShipSize;
  /** In credits. Stations take ships back for the same price. */
  price: number;
  /** Top speed under normal engines, in metres per second. */
  speed: number;
  acceleration: number;
  /** How fast the FTL and warp drives spool and travel, relative to the smallest ship. */
  ftl: number;
  hold: number;
  shield: number;
  /** Damage that the hull takes before the ship has to give up a battle. */
  integrity: number;
  /** Firepower of the guns that are part of the ship. */
  guns: number;
  /** How much of what an engine module promises reaches a ship of this mass. */
  thrust: number;
  /**
   * The squares of the ship from above, with its nose at the top: `#` is hull, `T` a hardpoint and `E` an engine bay.
   * Follows the outline of the model.
   */
  hull: readonly string[];
}

export const SHIPS: Readonly<Record<ShipId, ShipType>> = {
  wayfarer: {
    name: "Wayfarer",
    description: "Small and quick, half freighter and half gunboat. Lands anywhere.",
    size: "small",
    price: 0,
    speed: 400,
    acceleration: 40,
    ftl: 1,
    hold: 100,
    shield: 0,
    integrity: 250,
    guns: 14,
    thrust: 1,
    hull: [
      "......T......",
      ".....#T#.....",
      ".....###.....",
      ".....###.....",
      ".....###.....",
      "T..#######..T",
      "T..#######..T",
      "T..#######..T",
      "T###########T",
      "T###########T",
      "...#######...",
      "...#######...",
      "...EEE.EEE...",
      "...EEE.EEE...",
      "...EEE.EEE...",
    ],
  },
  halberd: {
    name: "Halberd",
    description: "A long-necked gunship that carries the cargo of four Wayfarers. Needs a medium pad.",
    size: "medium",
    price: 50_000,
    speed: 320,
    acceleration: 26,
    ftl: 0.95,
    hold: 400,
    shield: 200,
    integrity: 700,
    guns: 40,
    thrust: 0.6,
    hull: [
      "......#####......",
      "......T###T......",
      "......T###T......",
      "......T###T......",
      ".......###.......",
      ".......###.......",
      ".......###.......",
      ".....#######.....",
      "T...#########...T",
      "T...#########...T",
      "T...#########...T",
      "T..###########..T",
      "T###############T",
      "T###############T",
      "T###############T",
      "T..###########..T",
      "...###########...",
      "...###########...",
      "..EEE..EEE..EEE..",
      "..EEE..EEE..EEE..",
      "..EEE..EEE..EEE..",
    ],
  },
  colossus: {
    name: "Colossus",
    description: "A town that flies, with a forked bow and room for everything. Too large for small stations.",
    size: "large",
    price: 400_000,
    speed: 240,
    acceleration: 15,
    ftl: 0.85,
    hold: 1_500,
    shield: 1_000,
    integrity: 2_000,
    guns: 110,
    thrust: 0.4,
    hull: [
      "....###.......###....",
      "....###.......###....",
      "....##T.......T##....",
      "....##T.......T##....",
      "....##T.......T##....",
      "....##T##...##T##....",
      "....##T#######T##....",
      "....#############....",
      "....######T######....",
      "....######T######....",
      "...#######T#######...",
      "T..#######T#######..T",
      "T..#######T#######..T",
      "T..###############..T",
      "T###################T",
      "T###################T",
      "T###################T",
      "T###################T",
      "T..###############..T",
      "T..###############..T",
      "...###############...",
      "...#######T#######...",
      "...#######T#######...",
      "...#######T#######...",
      "...###############...",
      "..EEE.EEE...EEE.EEE..",
      "..EEE.EEE...EEE.EEE..",
      "..EEE.EEE...EEE.EEE..",
    ],
  },
};

export function isShipId(id: unknown): id is ShipId {
  return typeof id === "string" && Object.hasOwn(SHIPS, id);
}

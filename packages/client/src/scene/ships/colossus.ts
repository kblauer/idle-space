import type { Block } from "../geometry";
import { DARK, engine, GREEN, HULL_COLOR, PALE, RED, type ShipDesign, STEEL } from "./design";

const ENGINES = [-39.2, -16.8, 16.8, 39.2] as const;
const ENGINE_Y = 4.6;
const STERN = -79.6;
/** How high the decks with hardpoints are: on the prongs, in front of the bridge and behind it. */
const DECK = { prong: 12.1, front: 15.4, spine: 22.5 } as const;

/**
 * A capital ship, 160 m long: two armoured prongs with a flight deck between them, a hull in three steps with containers
 * in its flanks, a bridge tower, short wings and four engines.
 */
function blocks(accent: string): Block[] {
  const list: Block[] = [
    // The lowest and widest step, from the wall behind the prongs to the engines.
    { size: [72, 15, 18], at: [0, 3.2, 31.5], color: HULL_COLOR, surface: "panels" },
    { size: [70, 15, 85], at: [0, 3.2, -20], color: HULL_COLOR, surface: "panels" },
    { size: [73, 2.2, 17], at: [0, 1, 31.5], color: accent, surface: "smooth" },
    { size: [73, 15.6, 2.4], at: [0, 3.2, 20], color: DARK, surface: "smooth" },
    { size: [50, 0.8, 80], at: [0, -4.5, -18], color: DARK, surface: "machinery", grain: 0.7 },
    // The second step carries the forward guns.
    { size: [44, 5, 92], at: [0, 12.7, -12], color: PALE, surface: "smooth", windows: true },
    { size: [44, 5, 7], at: [0, 12.7, 37.5], color: PALE, surface: "smooth", taper: [0.8, 0.3] },
    { size: [45, 1, 93], at: [0, 10.8, -12], color: STEEL, surface: "smooth" },
    { size: [9, 0.6, 32], at: [0, 15.2, 18], color: DARK, surface: "deck", grain: 0.4 },
    // The third step.
    { size: [28, 7, 58], at: [0, 18.6, -30], color: HULL_COLOR, surface: "panels" },
    { size: [28, 7, 5], at: [0, 18.6, 1.4], color: HULL_COLOR, surface: "smooth", taper: [0.8, 0.4] },
    { size: [28.6, 1.6, 58], at: [0, 19.6, -30], color: accent, surface: "smooth" },
    { size: [9, 0.6, 26], at: [0, 22.3, -46], color: DARK, surface: "deck", grain: 0.4 },
    // The bridge tower.
    { size: [20, 4, 15], at: [0, 23.6, -23], color: STEEL, surface: "smooth", taper: [0.9, 0.7] },
    { size: [15, 4.4, 10], at: [0, 27, -24], color: PALE, surface: "smooth", windows: true },
    { size: [26, 2.2, 6], at: [0, 28, -22.5], color: PALE, surface: "smooth", windows: true },
    { size: [26.4, 0.7, 6.4], at: [0, 29.3, -22.5], color: accent, surface: "smooth" },
    { size: [12, 1.4, 1], at: [0, 27.9, -19.4], color: "#3f6f94", surface: "smooth" },
    { size: [5, 5, 2.4], at: [0, 30.4, -26], color: PALE, surface: "smooth", sides: 12, rotate: [-Math.PI / 2, 0, 0], taper: [0.5, 0.5] },
    { size: [0.5, 0.5, 10], at: [5, 33, -27], color: STEEL, rotate: [-Math.PI / 2 - 0.15, 0, 0] },
    { size: [0.5, 0.5, 7], at: [-5, 32, -27], color: STEEL, rotate: [-Math.PI / 2 - 0.15, 0, 0] },
    // The flight deck between the prongs, and the hangar that it leads into.
    { size: [40, 1.6, 20], at: [0, -2.4, 49], color: STEEL, surface: "deck", grain: 0.8 },
    { size: [39, 1.8, 1.6], at: [0, -2.4, 59.4], color: "#ffffff", surface: "hazard", grain: 0.25 },
    { size: [30, 9, 1.4], at: [0, 3.4, 40.6], color: "#0e131d", surface: "smooth" },
    { size: [33, 1.6, 2.4], at: [0, 8.8, 41], color: accent, surface: "smooth" },
    // Machinery around the engines.
    { size: [68, 12, 4], at: [0, 3.4, -64], color: DARK, surface: "machinery" },
    { size: [12, 9, 7], at: [0, 5, -68], color: DARK, surface: "machinery", rotate: [0, Math.PI, 0], taper: [0.7, 0.6] },
    { size: [26, 5, 1.6], at: [0, 18, -59.4], color: DARK, surface: "machinery", grain: 0.6 },
  ];

  for (const side of [-1, 1]) {
    list.push(
      // Prong with an armoured tip, and a deck for guns on its inner half.
      { size: [16.8, 14, 24], at: [side * 28, 4.6, 52], color: HULL_COLOR, surface: "panels" },
      { size: [16.8, 14, 16], at: [side * 28, 4.6, 72], color: PALE, surface: "smooth", taper: [0.55, 0.35] },
      { size: [17.4, 14.6, 1.8], at: [side * 28, 4.6, 63.4], color: accent, surface: "smooth" },
      { size: [17.3, 2, 22], at: [side * 28, 1.5, 52], color: DARK, surface: "ribbed", grain: 0.5 },
      { size: [6, 0.8, 30], at: [side * 22.4, 11.7, 54], color: STEEL, surface: "smooth" },
      { size: [6, 1.8, 14], at: [side * 32, 12, 51], color: PALE, surface: "smooth", taper: [0.8, 0.5] },
      { size: [2.4, 2.4, 4], at: [side * 36.6, 6, 60], color: DARK, surface: "machinery", grain: 0.3 },
      // Tank on the lower step.
      { size: [7, 7, 30], at: [side * 28.4, 13.4, 2], color: PALE, surface: "smooth", sides: 12 },
      { size: [7.5, 7.5, 1.6], at: [side * 28.4, 13.4, 11], color: DARK, sides: 12 },
      { size: [7.5, 7.5, 1.6], at: [side * 28.4, 13.4, -7], color: DARK, sides: 12 },
      { size: [7, 7, 3], at: [side * 28.4, 13.4, 18.5], color: STEEL, surface: "smooth", sides: 12, taper: [0.5, 0.5] },
      // Radiator and deckhouse behind it, and vents beside the spine.
      { size: [9, 0.6, 26], at: [side * 28.4, 11, -34], color: DARK, surface: "ribbed", grain: 0.6 },
      { size: [8, 4, 9], at: [side * 28.4, 12.4, -55], color: STEEL, surface: "panels", windows: true },
      { size: [5, 0.5, 24], at: [side * 10.5, 22.2, -45], color: DARK, surface: "ribbed", grain: 0.5 },
      // Wing, with a plate for hardpoints at its tip.
      { size: [20, 3, 25], at: [side * 46, 4, -11.5], color: PALE, surface: "smooth" },
      { size: [20.4, 3.4, 3], at: [side * 46, 4, -21.5], color: accent, surface: "smooth" },
      { size: [10, 0.5, 13], at: [side * 46.5, 5.7, -10], color: DARK, surface: "ribbed", grain: 0.6 },
      { size: [2, 2, 24], at: [side * 47, 3, 9], color: DARK, surface: "lattice", rotate: [0, side * 0.75, 0], grain: 0.13 },
      { size: [6, 1.6, 54], at: [side * 56, 4.4, -8.4], color: PALE, surface: "panels", taper: [0.6, 1] },
      { size: [4, 2, 5], at: [side * 56, 4.4, -31], color: "#ffffff", surface: "hazard", grain: 0.2 },
      // Tail fin between the engines.
      { size: [1.8, 15, 16], at: [side * 30, 16.5, -66], color: HULL_COLOR, surface: "panels", taper: [0.6, 0.35], rotate: [0, 0, side * -0.2] },
      { size: [2.2, 2.6, 13], at: [side * 31.4, 23.4, -68], color: accent, surface: "smooth", taper: [0.6, 0.6], rotate: [0, 0, side * -0.2] },
      // Rails that hold the containers.
      { size: [1.8, 1.8, 82], at: [side * 41.8, 9.6, -22], color: STEEL, surface: "smooth" },
      { size: [1.8, 1.8, 82], at: [side * 41.8, -2.8, -22], color: STEEL, surface: "smooth" },
    );
    [11.5, 0, -11.5, -23, -34.5, -46, -57.5].forEach((z, i) => {
      const color = i % 3 === 1 ? accent : (i % 2 === 0) === side > 0 ? "#75684f" : "#5d6f78";
      list.push(
        { size: [7, 11, 10.4], at: [side * 38.4, 3.4, z], color, surface: "cargo", grain: 0.65 },
        { size: [7.8, 1, 1.6], at: [side * 38.4, 9.2, z], color: DARK },
        { size: [0.9, 11.8, 1.6], at: [side * 42.1, 3.4, z], color: DARK },
      );
    });
  }
  for (const x of ENGINES) list.push(...engine([x, ENGINE_Y, STERN], 15, 24, accent));
  return list;
}

const lights: Block[] = [-1, 1].flatMap((side): Block[] => [
  { size: [1.2, 1.2, 2.4], at: [side * 58.6, 5.8, -30], color: side > 0 ? RED : GREEN },
  { size: [1, 1, 1], at: [side * 32.8, 25.4, -73], color: "#ffffff" },
  // The flight deck and its hangar.
  { size: [0.5, 0.3, 18], at: [side * 8, -1.5, 49], color: "#7fe0ff" },
  { size: [0.6, 0.6, 20], at: [side * 19.4, 9.4, 51], color: "#7fe0ff" },
  { size: [0.6, 8, 0.4], at: [side * 14, 3.4, 41.4], color: "#ffd9a0" },
  // Cabins in the prongs.
  ...[46, 50, 54].map((z): Block => ({ size: [0.3, 0.7, 2.4], at: [side * 36.5, 7.4, z], color: "#ffd9a0" })),
]);

export const COLOSSUS: ShipDesign = {
  blocks,
  lights,
  nozzles: ENGINES.map((x) => ({ at: [x, ENGINE_Y, STERN], width: 15 })),
  tile: 26,
  square: { x: 5.6, z: 5.7, front: 80 },
  mount: (column, row) => {
    if (column === 0 || column === 20) return { y: 4.4, side: "alternating", thickness: 1.6 };
    if (column !== 10) return { y: DECK.prong, side: "above" };
    return { y: row < 14 ? DECK.front : DECK.spine, side: "above" };
  },
  mountScale: 2.3,
  view: 2.4,
  agility: 0.4,
};

import type { Block } from "../geometry";
import { DARK, engine, GREEN, HULL_COLOR, PALE, RED, type ShipDesign, STEEL } from "./design";

const ENGINES = [-18, 0, 18] as const;
const ENGINE_Y = 1.2;
const STERN = -38.7;

/**
 * A gunship with room for cargo, 78 m long: the bridge and heavy hardpoints on a hammerhead, a long neck between
 * trusses, and a broad body with containers in its flanks, wings that sweep forward and three engines.
 */
function blocks(accent: string): Block[] {
  const list: Block[] = [
    // Hammerhead, with a painted band, a chin and a pale tip.
    { size: [18, 5, 12.5], at: [0, 0.5, 28.8], color: HULL_COLOR, surface: "panels" },
    { size: [18, 5, 4], at: [0, 0.5, 37], color: PALE, surface: "smooth", taper: [0.72, 0.45] },
    { size: [18.6, 1.1, 12], at: [0, 0.2, 28.8], color: accent, surface: "smooth" },
    { size: [10, 1.4, 11], at: [0, -2.6, 28.5], color: DARK, surface: "machinery", taper: [0.7, 0.6] },
    { size: [18.4, 5.4, 1], at: [0, 0.5, 22.6], color: DARK, surface: "smooth" },
    // The bridge on top of it.
    { size: [8, 2.6, 8], at: [0, 4.2, 27], color: PALE, surface: "smooth", taper: [0.8, 0.75] },
    { size: [6.6, 1.5, 3.2], at: [0, 4.2, 32.2], color: "#3f6f94", surface: "smooth", taper: [0.8, 0.3] },
    { size: [8.2, 0.5, 1], at: [0, 5.5, 24], color: accent, surface: "smooth" },
    // Neck, with a spine on top.
    { size: [8, 5.4, 15], at: [0, 0.2, 16.5], color: STEEL, surface: "panels" },
    { size: [3, 1.6, 17], at: [0, 3.5, 15.5], color: DARK, surface: "ribbed", taper: [0.8, 0.7], grain: 0.5 },
    { size: [8.6, 6, 1.2], at: [0, 0.2, 18.5], color: accent, surface: "smooth" },
    // Body in two steps, with a slope towards the neck.
    { size: [26, 7.6, 8], at: [0, -0.4, 13], color: HULL_COLOR, surface: "smooth", taper: [0.45, 0.7] },
    { size: [26, 8, 36.5], at: [0, -0.4, -9.2], color: HULL_COLOR, surface: "panels" },
    { size: [17, 3.4, 27], at: [0, 5.2, -9], color: PALE, surface: "smooth", taper: [0.75, 0.55] },
    { size: [6, 2.6, 22], at: [0, 7.6, -13.5], color: STEEL, surface: "ribbed", taper: [0.7, 0.4], grain: 0.6 },
    { size: [17.6, 0.9, 1.6], at: [0, 6.7, -20.4], color: accent, surface: "smooth" },
    { size: [26.6, 8.5, 1.6], at: [0, -0.4, -25], color: accent, surface: "smooth" },
    // Machinery in front of the engines.
    { size: [11, 0.4, 6], at: [0, 3.9, -26.5], color: DARK, surface: "machinery", grain: 0.5 },
    { size: [26, 6, 3], at: [0, -0.2, -28.6], color: DARK, surface: "machinery" },
    // Sensor dome and antennas.
    { size: [3.2, 3.2, 1.6], at: [0, 9.4, -5.5], color: PALE, surface: "smooth", sides: 12, rotate: [-Math.PI / 2, 0, 0], taper: [0.5, 0.5] },
    { size: [0.3, 0.3, 6], at: [1.6, 11, -18], color: STEEL, rotate: [-Math.PI / 2 - 0.2, 0, 0] },
    { size: [0.3, 0.3, 4], at: [-1.6, 10, -18], color: STEEL, rotate: [-Math.PI / 2 - 0.2, 0, 0] },
  ];

  for (const side of [-1, 1]) {
    list.push(
      // Truss and pipe beside the neck.
      { size: [1.4, 1.4, 17], at: [side * 6.4, 1.4, 15.5], color: DARK, surface: "lattice", grain: 0.12 },
      { size: [1.5, 1.5, 15], at: [side * 6, -1.6, 16], color: PALE, surface: "smooth", sides: 8 },
      // What the weapons on the hammerhead stand on.
      { size: [3.6, 0.6, 12.6], at: [side * 7.2, 3.2, 29.8], color: STEEL, surface: "smooth" },
      { size: [0.4, 2.2, 3], at: [side * 9.1, 1.6, 33], color: DARK, surface: "machinery", grain: 0.2 },
    );
    // Containers in a clamped rack along each flank.
    [6.5, -3, -12.5, -22].forEach((z, i) => {
      const color = i === 1 ? accent : (i % 2 === 0) === side > 0 ? "#75684f" : "#5d6f78";
      list.push(
        { size: [6.4, 6.4, 8.6], at: [side * 16.2, -0.6, z], color, surface: "cargo", grain: 0.7 },
        { size: [6.9, 0.6, 1], at: [side * 16.2, 2.8, z], color: DARK },
        { size: [0.5, 6.8, 1], at: [side * 19.6, -0.6, z], color: DARK },
      );
    });
    list.push(
      { size: [1.1, 1.1, 39], at: [side * 19.6, 3, -7.8], color: STEEL, surface: "smooth" },
      { size: [1.1, 1.1, 39], at: [side * 19.6, -4, -7.8], color: STEEL, surface: "smooth" },
      // Tank on the shoulder.
      { size: [3, 3, 13], at: [side * 11, 5, -5], color: PALE, surface: "smooth", sides: 10 },
      { size: [3.3, 3.3, 0.8], at: [side * 11, 5, -1], color: DARK, sides: 10 },
      { size: [3.3, 3.3, 0.8], at: [side * 11, 5, -9], color: DARK, sides: 10 },
      // Wing that sweeps forward to the plate with the hardpoints.
      { size: [11, 1.5, 15], at: [side * 23.6, 1.6, -9.5], color: PALE, surface: "smooth", rotate: [0, side * 0.12, 0], taper: [1, 0.6] },
      { size: [10.6, 1.7, 1.8], at: [side * 23.4, 1.6, -15.5], color: accent, surface: "smooth" },
      { size: [6, 0.3, 6.5], at: [side * 23.4, 2.5, -10.5], color: DARK, surface: "ribbed", grain: 0.4 },
      { size: [1, 1, 15], at: [side * 24, 0.9, 1], color: DARK, surface: "lattice", rotate: [0, side * 0.95, 0], grain: 0.1 },
      { size: [3.6, 0.8, 31], at: [side * 28.8, 2, -5], color: PALE, surface: "panels", taper: [0.6, 1] },
      { size: [2.4, 1, 3], at: [side * 28.8, 2, -17.5], color: "#ffffff", surface: "hazard", grain: 0.15 },
      // Tail fin above the outer engine.
      { size: [0.9, 10, 9], at: [side * 20.2, 9, -30], color: HULL_COLOR, surface: "panels", taper: [0.6, 0.35], rotate: [0, 0, side * -0.3] },
      { size: [1.1, 1.6, 7], at: [side * 21.6, 13.6, -31.5], color: accent, surface: "smooth", taper: [0.6, 0.6], rotate: [0, 0, side * -0.3] },
      // Feet, a thruster and an airlock.
      { size: [2.4, 1.2, 4], at: [side * 9, -4.4, 4], color: DARK, surface: "smooth" },
      { size: [2.4, 1.2, 4], at: [side * 9, -4.4, -20], color: DARK, surface: "smooth" },
      { size: [1.6, 2, 2.6], at: [side * 13.2, 2.4, 11], color: DARK, surface: "machinery", grain: 0.2 },
      { size: [0.3, 3, 2.6], at: [side * 4.1, 0.2, 21], color: PALE, surface: "smooth" },
    );
  }
  for (const x of ENGINES) list.push(...engine([x, ENGINE_Y, STERN], 7.6, x ? 16 : 13, accent));
  return list;
}

const lights: Block[] = [-1, 1].flatMap((side): Block[] => [
  { size: [0.6, 0.6, 1.2], at: [side * 30.4, 2.6, -18], color: side > 0 ? RED : GREEN },
  { size: [0.5, 0.5, 0.5], at: [side * 23.3, 14.8, -34], color: "#ffffff" },
  // Windows along the head and the deckhouse, and headlights.
  ...[25, 28].map((z): Block => ({ size: [0.2, 0.5, 1.6], at: [side * 9.05, 1.8, z], color: "#ffd9a0" })),
  { size: [0.4, 0.4, 9], at: [side * 7.8, 5.4, -14], color: "#ffd9a0" },
  { size: [1.4, 0.3, 0.3], at: [side * 3, -2.6, 34], color: "#e8f3ff" },
]);

export const HALBERD: ShipDesign = {
  blocks,
  lights,
  nozzles: ENGINES.map((x) => ({ at: [x, ENGINE_Y, STERN], width: 7.6 })),
  tile: 13,
  square: { x: 3.6, z: 3.7, front: 39 },
  mount: (column) =>
    column === 0 || column === 16 ? { y: 2, side: "alternating", thickness: 0.8 } : { y: 3.5, side: "above" },
  mountScale: 1.5,
  view: 1.45,
  agility: 0.65,
};

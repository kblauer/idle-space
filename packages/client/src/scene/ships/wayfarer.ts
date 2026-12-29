import type { Block } from "../geometry";
import { DARK, GREEN, HULL_COLOR, PALE, RED, type ShipDesign, STEEL } from "./design";

/**
 * Half freighter and half gunboat: cargo containers clamped to both flanks, and hardpoints under the
 * nose and at the tips of the stub wings. 36 m long.
 */
function blocks(accent: string): Block[] {
  const list: Block[] = [
    // Fuselage: wide panels and a smooth nose, and the machinery at the back.
    { size: [6.4, 5, 13], at: [0, 0, 2.5], color: HULL_COLOR, surface: "panels" },
    { size: [6, 4.7, 7.4], at: [0, 0, -7.5], color: STEEL, surface: "machinery" },
    { size: [6.6, 5.2, 0.7], at: [0, 0, -4], color: accent, surface: "smooth" },
    { size: [6.6, 5.2, 0.5], at: [0, 0, 8.8], color: DARK, surface: "smooth" },
    { size: [6.4, 5, 7], at: [0, 0, 12.5], color: PALE, surface: "smooth", taper: [0.53, 0.5] },
    { size: [3.4, 2.5, 2.2], at: [0, 0, 17.1], color: DARK, surface: "tiles", grain: 0.6, taper: [0.6, 0.5] },
    // Spine with vents, and the belly.
    { size: [3.4, 1.6, 17], at: [0, 3.1, -3], color: STEEL, surface: "ribbed", taper: [0.7, 0.5], grain: 0.5 },
    { size: [2.2, 0.7, 5], at: [0, 4, -7.6], color: DARK, surface: "machinery", grain: 0.5 },
    { size: [1.4, 0.5, 3], at: [0, 3.9, -2.4], color: accent, surface: "smooth" },
    { size: [4.4, 1.2, 14], at: [0, -2.9, -1], color: DARK, surface: "panels" },
    { size: [2.6, 0.5, 6], at: [0, -3.6, -2], color: "#d9a441", surface: "foil", grain: 0.5 },
    // Cockpit, with a frame across the canopy.
    { size: [3.2, 1.5, 6], at: [0, 2.5, 10.5], color: "#3f6f94", surface: "smooth", taper: [0.45, 0.15], rotate: [0.13, 0, 0] },
    { size: [3.4, 0.25, 0.3], at: [0, 3.36, 8.6], color: DARK },
    { size: [2.5, 0.25, 0.3], at: [0, 2.85, 10.8], color: DARK },
    { size: [0.25, 0.3, 5.4], at: [0, 2.86, 10.4], color: DARK, rotate: [0.23, 0, 0] },
    { size: [3.8, 0.8, 1.2], at: [0, 2.9, 7.2], color: accent, surface: "smooth" },
    // Sensor dome and antennas, all of them flat or upright.
    { size: [1.5, 1.5, 0.7], at: [0, 4.5, -5.4], color: PALE, surface: "smooth", sides: 10, rotate: [-Math.PI / 2, 0, 0], taper: [0.5, 0.5] },
    { size: [0.14, 0.14, 3.2], at: [0.9, 5.2, -8.4], color: STEEL, rotate: [-Math.PI / 2 - 0.2, 0, 0] },
    { size: [0.14, 0.14, 2.2], at: [-0.9, 4.8, -8.4], color: STEEL, rotate: [-Math.PI / 2 - 0.2, 0, 0] },
    // Docking port at the back, between the engines.
    { size: [3.2, 3.2, 1.2], at: [0, 0, -11.7], color: DARK, surface: "plates", sides: 8 },
    { size: [2.2, 2.2, 0.4], at: [0, 0, -12.4], color: "#ffffff", surface: "hazard", sides: 8, grain: 0.3 },
    // The hardpoint under the nose.
    { size: [1.6, 0.5, 5.4], at: [0, -2.4, 11.6], color: STEEL, surface: "smooth" },
  ];

  for (const side of [-1, 1]) {
    // Three containers in a clamped rack.
    [-6.6, -1.4, 3.8].forEach((z, i) => {
      const color = i === 1 ? accent : (i === 0) === side > 0 ? "#75684f" : "#5d6f78";
      list.push(
        { size: [4, 4.2, 4.6], at: [side * 5.5, -0.4, z], color, surface: "cargo", grain: i === 1 ? 0.7 : 0.5 },
        { size: [4.3, 0.4, 0.5], at: [side * 5.5, 1.8, z], color: DARK },
        { size: [0.35, 4.4, 0.5], at: [side * 7.55, -0.4, z], color: DARK },
        { size: [0.5, 0.6, 0.9], at: [side * 7.6, 1.9, z], color: "#ffffff", surface: "hazard", grain: 0.15 },
      );
    });
    list.push(
      { size: [0.7, 0.7, 16.5], at: [side * 7.5, 1.9, -1.4], color: STEEL, surface: "smooth" },
      { size: [0.7, 0.7, 16.5], at: [side * 7.5, -2.7, -1.4], color: STEEL, surface: "smooth" },
      // Tanks above the containers.
      { size: [1.4, 1.4, 6.4], at: [side * 4, 2.6, 1.6], color: PALE, surface: "smooth", sides: 8 },
      { size: [1.6, 1.6, 0.4], at: [side * 4, 2.6, 3.4], color: DARK, sides: 8 },
      { size: [1.6, 1.6, 0.4], at: [side * 4, 2.6, -0.2], color: DARK, sides: 8 },
      // Stub wing with radiators, a flap, and a flat plate with hardpoints at its tip.
      { size: [7.5, 0.7, 6.5], at: [side * 10.6, 1.1, -3.5], color: PALE, surface: "smooth", taper: [0.75, 0.5], rotate: [0, 0, side * -0.12] },
      { size: [3.4, 0.16, 3], at: [side * 10.4, 1.5, -3.9], color: DARK, surface: "ribbed", rotate: [0, 0, side * -0.12], grain: 0.4 },
      { size: [7.6, 0.75, 0.8], at: [side * 10.6, 1.12, -5.2], color: accent, surface: "smooth", rotate: [0, 0, side * -0.12] },
      { size: [6, 0.3, 1.4], at: [side * 10.4, 1.05, -7.3], color: STEEL, surface: "smooth", rotate: [0, 0, side * -0.12] },
      { size: [1.9, 0.3, 9.4], at: [side * 14, 0.6, -0.2], color: PALE, surface: "smooth", taper: [0.6, 1] },
      { size: [1.3, 0.42, 1.4], at: [side * 14, 0.6, -3.2], color: "#ffffff", surface: "hazard", grain: 0.15 },
      { size: [0.5, 0.5, 6.4], at: [side * 10.6, 0.8, 1.6], color: DARK, surface: "lattice", rotate: [0, side * 1.05, 0], grain: 0.08 },
      // Engine with intake, cooling fins and nozzle.
      { size: [3.8, 3.8, 5.4], at: [side * 4.2, 1.6, -11.7], color: HULL_COLOR, surface: "smooth", sides: 8, taper: [0.8, 0.7] },
      { size: [3.9, 3.9, 0.6], at: [side * 4.2, 1.6, -14.5], color: accent, surface: "smooth", sides: 8 },
      { size: [3.7, 3.7, 3], at: [side * 4.2, 1.6, -16.2], color: STEEL, surface: "ribbed", sides: 8, grain: 0.35 },
      { size: [2.4, 1.6, 1.2], at: [side * 4.2, 2.9, -9.4], color: DARK, surface: "machinery", taper: [0.8, 0.6], grain: 0.4 },
      { size: [3, 3, 1.6], at: [side * 4.2, 1.6, -18.4], color: DARK, surface: "smooth", sides: 8, rotate: [0, Math.PI, 0], taper: [1.2, 1.2] },
      // Tail fin with a painted tip.
      { size: [0.5, 5, 5], at: [side * 5, 5.4, -15.5], color: HULL_COLOR, surface: "panels", taper: [0.6, 0.4], rotate: [0, 0, side * -0.35] },
      { size: [0.6, 0.9, 4], at: [side * 5.8, 7.6, -16.2], color: accent, surface: "smooth", taper: [0.6, 0.6], rotate: [0, 0, side * -0.35] },
      // Manoeuvring thrusters and hatches.
      { size: [0.9, 1.1, 1.4], at: [side * 2.9, 1.2, 13], color: DARK, surface: "machinery", grain: 0.2 },
      { size: [0.9, 0.9, 1.2], at: [side * 3.3, -1.7, -10], color: DARK, surface: "machinery", grain: 0.2 },
      { size: [0.2, 1.9, 1.5], at: [side * 3.24, 0.1, 7.2], color: PALE, surface: "smooth" },
    );
  }
  return list;
}

const lights: Block[] = [-1, 1].flatMap((side): Block[] => [
  // Red on the left of the pilot and green on the right, who looks towards +z.
  { size: [0.3, 0.3, 0.6], at: [side * 14.5, 1.1, -4.6], color: side > 0 ? RED : GREEN },
  { size: [0.12, 0.35, 2.4], at: [side * 3.24, 0.9, 4.4], color: "#ffd9a0" },
  { size: [0.2, 0.2, 0.2], at: [side * 6.7, 7.9, -17], color: "#ffffff" },
]);

export const WAYFARER: ShipDesign = {
  blocks,
  lights,
  nozzles: [-4.2, 4.2].map((x) => ({ at: [x, 1.6, -19.2], width: 3.6 })),
  tile: 9,
  square: { x: 2.33, z: 2.4, front: 18.6 },
  mount: (column) =>
    column === 6 ? { y: -2.6, side: "below", front: 13 } : { y: 0.6, side: "alternating", thickness: 0.3 },
  mountScale: 1,
  view: 1,
  agility: 1,
};

import { type BufferGeometry, ConeGeometry, Float32BufferAttribute } from "three";
import { type Block, buildBlocks } from "./geometry";

const HULL = "#8b95a5";
const DARK = "#3c4452";
const STEEL = "#636d7d";

/**
 * The starter ship, half freighter and half gunboat: cargo containers clamped
 * to both flanks, cannons on stub wings and a turret under the chin. 36 m long,
 * with its nose towards +z.
 */
function starterShip(accent: string): Block[] {
  const blocks: Block[] = [
    // Fuselage.
    { size: [6.4, 5, 20], at: [0, 0, -1], color: HULL },
    { size: [6.4, 5, 9], at: [0, 0, 13.5], color: HULL, taper: [0.4, 0.35] },
    { size: [3.4, 1.6, 17], at: [0, 3.1, -3], color: STEEL, taper: [0.7, 0.5] },
    { size: [4.4, 1.2, 14], at: [0, -2.9, -1], color: DARK },
    // Cockpit.
    { size: [3.2, 1.5, 6], at: [0, 2.5, 10.5], color: "#16324a", taper: [0.45, 0.15], rotate: [0.13, 0, 0] },
    { size: [3.8, 0.5, 1], at: [0, 3, 7.4], color: accent },
    // Nose sensors.
    { size: [0.3, 0.3, 4], at: [0.8, -0.4, 19], color: DARK },
    { size: [0.3, 0.3, 2.6], at: [-0.8, -0.4, 18.4], color: DARK },
    // Turret under the chin.
    { size: [2.6, 1, 3], at: [0, -3.2, 9.5], color: DARK, taper: [0.7, 0.7] },
    { size: [0.35, 0.35, 4.5], at: [0.6, -3.3, 12.6], color: STEEL },
    { size: [0.35, 0.35, 4.5], at: [-0.6, -3.3, 12.6], color: STEEL },
  ];

  for (const side of [-1, 1]) {
    // Three containers in a clamped rack.
    [-6.6, -1.4, 3.8].forEach((z, i) => {
      blocks.push(
        { size: [4, 4.2, 4.6], at: [side * 5.5, -0.4, z], color: i === 1 ? accent : "#75684f" },
        { size: [4.3, 0.4, 0.5], at: [side * 5.5, 1.8, z], color: DARK },
        { size: [0.35, 4.4, 0.5], at: [side * 7.55, -0.4, z], color: DARK },
      );
    });
    blocks.push(
      { size: [0.7, 0.7, 16.5], at: [side * 7.5, 1.9, -1.4], color: STEEL },
      { size: [0.7, 0.7, 16.5], at: [side * 7.5, -2.7, -1.4], color: STEEL },
      // Stub wing with a cannon at its tip.
      { size: [7.5, 0.7, 6.5], at: [side * 10.6, 1.1, -3.5], color: HULL, taper: [0.75, 0.5], rotate: [0, 0, side * -0.12] },
      { size: [7.6, 0.75, 0.8], at: [side * 10.6, 1.12, -5.2], color: accent, rotate: [0, 0, side * -0.12] },
      { size: [1.7, 1.7, 7.5], at: [side * 14.2, 0.6, -2.5], color: DARK, taper: [0.7, 0.7] },
      { size: [0.55, 0.55, 7], at: [side * 14.2, 0.6, 4], color: STEEL },
      { size: [0.8, 0.8, 1], at: [side * 14.2, 0.6, 7.6], color: DARK },
      // Engine with intake and nozzle.
      { size: [3.8, 3.8, 9], at: [side * 4.2, 1.6, -13.5], color: HULL, taper: [0.8, 0.7] },
      { size: [4.1, 0.5, 5], at: [side * 4.2, 3.7, -14.5], color: accent, taper: [0.8, 1] },
      { size: [3, 3, 1.6], at: [side * 4.2, 1.6, -18.4], color: DARK, taper: [1.2, 1.2] },
      // Tail fin.
      { size: [0.5, 5, 5], at: [side * 5, 5.4, -15.5], color: HULL, taper: [0.6, 0.4], rotate: [0, 0, side * -0.35] },
    );
  }
  return blocks;
}

export const ENGINE_NOZZLES = [
  [-4.2, 1.6, -19.2],
  [4.2, 1.6, -19.2],
] as const;

/** A four-sided flame that points backwards and fades out towards its tip. */
export function createPlume(): BufferGeometry {
  const length = 13;
  const geometry = new ConeGeometry(1.9, length, 4, 6, true).rotateY(Math.PI / 4).rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -length / 2);
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const heat = (1 + position.getZ(i) / length) ** 2.2;
    colors.push(0.25 * heat, 0.6 * heat, 1.1 * heat);
  }
  return geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
}

const cache = new Map<string, BufferGeometry>();

export function shipGeometry(accent: string): BufferGeometry {
  let geometry = cache.get(accent);
  if (!geometry) {
    geometry = buildBlocks(starterShip(accent), 9);
    cache.set(accent, geometry);
  }
  return geometry;
}

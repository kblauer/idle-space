import { BAY, GATE_DISTANCE } from "@idle/shared";
import { type Block, buildBlocks, createRandom } from "./geometry";

const HULL = "#97a3b3";
const DARK = "#4a5362";
const TRIM = "#c98a3c";
const RING_RADIUS = 1_430;

/**
 * A hub around the docking bay, towers above and below it, and an angular ring
 * whose axis is the way in. Stations with different seeds differ in ring, towers and details.
 * The only opening is the bay, towards +z.
 */
export function buildStation(seed: number) {
  const random = createRandom(seed);
  const hull: Block[] = [];
  const lights: Block[] = [];
  const { halfWidth, halfHeight, back, front } = BAY;
  const rear = -520;

  // Hub: four slabs that leave the bay open, and a solid back.
  const wall = 230;
  const roof = 170;
  const outerX = halfWidth + wall;
  const outerY = halfHeight + roof;
  const depth = front - rear;
  const middle = (front + rear) / 2;
  for (const side of [-1, 1]) {
    hull.push(
      { size: [outerX * 2, roof, depth], at: [0, side * (halfHeight + roof / 2), middle], color: HULL, windows: true },
      { size: [wall, halfHeight * 2, depth], at: [side * (halfWidth + wall / 2), 0, middle], color: HULL, windows: true },
      // Armour wedges that narrow towards the entrance.
      { size: [90, outerY * 1.6, depth * 0.8], at: [side * (outerX + 45), 0, middle - 80], color: DARK, taper: [0.2, 0.5] },
      { size: [outerX * 1.4, 70, depth * 0.7], at: [0, side * (outerY + 35), middle - 120], color: DARK, taper: [0.6, 0.2] },
      // Frame around the entrance.
      { size: [halfWidth * 2 + 120, 34, 60], at: [0, side * (halfHeight + 26), front + 20], color: TRIM },
      { size: [34, halfHeight * 2 + 86, 60], at: [side * (halfWidth + 26), 0, front + 20], color: TRIM },
    );
    lights.push(
      { size: [halfWidth * 2, 5, 8], at: [0, side * (halfHeight + 3), front + 52], color: "#7fe0ff" },
      { size: [5, halfHeight * 2, 8], at: [side * (halfWidth + 3), 0, front + 52], color: "#7fe0ff" },
      // Light strips along the bay.
      { size: [4, 4, front - back - 40], at: [side * (halfWidth - 3), halfHeight - 6, (front + back) / 2], color: "#e8f3ff" },
      { size: [3, 2, front - back - 40], at: [side * 20, -halfHeight + 2, (front + back) / 2], color: "#ffb454" },
    );
    // Beacons that mark the corridor.
    for (let z = front + 250; z < GATE_DISTANCE; z += 250) {
      lights.push({ size: [7, 7, 7], at: [side * (halfWidth + 20), -halfHeight, z], color: side < 0 ? "#ff5a4a" : "#5aff8a" });
    }
  }
  hull.push(
    { size: [halfWidth * 2, halfHeight * 2, back - rear], at: [0, 0, (back + rear) / 2], color: DARK },
    // Reactor block at the back.
    { size: [520, 380, 260], at: [0, 0, rear - 130], color: DARK, rotate: [0, Math.PI, 0], taper: [0.6, 0.6] },
  );
  // Ribs inside the bay, flush with the free space.
  for (let z = back + 60; z < front; z += 110) {
    for (const side of [-1, 1]) hull.push({ size: [6, halfHeight * 2, 14], at: [side * (halfWidth - 3), 0, z], color: TRIM });
  }

  // Towers. Rotated so that the taper points up or down.
  for (const side of [-1, 1]) {
    let y = outerY;
    let width = 300 + random() * 80;
    const sections = 3 + Math.floor(random() * 2);
    for (let i = 0; i < sections; i++) {
      const height = side > 0 ? 260 + random() * 70 : 190 + random() * 60;
      const rotate = [(side * -Math.PI) / 2, 0, 0] as const;
      hull.push(
        { size: [width, width * 0.9, height], at: [0, side * (y + height / 2), -150], color: i % 2 ? DARK : HULL, taper: [0.75, 0.75], rotate, windows: true },
        { size: [width * 0.95, 22, width * 0.85], at: [0, side * (y + height), -150], color: TRIM },
      );
      y += height;
      width *= 0.72;
    }
    hull.push({ size: [14, 190, 14], at: [0, side * (y + 95), -150], color: DARK });
    lights.push({ size: [16, 16, 16], at: [0, side * (y + 195), -150], color: "#ff5a4a" });
  }

  // Ring of straight beams, with a module on each corner.
  const sides = 6 + 2 * Math.floor(random() * 2);
  const ringZ = -140;
  const apothem = RING_RADIUS * Math.cos(Math.PI / sides);
  const beam = 2 * RING_RADIUS * Math.sin(Math.PI / sides);
  for (let i = 0; i < sides; i++) {
    const corner = ((i + 0.5) / sides) * 2 * Math.PI;
    const face = (i / sides) * 2 * Math.PI;
    const [cx, cy] = [Math.cos(corner) * RING_RADIUS, Math.sin(corner) * RING_RADIUS];
    hull.push(
      { size: [90, beam, 150], at: [Math.cos(face) * apothem, Math.sin(face) * apothem, ringZ], color: HULL, rotate: [0, 0, face], windows: true },
      { size: [40, beam * 0.9, 190], at: [Math.cos(face) * (apothem + 30), Math.sin(face) * (apothem + 30), ringZ], color: DARK, rotate: [0, 0, face] },
      { size: [190, 170, 200], at: [cx, cy, ringZ + 90], color: DARK, rotate: [0, 0, corner], taper: [0.6, 0.6] },
      { size: [200, 180, 180], at: [cx, cy, ringZ - 90], color: HULL, rotate: [0, 0, corner], windows: true },
      { size: [206, 26, 100], at: [cx, cy, ringZ - 90], color: TRIM, rotate: [0, 0, corner] },
    );
    lights.push({ size: [6, beam * 0.8, 6], at: [Math.cos(face) * (apothem - 46), Math.sin(face) * (apothem - 46), ringZ], color: "#7fe0ff", rotate: [0, 0, face] });
    // Spokes start inside the hub.
    if (i % 2 === 0) {
      const inner = 260;
      const size = RING_RADIUS - inner;
      const at = inner + size / 2;
      hull.push({ size: [size, 46, 60], at: [Math.cos(corner) * at, Math.sin(corner) * at, ringZ], color: DARK, rotate: [0, 0, corner] });
    }
  }

  // Solar panels on booms behind the ring.
  for (const side of [-1, 1]) {
    hull.push({ size: [1_050, 24, 24], at: [side * 625, 0, -600], color: DARK });
    for (let i = 0; i < 3; i++) {
      hull.push({ size: [230, 6, 420], at: [side * (430 + i * 260), 0, -600], color: "#24406e", rotate: [side * 0.25, 0, 0] });
    }
  }

  // Small structures on the outside of the hub.
  for (let i = 0; i < 90; i++) {
    const size = [20 + random() * 80, 10 + random() * 36, 20 + random() * 110] as const;
    const z = rear + 60 + random() * (depth - 160);
    const side = random() < 0.5 ? -1 : 1;
    const color = random() < 0.12 ? TRIM : random() < 0.5 ? DARK : HULL;
    hull.push({ size, at: [(random() - 0.5) * (outerX * 2 - 110), side * (outerY + size[1] / 2 - 2), z], color });
  }

  return { hull: buildBlocks(hull, 180), lights: buildBlocks(lights, 180) };
}

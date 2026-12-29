import { type FittedModule, fits, type ModuleId, PAD_DROP, PADS, SHIP_IDS, type ShipId, SHIPS } from "@idle/shared";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cornersOf, distanceTo } from "../geometry";
import { DESIGNS, mountBlocks, placeOf } from "./shipModel";

/** As many of a module as there is room for. */
function arm(ship: ShipId, module: ModuleId): FittedModule[] {
  const mounts: FittedModule[] = [];
  SHIPS[ship].hull.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const added = { module, x, y, turns: 0 } as const;
      if (fits(ship, mounts, added)) mounts.push(added);
    }
  });
  return mounts;
}

describe.each(SHIP_IDS)("%s", (ship) => {
  const { blocks, lights, nozzles } = DESIGNS[ship];
  const { reach, height, width } = PADS[SHIPS[ship].size];
  const hull = blocks("#ffffff");

  it("fits on its pad and through the ways to it, also when it is armed", () => {
    for (const module of ["plasmaLance", "railgun", "deepCoreLaser"] as const) {
      const corners = [...hull, ...lights, ...mountBlocks(ship, arm(ship, module)).body].flatMap(cornersOf);
      const most = (measure: (corner: Vector3) => number) => Math.max(...corners.map(measure));
      expect(most(({ x }) => Math.abs(x))).toBeLessThan(reach);
      expect(most(({ z }) => Math.abs(z))).toBeLessThan(width * 0.45);
      expect(most(({ y }) => -y)).toBeLessThanOrEqual(PAD_DROP + 0.15);
      // Antennas may reach a little higher.
      expect(most(({ y }) => y)).toBeLessThan(height * 1.4);
    }
  });

  it("carries its weapons on the hull, and has an engine at every flame", () => {
    const gap = (point: Vector3) => Math.min(...hull.map((block) => distanceTo(block, point)));
    for (const module of ["stripLaser", "railgun", "plasmaLance"] as const) {
      const mounts = arm(ship, module);
      expect(mounts.length).toBeGreaterThan(0);
      for (const mount of mounts) {
        const { at } = placeOf(ship, mount, mounts);
        expect(gap(new Vector3(...at)), `${module} at ${mount.x},${mount.y}`).toBeLessThan(0.5);
      }
    }
    for (const { at } of nozzles) expect(gap(new Vector3(...at))).toBeLessThan(0.1);
  });
});

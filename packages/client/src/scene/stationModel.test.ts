import { PAD_DROP, PADS, SYSTEMS, wayIn } from "@idle/shared";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cornersOf, distanceTo } from "./geometry";
import { stationBlocks } from "./stationModel";

const stations = SYSTEMS.flatMap(({ places }) => places.filter((place) => place.kind === "station"));
const UP = new Vector3(0, 1, 0);

describe.each(stations.map((station) => [`${station.id} (${station.layout.variant})`, station.layout] as const))(
  "%s",
  (_, layout) => {
    const { hull, lights } = stationBlocks(layout);

    it("stays within its radius", () => {
      const reach = Math.max(...[...hull, ...lights].flatMap(cornersOf).map((corner) => corner.length()));
      // Beacons and buoys lead all the way to the gate.
      const solid = Math.max(...hull.flatMap(cornersOf).map((corner) => corner.length()));
      expect(solid).toBeLessThan(layout.radius);
      expect(reach).toBeLessThan(layout.gate);
    });

    it("leaves the way to every berth free", () => {
      const blocks = hull.map((block) => ({ block, at: new Vector3(...block.at), size: 2 * Math.hypot(...block.size) }));
      const hits = new Set<string>();
      for (const { position, size: padSize } of layout.berths) {
        const { width, reach, height } = PADS[padSize];
        const berth = new Vector3(position.x, position.y, position.z);
        const way = [new Vector3(0, 0, layout.gate), ...wayIn(layout, position).map(({ x, y, z }) => new Vector3(x, y, z))];
        for (let i = 1; i < way.length; i++) {
          const steps = Math.ceil(way[i]!.distanceTo(way[i - 1]!) / 15);
          const sideways = way[i]!.clone().sub(way[i - 1]!).cross(UP).setLength(reach - height);
          // The middle and both wings.
          for (let step = 0; step < 3 * (steps + 1); step++) {
            const middle = way[i - 1]!.clone().lerp(way[i]!, Math.floor(step / 3) / steps);
            const close = middle.distanceTo(berth) < width * 0.8;
            const point = middle.addScaledVector(sideways, close ? 0 : (step % 3) - 1);
            // What the ship stands on may be closer.
            const room = close ? PAD_DROP - 1 : height;
            for (const { block, at, size } of blocks) {
              if (point.distanceTo(at) > size + room) continue;
              if (distanceTo(block, point) < room) hits.add(`${block.surface} at ${block.at.map(Math.round).join()}`);
            }
          }
        }
      }
      expect([...hits]).toEqual([]);
    });
  },
);

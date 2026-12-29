import { type ShipId, SHIPS } from "@idle/shared";

/** The right half of each ship from above, from the nose to the stern. One unit is one square of its grid. */
const HALF_OUTLINES: Readonly<Record<ShipId, readonly (readonly [number, number])[]>> = {
  wayfarer: [
    [6.5, -1],
    [7.2, -0.3],
    [7.4, 0.7],
    [8.3, 1],
    [8.3, 4.5],
    [10.3, 4.8],
    [10.3, 7.7],
    [11.8, 7.8],
    [11.8, 4.7],
    [12.3, 4.5],
    [12.3, 3.2],
    [12.7, 3.2],
    [12.7, 4.5],
    [13.2, 4.7],
    [13.2, 10],
    [12.9, 10.4],
    [10.4, 10.9],
    [10.3, 15],
    [9.8, 15.7],
    [7.2, 15.7],
    [6.8, 15],
    [6.8, 12.3],
  ],
  halberd: [
    [10.6, -0.8],
    [11.3, 0.6],
    [11.3, 4.2],
    [10.3, 4.5],
    [10.3, 6.7],
    [12.3, 6.9],
    [13.3, 7.8],
    [13.3, 10.7],
    [14.3, 10.9],
    [15.8, 11.6],
    [15.8, 8],
    [16.2, 7.4],
    [16.8, 7.4],
    [17.2, 8],
    [17.2, 16],
    [16.8, 16.4],
    [14.4, 16.3],
    [14.4, 17.8],
    [15.3, 18],
    [15.3, 21.1],
    [14.9, 21.7],
    [12.1, 21.7],
    [11.7, 21.1],
    [11.7, 18.3],
    [10.3, 18.3],
    [10.3, 21.1],
    [9.9, 21.7],
  ],
  colossus: [
    [11.8, 5.8],
    [11.8, 4.8],
    [13.7, 4.7],
    [13.7, 0],
    [14.3, -0.8],
    [16.6, -0.8],
    [17.3, 0],
    [17.3, 9.7],
    [18.3, 10],
    [18.3, 13.7],
    [19.7, 13.7],
    [19.7, 11],
    [20.1, 10.4],
    [20.9, 10.4],
    [21.2, 11],
    [21.2, 20],
    [20.9, 20.4],
    [20, 20.4],
    [19.7, 20],
    [19.7, 18.3],
    [18.3, 18.3],
    [18.3, 24.7],
    [19.3, 25],
    [19.3, 28.1],
    [18.9, 28.7],
    [16.1, 28.7],
    [15.7, 28.1],
    [15.7, 25.3],
    [15.3, 25.3],
    [15.3, 28.1],
    [14.9, 28.7],
    [12.1, 28.7],
    [11.7, 28.1],
    [11.7, 25.3],
  ],
};

/** The grid of a ship, with room for its outline. */
export function viewOf(ship: ShipId) {
  const { hull } = SHIPS[ship];
  return { x: -0.5, y: -1.3, width: hull[0]!.length + 1, height: hull.length + 2.3 };
}

/** Within an SVG that shows `viewOf` the ship. */
export function ShipOutline({ ship }: { ship: ShipId }) {
  const width = SHIPS[ship].hull[0]!.length;
  const half = HALF_OUTLINES[ship];
  const mirrored = [...half].reverse().map(([x, y]) => [width - x, y] as const);
  return <polygon points={[...half, ...mirrored].map((point) => point.join()).join(" ")} className="ship-outline" />;
}

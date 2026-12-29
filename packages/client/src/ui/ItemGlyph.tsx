import { type ComponentId, isModuleId, type ItemId, ITEMS, type MineralId, type MinerId, type ModuleId, shapeOf } from "@idle/shared";

interface Glyph {
  /** Filled with the colour of the item. */
  body: string;
  /** Dark lines on top. */
  lines: string;
}

const INGOT: Glyph = { body: "M-3 -3H3L4.8 3.2H-4.8z", lines: "M-3 -3 -2.2 0.4H2.2L3 -3M-2.2 0.4 -4.8 3.2M2.2 0.4 4.8 3.2" };
const CRYSTAL: Glyph = { body: "M0 -4.9 3.4 -1.6 2 4.7H-2L-3.4 -1.6z", lines: "M-3.4 -1.6H3.4M0 -4.9 -1.1 -1.6 -0.6 4.7M0 -4.9 1.1 -1.6" };
const DISC = "M0 -4.6A4.6 4.6 0 1 1 0 4.6 4.6 4.6 0 1 1 0 -4.6z";
const MINER = "M-4.8 -3H-2V-4.4H2V-3H4.8V-0.6H2V1L0 4.9 -2 1V-0.6H-4.8z";
const HEXAGON = "M-2.5 -4.4H2.5L5 0 2.5 4.4H-2.5L-5 0z";

/** Each fits into 10 by 10 units around the middle. Modules show the shape that they have in the ship's grid. */
const GLYPHS: Readonly<Record<MineralId | ComponentId | MinerId, Glyph>> = {
  silicate: { body: "M-2 -4.5 2.5 -4 4.8 0 2.5 4.3 -2.8 4 -4.8 -0.5z", lines: "M-2 -4.5 -0.4 -0.8 4.8 0M-0.4 -0.8 -2.8 4" },
  ferrite: { body: "M-3.6 -3.4 0.6 -4.6 4.7 -1.6 3.8 3.2 -0.8 4.6 -4.6 1.6z", lines: "M0.6 -4.6 0.8 0 4.7 -1.6M0.8 0 -0.8 4.6M0.8 0 -4.6 1.6" },
  cobalt: { body: "M-4.6 4.4 -4.2 -0.8 -2.2 -2.4 -1 -0.6 0.6 -4.8 3 -3 3.2 0.4 4.6 1.6 4.2 4.4z", lines: "M-1 -0.6 -1.2 4.4M0.6 -4.8 1 4.4M3.2 0.4 2.8 4.4" },
  titanium: CRYSTAL,
  iridium: { body: "M0 -4.9 4.4 0 0 4.9 -4.4 0z", lines: "M-4.4 0H4.4M0 -4.9 -1.5 0 0 4.9 1.5 0z" },

  steel: INGOT,
  silicon: { body: HEXAGON, lines: "M-1.5 -2.4H1.5L2.8 0 1.5 2.4H-1.5L-2.8 0z" },
  cobaltIngot: INGOT,
  titaniumPlate: { body: "M-4.6 -3.4H4.6V3.4H-4.6z", lines: "M-3.4 -2.2h0.1M3.3 -2.2h0.1M-3.4 2.2h0.1M3.3 2.2h0.1M-1.6 1.6 1.6 -1.6" },
  rod: { body: "M-4.8 1.8 1.8 -4.8 4.8 -1.8 -1.8 4.8z", lines: "M-3.3 3.3 3.3 -3.3" },
  wafer: { body: DISC, lines: "M-1.6 -4V4M1.6 -4V4M-4 -1.6H4M-4 1.6H4" },
  coil: { body: "M-4.8 -1.2H-3.8V-3H3.8V-1.2H4.8V1.2H3.8V3H-3.8V1.2H-4.8z", lines: "M-2.9 -3 -1.7 3M-0.9 -3 0.3 3M1.1 -3 2.3 3" },
  filament: { body: "M-3.8 -4.6H3.8V-2.8H2.4V2.8H3.8V4.6H-3.8V2.8H-2.4V-2.8H-3.8z", lines: "M-2.4 -1.4 2.4 -2M-2.4 0.4 2.4 -0.2M-2.4 2.2 2.4 1.6" },
  frame: { body: "M-4.6 -4.6H4.6V4.6H-4.6zM-2.6 -2.6V2.6H2.6V-2.6z", lines: "M-4.6 -4.6 -2.6 -2.6M4.6 -4.6 2.6 -2.6M-4.6 4.6 -2.6 2.6M4.6 4.6 2.6 2.6" },
  motor: { body: "M-1.1 -4.9H1.1V-3.5L2.7 -4.2 4.2 -2.7 3.5 -1.1H4.9V1.1H3.5L4.2 2.7 2.7 4.2 1.1 3.5V4.9H-1.1V3.5L-2.7 4.2 -4.2 2.7 -3.5 1.1H-4.9V-1.1H-3.5L-4.2 -2.7 -2.7 -4.2 -1.1 -3.5z", lines: "M0 -1.7A1.7 1.7 0 1 1 0 1.7 1.7 1.7 0 1 1 0 -1.7z" },
  circuit: { body: "M-4.7 -3.6H4.7V3.6H-4.7z", lines: "M-4.7 -1.6H-1.8L0 0.4H2.6M-2.8 3.6V1.6M1.2 -3.6V-1.8H3M2.6 0.4V2" },
  powerCell: { body: "M-3.2 -3.5H-1.4V-4.8H1.4V-3.5H3.2V4.8H-3.2z", lines: "M0.7 -2.2 -1.3 0.9H1.3L-0.7 3.7" },
  armour: { body: "M0 -4.9 4.3 -3.2V0.4C4.3 2.8 2 4.2 0 4.9 -2 4.2 -4.3 2.8 -4.3 0.4V-3.2z", lines: "M-2.2 -0.8 0 -2 2.2 -0.8M-2.2 1.6 0 0.4 2.2 1.6" },
  lens: { body: "M-4.9 0Q0 -6.6 4.9 0 0 6.6 -4.9 0z", lines: "M0 -1.7A1.7 1.7 0 1 1 0 1.7 1.7 1.7 0 1 1 0 -1.7z" },
  driveCore: { body: HEXAGON, lines: "M-1.8 -2.6 2.8 0 -1.8 2.6z" },
  processor: { body: "M-3.6 -3.6H-2.6V-4.9H-1.4V-3.6H1.4V-4.9H2.6V-3.6H3.6V3.6H2.6V4.9H1.4V3.6H-1.4V4.9H-2.6V3.6H-3.6z", lines: "M-1.7 -1.7H1.7V1.7H-1.7z" },
  emitter: { body: "M-4.6 -3.8H-1.2L4.8 -1.4V1.4L-1.2 3.8H-4.6z", lines: "M-1.2 -3.8V3.8M1 0H4.8" },
  reactorCore: { body: DISC, lines: "M0 -1.4V-4.6M1.2 0.7 4 2.3M-1.2 0.7 -4 2.3M0 -1.4A1.4 1.4 0 1 1 0 1.4 1.4 1.4 0 1 1 0 -1.4z" },

  // One line on the body for each mark.
  autoMiner1: { body: MINER, lines: "M-2 1H2M-2 -1.8H2" },
  autoMiner2: { body: MINER, lines: "M-2 1H2M-2 -2.6H2M-2 -1H2" },
  autoMiner3: { body: MINER, lines: "M-2 1H2M-2 -3H2M-2 -1.8H2M-2 -0.6H2" },
};

function moduleGlyph(id: ModuleId): Glyph {
  const shape = shapeOf(id, 0);
  const width = 1 + Math.max(...shape.map(({ x }) => x));
  const height = 1 + Math.max(...shape.map(({ y }) => y));
  const square = 9.6 / Math.max(width, height, 3);
  const body = shape.map(({ x, y }) => `M${(x - width / 2) * square} ${(y - height / 2) * square}h${square}v${square}h${-square}z`);
  return { body: body.join(""), lines: body.join("") };
}

/** One unit wide, around the middle. */
export function ItemGlyph({ id, size = 1 }: { id: ItemId; size?: number }) {
  const { body, lines } = isModuleId(id) ? moduleGlyph(id) : GLYPHS[id];
  return (
    <g className="glyph" transform={`scale(${size / 10})`}>
      <path d={body} fill={ITEMS[id].color} fillRule="evenodd" className="glyph-body" />
      <path d={lines} className="glyph-lines" />
    </g>
  );
}

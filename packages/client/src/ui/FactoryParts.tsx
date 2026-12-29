import {
  type Direction,
  isMachine,
  type ItemId,
  ITEMS,
  type MachineId,
  MACHINES,
  type MachineState,
  type Part,
  type PartKind,
  sizeOf,
} from "@idle/shared";
import type { CSSProperties, ReactNode } from "react";
import { type Track, TRACKS } from "./beltShape";
import { formatRate } from "./format";
import { ItemGlyph } from "./ItemGlyph";

/** Short enough for one square. */
const formatUnits = (perMinute: number) =>
  perMinute.toLocaleString("en", { maximumFractionDigits: perMinute < 10 ? 2 : 1 });

/*
 * What stands on the factory floor, from above. One unit is one square. Everything that has a direction is drawn as if
 * it led to the right, and then turned. Items move between the tracks and the covers.
 */

const place = ({ x, y }: Part) => `translate(${x + 0.5} ${y + 0.5})`;
const turn = (direction: Direction) => `rotate(${direction * 90})`;

/** Belts are drawn with two items on each square. */
const ITEMS_PER_SQUARE = 2;
/** Seconds. Slower than this looks like standing still. */
const SLOWEST_PACE = 60;

/** Sets how long anything on a conveyor takes to cross a square, so that as many items pass as it really carries. */
function paceOf(rate: number): CSSProperties {
  return { "--pace": `${Math.min(SLOWEST_PACE, (ITEMS_PER_SQUARE * 60) / rate)}s` } as CSSProperties;
}

interface PartTrackProps {
  part: Part;
  track: Track;
  /** Units per minute that pass. Stands still at 0. */
  rate: number;
}

/** The moving surface under the items. Export ports have none. */
export function PartTrack({ part, track, rate }: PartTrackProps) {
  const { kind, direction } = part;
  if (isMachine(kind) || kind === "export") return null;
  const across = kind === "splitter" || kind === "crossing";
  return (
    <g
      transform={`${place(part)} ${turn(direction)}`}
      className={rate > 0 ? "track track-running" : "track"}
      style={rate > 0 ? paceOf(rate) : undefined}
    >
      {across && <Surface line="M0 -0.5V0.5" />}
      <Surface line={TRACKS[track]} />
      {kind === "belt" && (
        <path d="M-0.09 -0.17 0.09 0 -0.09 0.17" transform={BENDS[track]} className="track-arrow" />
      )}
    </g>
  );
}

/** Where the middle of the track is, and how far it has turned there. */
const BENDS: Record<Track, string | undefined> = {
  straight: undefined,
  fromAbove: "translate(0.146 -0.146) rotate(45)",
  fromBelow: "translate(0.146 0.146) rotate(-45)",
};

function Surface({ line }: { line: string }) {
  return (
    <>
      <path d={line} className="track-rails" />
      <path d={line} className="track-surface" />
      <path d={line} pathLength="1" className="track-slats" />
    </>
  );
}

interface BeltItemsProps {
  part: Part;
  track: Track;
  items: readonly ItemId[];
  /** Units per minute that pass. At 0 they wait for something to take them. */
  rate: number;
}

/** A belt is always full, because it brings more than what is taken, or waits. It is as fast as what is taken. */
export function BeltItems({ part, track, items, rate }: BeltItemsProps) {
  return (
    <g transform={`${place(part)} ${turn(part.direction)}`} style={rate > 0 ? paceOf(rate) : undefined}>
      {[0, 1].map((half) => (
        <g
          key={half}
          className={`belt-item belt-item-${half}${rate > 0 ? " belt-item-moving" : ""}`}
          style={{ offsetPath: `path("${TRACKS[track]}")` }}
        >
          <g transform={turn(((4 - part.direction) % 4) as Direction)}>
            {/* Different items of a mixed belt take turns. */}
            <ItemGlyph id={items[(part.x + part.y + half) % items.length]!} size={0.42} />
          </g>
        </g>
      ))}
    </g>
  );
}

/** What hides the items: machines, ports, splitters and crossings. */
export function PartCover({ part, rate = 0, state }: { part: Part; rate?: number; state?: MachineState }) {
  const { kind, direction, item } = part;
  if (kind === "belt") return null;
  if (isMachine(kind)) return <Machine part={part} kind={kind} state={state} />;
  const port = kind === "import" || kind === "export";
  return (
    <g transform={place(part)} className={`cover cover-${kind}${rate > 0 ? " cover-running" : ""}`}>
      {kind === "splitter" && (
        <g transform={turn(direction)}>
          <rect x="-0.38" y="-0.38" width="0.76" height="0.76" rx="0.14" className="cover-body" />
          <path d="M-0.26 0H0.08M0 -0.12V0.12" className="cover-line" />
          <path d="M0.17 -0.13 0.32 0 0.17 0.13zM-0.13 -0.17 0 -0.32 0.13 -0.17zM-0.13 0.17 0 0.32 0.13 0.17z" className="cover-light" />
        </g>
      )}
      {kind === "crossing" && (
        <>
          <path d="M-0.2 -0.38H0.2L0.38 -0.2V0.2L0.2 0.38H-0.2L-0.38 0.2V-0.2z" className="cover-body" />
          <path d="M-0.28 0H0.28M0 -0.28V-0.1M0 0.1V0.28" className="cover-line" />
        </>
      )}
      {kind === "import" && (
        <>
          <g transform={turn(direction)}>
            <path d="M-0.47 -0.44H0.12L0.26 -0.3V0.3L0.12 0.44H-0.47z" className="cover-body" />
            <path d="M-0.41 -0.38V0.38" className="cover-hazard" />
            <path d="M0.32 -0.15 0.45 0 0.32 0.15z" className="cover-light" />
          </g>
          <circle r="0.27" className="badge" />
          {item && <ItemGlyph id={item} size={0.4} />}
        </>
      )}
      {kind === "export" && (
        <>
          <path d="M-0.3 -0.46H0.3L0.46 -0.3V0.3L0.3 0.46H-0.3L-0.46 0.3V-0.3z" className="cover-body" />
          <rect x="-0.3" y="-0.3" width="0.6" height="0.6" rx="0.06" className="badge" />
          <path d="M-0.2 0.04V0.2H0.2V0.04" className="cover-line" />
          <path d="M-0.05 -0.22H0.05V-0.08H0.15L0 0.09 -0.15 -0.08H-0.05z" className="cover-light" />
        </>
      )}
      {/* What it takes from the storage or adds to it, in units per minute. */}
      {port && rate > 0 && (
        <text y="0.47" fontSize="0.3" className="port-rate">
          <title>{formatRate(rate)}</title>
          {formatUnits(rate)}
        </text>
      )}
    </g>
  );
}

/** A square with cut corners around the middle. */
function plate(half: number, cut: number): string {
  const c = half - cut;
  return `M${-c} ${-half}H${c}L${half} ${-c}V${c}L${c} ${half}H${-c}L${-half} ${c}V${-c}z`;
}

function Machine({ part, kind, state }: { part: Part; kind: MachineId; state?: MachineState }) {
  const { x, y, direction, item } = part;
  const { name, size, color } = MACHINES[kind];
  const half = size / 2 - 0.05;
  const middle = { x: x + size / 2, y: y + size / 2 };
  const label = item ? ITEMS[item].name : name;
  const bolt = half - 0.2;
  return (
    <g transform={`translate(${middle.x} ${middle.y})`} className={state?.activity ? "machine machine-running" : "machine"}>
      <path d={plate(half, 0.24)} transform="translate(0.05 0.09)" className="machine-shadow" />
      <path d={plate(half, 0.24)} className="machine-hull" />
      <path d={plate(half - 0.11, 0.2)} className="machine-plate" stroke={color} />
      {[-1, 1].map((side) => (
        <circle key={side} cx={side * bolt} cy={-bolt} r="0.05" fill={color} />
      ))}
      <g transform={turn(direction)}>
        <MachineSide size={size} edge={-size / 2} className="machine-inlets" />
        <MachineSide size={size} edge={size / 2} className="machine-outlets" color={color} />
      </g>
      <g transform={`translate(0 ${-0.1 * size})`}>
        {WORKINGS[kind]}
        <circle r={0.165 * size} className="badge" />
        {item && <ItemGlyph id={item} size={0.24 * size} />}
      </g>
      <text y={half - 0.36} fontSize={Math.min(0.15 * size, 0.42, (size - 0.4) / (0.56 * label.length))}>
        {label}
      </text>
      {state && (
        <>
          <rect x={0.32 - half} y={half - 0.26} width={2 * half - 0.64} height="0.1" rx="0.05" className="activity" />
          <rect
            x={0.32 - half}
            y={half - 0.26}
            width={(2 * half - 0.64) * state.activity}
            height="0.1"
            rx="0.05"
            className={state.activity === 1 ? "activity-full" : "activity-part"}
          />
        </>
      )}
    </g>
  );
}

/** Inlets or outlets along a whole side, one for each square. The arrows show where items go. */
function MachineSide(props: { size: number; edge: number; className: string; color?: string }) {
  const { size, edge, className, color } = props;
  // They reach a little over the edge.
  const outer = edge + Math.sign(edge) * 0.03;
  const inner = edge - Math.sign(edge) * 0.2;
  const squares = Array.from({ length: size }, (_, i) => i + 0.5 - size / 2);
  return (
    <g className={className}>
      {squares.map((y) => (
        <g key={y}>
          <rect x={Math.min(outer, inner)} y={y - 0.46} width={Math.abs(outer - inner)} height="0.92" rx="0.05" />
          <path
            d={`M${Math.min(outer, inner) + 0.04} ${y - 0.17}l0.15 0.17 -0.15 0.17z`}
            className="machine-arrow"
            fill={color}
          />
        </g>
      ))}
    </g>
  );
}

/** What moves in each machine, around the item that it makes. */
const WORKINGS: Record<MachineId, ReactNode> = {
  smelter: (
    <>
      <circle r="0.56" className="workings-pit" />
      <circle r="0.46" className="furnace" />
      <circle r="0.56" className="furnace-coils" />
    </>
  ),
  press: (
    <>
      <path d="M-0.76 -0.3H0.76M-0.76 0.3H0.76" className="workings-rail" />
      <path d="M-0.78 -0.42H-0.5L-0.4 -0.34V0.34L-0.5 0.42H-0.78z" className="press-jaw" />
      <path d="M0.78 -0.42H0.5L0.4 -0.34V0.34L0.5 0.42H0.78z" className="press-jaw press-jaw-right" />
    </>
  ),
  assembler: (
    <>
      <circle r="0.86" className="workings-pit" />
      <circle r="0.8" className="assembler-ring" />
      {[45, 135, 225, 315].map((angle) => (
        <g key={angle} transform={`rotate(${angle})`}>
          <g className="assembler-arm">
            <path d="M1.12 0H0.62M0.7 -0.12 0.58 -0.08M0.7 0.12 0.58 0.08" />
          </g>
          <circle cx="1.12" r="0.12" className="assembler-joint" />
        </g>
      ))}
    </>
  ),
  shipyard: (
    <>
      <rect x="-1.5" y="-1.15" width="3" height="2.3" rx="0.12" className="workings-pit" />
      <path d="M0 -1.05 0.35 -0.5 0.5 0.1 1.2 0.6V0.85L0.5 0.7 0.35 1.02H-0.35L-0.5 0.7 -1.2 0.85V0.6L-0.5 0.1 -0.35 -0.5z" className="blueprint" />
      <path d="M-1.5 -1.15V1.15M1.5 -1.15V1.15" className="workings-rail" />
      <g className="gantry">
        <path d="M-1.6 0H1.6" className="gantry-beam" />
        <path d="M-1.35 0H1.35" className="gantry-light" />
      </g>
    </>
  ),
};

/** For buttons and lists. */
export function PartIcon({ kind }: { kind: PartKind }) {
  const size = sizeOf(kind);
  const part: Part = { kind, x: 0, y: 0, direction: 0, item: null };
  return (
    <svg viewBox={`-0.05 -0.05 ${size + 0.15} ${size + 0.15}`} className="part-icon" aria-hidden="true">
      <PartTrack part={part} track="straight" rate={0} />
      <PartCover part={part} />
    </svg>
  );
}

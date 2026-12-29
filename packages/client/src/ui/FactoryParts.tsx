import {
  type Direction,
  isMachine,
  type ItemId,
  ITEMS,
  type MachineId,
  MACHINES,
  type MachineState,
  outletOf,
  type Part,
  type PartKind,
  sizeOf,
} from "@idle/shared";
import type { ReactNode } from "react";
import { type Track, TRACKS } from "./beltShape";
import { ItemGlyph } from "./ItemGlyph";

/*
 * What stands on the factory floor, from above. One unit is one square. Everything that has a direction is drawn as if
 * it led to the right, and then turned. Items move between the tracks and the covers.
 */

const place = ({ x, y }: Part) => `translate(${x + 0.5} ${y + 0.5})`;
const turn = (direction: Direction) => `rotate(${direction * 90})`;

/** The moving surface under the items. Export ports have none. */
export function PartTrack({ part, track, running }: { part: Part; track: Track; running: boolean }) {
  const { kind, direction } = part;
  if (isMachine(kind) || kind === "export") return null;
  const across = kind === "splitter" || kind === "crossing";
  return (
    <g transform={`${place(part)} ${turn(direction)}`} className={running ? "track track-running" : "track"}>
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

export function MovingItem({ part, track, item }: { part: Part; track: Track; item: ItemId }) {
  return (
    <g transform={`${place(part)} ${turn(part.direction)}`}>
      <g className="moving-item" style={{ offsetPath: `path("${TRACKS[track]}")` }}>
        <g transform={turn(((4 - part.direction) % 4) as Direction)}>
          <ItemGlyph id={item} size={0.42} />
        </g>
      </g>
    </g>
  );
}

/** What hides the items: machines, ports, splitters and crossings. */
export function PartCover({ part, running, state }: { part: Part; running: boolean; state?: MachineState }) {
  const { kind, direction, item } = part;
  if (kind === "belt") return null;
  if (isMachine(kind)) return <Machine part={part} kind={kind} state={state} />;
  return (
    <g transform={place(part)} className={`cover cover-${kind}${running ? " cover-running" : ""}`}>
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
  // The nozzle reaches over the edge, towards the square that it fills.
  const outlet = outletOf(part);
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
      <g transform={`translate(${outlet.x + 0.5 - middle.x} ${outlet.y + 0.5 - middle.y}) ${turn(direction)}`}>
        <path d="M-0.72 -0.3H-0.56L-0.46 -0.2V0.2L-0.56 0.3H-0.72z" className="machine-hull" />
        <path d="M-0.68 -0.15 -0.52 0 -0.68 0.15z" fill={color} />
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
      <PartTrack part={part} track="straight" running={false} />
      <PartCover part={part} running={false} />
    </svg>
  );
}

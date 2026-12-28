import {
  type Cargo,
  type FactoryFlow,
  FLOOR_HEIGHT,
  FLOOR_WIDTH,
  isMachine,
  type ItemId,
  ITEMS,
  type Layout,
  MACHINES,
  type MachineState,
  outletOf,
  type Part,
  sizeOf,
  type Square,
  STEPS,
} from "@idle/shared";
import { type CSSProperties, memo, type PointerEvent, useRef } from "react";

interface FactoryBoardProps {
  layout: Layout;
  flow: FactoryFlow;
  selected: Part | null;
  /** What would be placed under the mouse. */
  ghost: { part: Part; possible: boolean } | null;
  /** Ports can only be placed at the edge. */
  showEdge: boolean;
  /** Whether a finger draws instead of scrolling. */
  drawing: boolean;
  onStart(square: Square): void;
  onMove(square: Square, pressed: boolean): void;
  onEnd(square: Square | null): void;
  onLeave(): void;
}

/** The factory floor. One unit of the drawing is one square. */
export function FactoryBoard(props: FactoryBoardProps) {
  const { layout, flow, selected, ghost, showEdge, drawing, onStart, onMove, onEnd, onLeave } = props;
  const pressed = useRef(false);

  const squareOf = (event: PointerEvent<SVGSVGElement>): Square => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.floor(((event.clientX - box.left) / box.width) * FLOOR_WIDTH);
    const y = Math.floor(((event.clientY - box.top) / box.height) * FLOOR_HEIGHT);
    return { x: Math.min(FLOOR_WIDTH - 1, Math.max(0, x)), y: Math.min(FLOOR_HEIGHT - 1, Math.max(0, y)) };
  };

  return (
    <svg
      className={drawing ? "floor floor-drawing" : "floor"}
      viewBox={`0 0 ${FLOOR_WIDTH} ${FLOOR_HEIGHT}`}
      role="img"
      aria-label="Factory floor"
      data-testid="floor"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if (drawing) event.currentTarget.setPointerCapture(event.pointerId);
        pressed.current = true;
        onStart(squareOf(event));
      }}
      onPointerMove={(event) => onMove(squareOf(event), pressed.current)}
      onPointerUp={(event) => {
        if (pressed.current) onEnd(squareOf(event));
        pressed.current = false;
      }}
      onPointerCancel={() => {
        // The finger scrolls.
        pressed.current = false;
        onEnd(null);
      }}
      onPointerLeave={onLeave}
    >
      <defs>
        <pattern id="floor-grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M1 0H0V1" className="floor-line" />
        </pattern>
      </defs>
      <rect width={FLOOR_WIDTH} height={FLOOR_HEIGHT} fill="url(#floor-grid)" />
      {showEdge && (
        <rect x="0.5" y="0.5" width={FLOOR_WIDTH - 1} height={FLOOR_HEIGHT - 1} className="floor-edge" />
      )}
      <Parts layout={layout} flow={flow} />
      {selected && <Outline part={selected} className="floor-selected" />}
      {ghost && (
        <g className={ghost.possible ? "floor-ghost" : "floor-ghost floor-ghost-blocked"}>
          {isMachine(ghost.part.kind) ? (
            <MachineShape part={ghost.part} />
          ) : (
            <Conveyor part={ghost.part} carried={NOTHING} />
          )}
          <Outline part={ghost.part} className="floor-outline" />
        </g>
      )}
    </svg>
  );
}

/** Only drawn again when something changes, unlike everything that follows the mouse or the clock. */
const Parts = memo(function Parts({ layout, flow }: { layout: Layout; flow: FactoryFlow }) {
  return (
    <>
      {layout.map((part, i) => !isMachine(part.kind) && <Conveyor key={keyOf(part)} part={part} carried={flow.parts[i]!} />)}
      {/* Starts all animations together, so that items move on from one belt to the next. */}
      <g key={layout.length + ":" + flow.parts.filter((carried) => Object.keys(carried).length > 0).length}>
        {layout.map(
          (part, i) =>
            (part.kind === "belt" || part.kind === "import") && (
              <MovingItem key={keyOf(part)} part={part} carried={flow.parts[i]!} />
            ),
        )}
      </g>
      {layout.map(
        (part, i) => isMachine(part.kind) && <MachineShape key={keyOf(part)} part={part} state={flow.machines.get(i)} />,
      )}
    </>
  );
});

const NOTHING: Cargo = {};
const keyOf = ({ kind, x, y }: Part) => `${kind}:${x}:${y}`;

function Outline({ part: { kind, x, y }, className }: { part: Part; className: string }) {
  const size = sizeOf(kind);
  return <rect x={x} y={y} width={size} height={size} rx="0.15" className={className} />;
}

/** Drawn as if it led to the right, and then turned. */
function Conveyor({ part: { kind, x, y, direction, item }, carried }: { part: Part; carried: Cargo }) {
  const idle = Object.keys(carried).length === 0;
  return (
    <g
      transform={`translate(${x + 0.5} ${y + 0.5}) rotate(${direction * 90})`}
      className={`conveyor conveyor-${kind}${idle ? " conveyor-idle" : ""}`}
    >
      <rect x="-0.46" y="-0.46" width="0.92" height="0.92" rx="0.1" />
      {kind === "belt" && <path d="M-0.12 -0.22 0.12 0 -0.12 0.22" />}
      {kind === "splitter" && <path d="M-0.32 0H0.3M0 -0.32V0.32M0.18 -0.12 0.32 0 0.18 0.12M-0.12 -0.2 0 -0.34 0.12 -0.2M-0.12 0.2 0 0.34 0.12 0.2" />}
      {kind === "crossing" && <path d="M-0.4 0H0.4M0 -0.4V-0.14M0 0.14V0.4" />}
      {kind === "import" && (
        <>
          <path d="M0.2 -0.2 0.4 0 0.2 0.2" />
          <circle cx="-0.08" r="0.2" style={{ fill: item ? ITEMS[item].color : "none" }} />
        </>
      )}
      {kind === "export" && <path d="M-0.26 -0.26H0.26V0.26H-0.26zM-0.12 0 0 0.12 0.14 -0.1" />}
    </g>
  );
}

function MovingItem({ part: { x, y, direction }, carried }: { part: Part; carried: Cargo }) {
  const items = Object.keys(carried) as ItemId[];
  if (items.length === 0) return null;
  const step = STEPS[direction];
  // Neighbours show different items of a mixed belt.
  const { color } = ITEMS[items[(x + y) % items.length]!];
  const style = { "--step-x": `${step.x}px`, "--step-y": `${step.y}px`, fill: color } as CSSProperties;
  return <circle cx={x + 0.5} cy={y + 0.5} r="0.17" className="moving-item" style={style} />;
}

function MachineShape({ part, state }: { part: Part; state?: MachineState }) {
  const { kind, x, y, direction, item } = part;
  if (!isMachine(kind)) return null;
  const { name, color, size } = MACHINES[kind];
  const outlet = outletOf(part);
  const step = STEPS[direction];
  return (
    <g className="machine">
      <rect x={x + 0.06} y={y + 0.06} width={size - 0.12} height={size - 0.12} rx="0.2" style={{ stroke: color }} />
      <g transform={`translate(${outlet.x + 0.5 - step.x * 0.72} ${outlet.y + 0.5 - step.y * 0.72}) rotate(${direction * 90})`}>
        <path d="M-0.12 -0.2 0.12 0 -0.12 0.2z" style={{ fill: color }} />
      </g>
      {item && <circle cx={x + size / 2} cy={y + size / 2 - 0.12} r={0.16 * size} style={{ fill: ITEMS[item].color }} />}
      <text x={x + size / 2} y={y + size - 0.42} fontSize={size > 2 ? 0.42 : 0.32}>
        {item ? ITEMS[item].name : name}
      </text>
      {state && (
        <>
          <rect x={x + 0.2} y={y + size - 0.3} width={size - 0.4} height="0.12" className="activity" />
          <rect
            x={x + 0.2}
            y={y + size - 0.3}
            width={(size - 0.4) * state.activity}
            height="0.12"
            className={state.activity === 1 ? "activity-full" : "activity-part"}
          />
        </>
      )}
    </g>
  );
}

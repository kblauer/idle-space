import {
  type FactoryFlow,
  FLOOR_HEIGHT,
  FLOOR_WIDTH,
  type ItemId,
  type Layout,
  type Part,
  sizeOf,
  type Square,
} from "@idle/shared";
import { memo, type PointerEvent, useEffect, useRef } from "react";
import { gridOf, trackOf } from "./beltShape";
import { covers } from "./factoryEdit";
import { MovingItem, PartCover, PartTrack } from "./FactoryParts";

interface FactoryBoardProps {
  layout: Layout;
  flow: FactoryFlow;
  selected: Part | null;
  /** The part that is being dragged away. */
  moving: Part | null;
  /** What would be placed under the mouse. */
  ghost: { part: Part; possible: boolean } | null;
  /** Ports can only be placed at the edge. */
  showEdge: boolean;
  /** Whether a finger draws instead of scrolling. */
  drawing: boolean;
  /** Whether the selected part can be dragged. Fingers scroll everywhere else. */
  movable: boolean;
  onStart(square: Square, touch: boolean): void;
  onMove(square: Square, pressed: boolean): void;
  onEnd(square: Square | null): void;
  onLeave(): void;
}

/** The factory floor. One unit of the drawing is one square. */
export function FactoryBoard(props: FactoryBoardProps) {
  const { layout, flow, selected, moving, ghost, showEdge, drawing, movable, onStart, onMove, onEnd, onLeave } = props;
  const pressed = useRef(false);
  const floor = useRef<SVGSVGElement>(null);

  // React cannot keep a finger from scrolling, because it listens passively.
  useEffect(() => {
    const element = floor.current;
    if (!element || !movable || !selected) return;
    const keep = (event: TouchEvent) => {
      if (event.touches.length === 1 && covers(selected, squareAt(element, event.touches[0]!))) event.preventDefault();
    };
    element.addEventListener("touchstart", keep, { passive: false });
    return () => element.removeEventListener("touchstart", keep);
  }, [movable, selected]);

  const squareOf = (event: PointerEvent<SVGSVGElement>) => squareAt(event.currentTarget, event);

  return (
    <svg
      ref={floor}
      className={drawing ? "floor floor-drawing" : "floor"}
      viewBox={`0 0 ${FLOOR_WIDTH} ${FLOOR_HEIGHT}`}
      role="img"
      aria-label="Factory floor"
      data-testid="floor"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pressed.current = true;
        onStart(squareOf(event), event.pointerType === "touch");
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
          <path d="M0.12 0.12h0.001M0.88 0.88h0.001" className="floor-rivet" />
        </pattern>
      </defs>
      <rect width={FLOOR_WIDTH} height={FLOOR_HEIGHT} fill="url(#floor-grid)" />
      {showEdge && (
        <rect x="0.5" y="0.5" width={FLOOR_WIDTH - 1} height={FLOOR_HEIGHT - 1} className="floor-edge" />
      )}
      <Parts layout={layout} flow={flow} />
      {moving && <Outline part={moving} className="floor-moving" />}
      {selected && !moving && <Outline part={selected} className="floor-selected" />}
      {ghost && (
        <g className={ghost.possible ? "floor-ghost" : "floor-ghost floor-ghost-blocked"}>
          <PartTrack part={ghost.part} track={trackOf(gridOf(layout), ghost.part)} running={false} />
          <PartCover part={ghost.part} running={false} />
          <Outline part={ghost.part} className="floor-outline" />
        </g>
      )}
    </svg>
  );
}

/** The closest square to a point on the page. */
function squareAt(floor: SVGSVGElement, { clientX, clientY }: { clientX: number; clientY: number }): Square {
  const box = floor.getBoundingClientRect();
  const x = Math.floor(((clientX - box.left) / box.width) * FLOOR_WIDTH);
  const y = Math.floor(((clientY - box.top) / box.height) * FLOOR_HEIGHT);
  return { x: Math.min(FLOOR_WIDTH - 1, Math.max(0, x)), y: Math.min(FLOOR_HEIGHT - 1, Math.max(0, y)) };
}

/** Only drawn again when something changes, unlike everything that follows the mouse or the clock. */
const Parts = memo(function Parts({ layout, flow }: { layout: Layout; flow: FactoryFlow }) {
  const grid = gridOf(layout);
  const parts = layout.map((part, i) => {
    const items = Object.keys(flow.parts[i]!) as ItemId[];
    return { part, items, key: keyOf(part), track: trackOf(grid, part), state: flow.machines.get(i) };
  });
  return (
    <>
      {parts.map(({ part, items, key, track }) => (
        <PartTrack key={key} part={part} track={track} running={items.length > 0} />
      ))}
      {/* Starts all animations together, so that items move on from one belt to the next. */}
      <g key={layout.length + ":" + parts.filter(({ items }) => items.length > 0).length}>
        {parts.map(({ part, items, key, track }) => {
          if (items.length === 0 || (part.kind !== "belt" && part.kind !== "import")) return null;
          // Neighbours show different items of a mixed belt.
          return <MovingItem key={key} part={part} track={track} item={items[(part.x + part.y) % items.length]!} />;
        })}
      </g>
      {parts.map(({ part, items, key, state }) => (
        <PartCover key={key} part={part} running={items.length > 0} state={state} />
      ))}
    </>
  );
});

const keyOf = ({ kind, x, y }: Part) => `${kind}:${x}:${y}`;

function Outline({ part: { kind, x, y }, className }: { part: Part; className: string }) {
  const size = sizeOf(kind);
  return <rect x={x} y={y} width={size} height={size} rx="0.15" className={className} />;
}

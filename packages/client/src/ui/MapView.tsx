import {
  AU,
  distance,
  findPlace,
  findSystem,
  length,
  type Place,
  sampleFlight,
  type StarSystem,
  SYSTEMS,
  THREATS,
  type Vec3,
} from "@idle/shared";
import { type PointerEvent, useRef, useState } from "react";
import { type Ship, useGame } from "../net/store";
import { useSystemId } from "../scene/frame";
import { Button, Segmented } from "./kit/Button";
import { Actions } from "./kit/display";
import { Window } from "./kit/Window";
import { select, useUi } from "./state";

/** In percent of the chart, from its top left corner. */
interface Point {
  x: number;
  y: number;
}
const CENTER = 50;

type Mode = "system" | "galaxy";
const MODES = [
  ["system", "System"],
  ["galaxy", "Galaxy"],
] as const;

/** Opens on the current system. The galaxy is one step away. */
export function MapView({ own, now }: { own: Ship; now: number }) {
  const [mode, setMode] = useState<Mode>("system");
  const system = findSystem(useSystemId())!;

  return (
    <Window id="map" title="Map" aside={mode === "system" ? `${system.name} system` : `${SYSTEMS.length} systems`} fill>
      <Segmented label="Show" options={MODES} value={mode} onChange={setMode} />
      {mode === "system" ? (
        <div className="chart-area">
          <SystemChart system={system} here={sampleFlight(own.flight, now).position} />
        </div>
      ) : (
        // Starts again at the new system after a jump.
        <GalaxyChart key={system.id} current={system} onOpenSystem={() => setMode("system")} />
      )}
    </Window>
  );
}

/** Orbits are on a logarithmic scale: the outermost is often 15 times as wide as the innermost. */
function SystemChart({ system, here }: { system: StarSystem; here: Vec3 }) {
  const contracts = useGame((state) => state.assets.contracts.active);
  const orbiting = system.places.filter((place) => place.kind === "planet" || place.kind === "asteroids");
  const orbits = orbiting.map((place) => length(place.position));
  const [min, max] = [Math.min(...orbits), Math.max(...orbits)];
  const radiusOf = (metres: number) =>
    metres < min ? (metres / min) * 15 : 15 + 28 * Math.min(1.1, Math.log(metres / min) / Math.log(max / min));
  const project = (position: Vec3): Point => {
    const flat = Math.hypot(position.x, position.z) || 1;
    const radius = radiusOf(length(position));
    return { x: CENTER + (position.x / flat) * radius, y: CENTER + (position.z / flat) * radius };
  };
  const pointOf = (place: Place): Point => {
    if (place.kind !== "station") return project(place.position);
    // Next to its planet, as it would be on the same spot otherwise.
    const { x, y } = project(findPlace(place.parentId)!.position);
    return { x, y: y + (y > 78 ? -11 : 11) };
  };

  // Close to a place the ship would hide it, so the place is marked instead.
  const nearest = system.places.reduce((a, b) => (distance(here, a.position) <= distance(here, b.position) ? a : b));
  const isNear = distance(here, nearest.position) < Math.max(0.02 * AU, nearest.radius * 8);
  const at = project(here);

  return (
    <div className="chart">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {orbiting.map(({ id, kind, position }) => (
          <circle key={id} className={`orbit-${kind}`} cx={CENTER} cy={CENTER} r={radiusOf(length(position))} />
        ))}
      </svg>
      {system.places.map((place) => (
        <ChartButton
          key={place.id}
          at={pointOf(place)}
          id={place.id}
          name={place.name}
          icon={place.kind}
          color={place.color}
          here={isNear && place === nearest}
        />
      ))}
      {contracts.map(
        (contract) =>
          contract.kind === "hunt" &&
          !contract.cleared &&
          findPlace(contract.stationId)!.systemId === system.id && (
            <ChartButton
              key={contract.id}
              at={project(contract.site)}
              id={contract.id}
              name={`${THREATS[contract.threat - 1]!.name} threat`}
              icon="site"
              color="#ff6b57"
              here={false}
              onClick={() => select({ kind: "site", id: contract.id })}
            />
          ),
      )}
      {!isNear && (
        <span className="chart-item here" style={{ left: `${at.x}%`, top: `${at.y}%` }}>
          <i className="icon icon-ship" />
        </span>
      )}
    </div>
  );
}

/** From the middle of the chart to its edge, in light years. */
const NEAR = 5;
const START = 14;
const FAR = 40;
/** Names would cover each other when more than this is in view. */
const MAX_NAMED = 17;
/** Pointers that move less than this, in pixels, are clicks. */
const CLICK_RANGE = 6;
/** Lines lead to the systems within this many light years. */
const NEIGHBOURHOOD = 9;

const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Opens around the current system. Drag to move it, and scroll or pinch to zoom. */
function GalaxyChart({ current, onOpenSystem }: { current: StarSystem; onOpenSystem: () => void }) {
  const home = { x: current.galaxyPosition.x, z: current.galaxyPosition.z, reach: START };
  const [view, setView] = useState(home);
  const chart = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const travelled = useRef(0);
  const selection = useUi((state) => state.selection);

  const project = ({ x, z }: Vec3): Point => ({
    x: CENTER + ((x - view.x) / view.reach) * CENTER,
    y: CENTER + ((z - view.z) / view.reach) * CENTER,
  });
  const zoom = (factor: number) => setView((old) => ({ ...old, reach: limit(old.reach * factor, NEAR, FAR) }));
  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const press = ({ pointerId, clientX, clientY }: PointerEvent) => {
    if (pointers.current.size === 0) travelled.current = 0;
    pointers.current.set(pointerId, { x: clientX, y: clientY });
  };
  const move = ({ pointerId, clientX, clientY }: PointerEvent) => {
    const last = pointers.current.get(pointerId);
    if (!last) return;
    const before = spread();
    pointers.current.set(pointerId, { x: clientX, y: clientY });
    const [dx, dy] = [clientX - last.x, clientY - last.y];
    travelled.current += Math.hypot(dx, dy);
    if (pointers.current.size > 1) {
      const after = spread();
      if (before > 0 && after > 0) zoom(before / after);
      return;
    }
    if (travelled.current < CLICK_RANGE) return;
    // Goes on when the pointer leaves the chart. Not from the start, because then no button would be clicked.
    chart.current!.setPointerCapture(pointerId);
    const width = chart.current!.clientWidth;
    setView((old) => ({
      ...old,
      x: limit(old.x - (dx / width) * 2 * old.reach, -FAR, FAR),
      z: limit(old.z - (dy / width) * 2 * old.reach, -FAR, FAR),
    }));
  };
  const release = ({ pointerId }: PointerEvent) => void pointers.current.delete(pointerId);

  const from = project(current.galaxyPosition);
  const inView = SYSTEMS.map((system) => ({ ...system, at: project(system.galaxyPosition) })).filter(
    ({ at }) => Math.min(at.x, at.y) > 3 && Math.max(at.x, at.y) < 95,
  );
  return (
    <>
      <div className="chart-area">
        <div
          ref={chart}
          className="chart chart-galaxy"
          onPointerDown={press}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
          onWheel={({ deltaY }) => zoom(Math.exp(limit(deltaY, -200, 200) * 0.0015))}
          onClickCapture={(event) => {
            if (travelled.current >= CLICK_RANGE) event.stopPropagation();
          }}
        >
          <svg viewBox="0 0 100 100" aria-hidden="true">
            {SYSTEMS.map(({ id, star, galaxyPosition }) => {
              if (distance(galaxyPosition, current.galaxyPosition) > NEIGHBOURHOOD && star.id !== selection?.id) return;
              const to = project(galaxyPosition);
              return <line key={id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />;
            })}
          </svg>
          {inView.map(({ id, name, star, at }) => (
            <ChartButton
              key={id}
              at={at}
              id={star.id}
              name={name}
              icon="star"
              color={star.color}
              here={id === current.id}
              unnamed={view.reach > MAX_NAMED}
              onClick={id === current.id ? onOpenSystem : undefined}
            />
          ))}
        </div>
      </div>
      <Actions>
        <Button aria-label="Zoom in" disabled={view.reach <= NEAR} onClick={() => zoom(1 / 1.5)}>
          +
        </Button>
        <Button aria-label="Zoom out" disabled={view.reach >= FAR} onClick={() => zoom(1.5)}>
          −
        </Button>
        <Button onClick={() => setView({ x: 0, z: 0, reach: FAR })}>Whole galaxy</Button>
        <Button onClick={() => setView(home)}>My position</Button>
      </Actions>
    </>
  );
}

interface ChartButtonProps {
  at: Point;
  id: string;
  name: string;
  icon: string;
  color: string;
  here: boolean;
  /** Shows the name only when it is chosen. */
  unnamed?: boolean;
  /** Selects the place by default. */
  onClick?: () => void;
}

function ChartButton({ at, id, name, icon, color, here, unnamed, onClick }: ChartButtonProps) {
  const selected = useUi(({ selection }) => selection?.id === id);
  return (
    <Button
      variant="quiet"
      className={here ? "chart-item here" : "chart-item"}
      style={{ left: `${at.x}%`, top: `${at.y}%`, color }}
      pressed={selected}
      aria-label={here ? `${name} (you)` : name}
      title={name}
      onClick={onClick ?? (() => select({ kind: "place", id }))}
    >
      <i className={`icon icon-${icon}`} />
      {(!unnamed || here || selected) && (
        <span className="chart-name">
          {name}
          {here && <span className="muted"> (you)</span>}
        </span>
      )}
    </Button>
  );
}

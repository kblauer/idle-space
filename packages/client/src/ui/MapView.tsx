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
  type Vec3,
} from "@idle/shared";
import { useEffect, useRef, useState } from "react";
import type { Ship } from "../net/store";
import { useSystemId } from "../scene/frame";
import { closeMenu, select, useUi } from "./state";
import { TargetPanel } from "./TargetPanel";

/** In percent of the chart, from its top left corner. */
interface Point {
  x: number;
  y: number;
}
const CENTER = 50;

/** Opens on the current system. The galaxy is one step away. */
export function MapView({ own, now }: { own: Ship; now: number }) {
  const [mode, setMode] = useState<"system" | "galaxy">("system");
  const system = findSystem(useSystemId())!;
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  return (
    <div ref={dialog} className="map" role="dialog" aria-label="Map" tabIndex={-1}>
      <header>
        <div className="tabs">
          <button type="button" aria-pressed={mode === "system"} onClick={() => setMode("system")}>
            System
          </button>
          <button type="button" aria-pressed={mode === "galaxy"} onClick={() => setMode("galaxy")}>
            Galaxy
          </button>
        </div>
        <strong>{mode === "system" ? `${system.name} system` : "Nearby systems"}</strong>
        <button type="button" aria-label="Close map" onClick={closeMenu}>
          ✕
        </button>
      </header>
      <div className="chart-area">
        {mode === "system" ? (
          <SystemChart system={system} here={sampleFlight(own.flight, now).position} />
        ) : (
          <GalaxyChart current={system} onOpenSystem={() => setMode("system")} />
        )}
      </div>
      <div className="map-target">
        <TargetPanel own={own} now={now} />
      </div>
    </div>
  );
}

/** Orbits are on a logarithmic scale: the outermost is often 15 times as wide as the innermost. */
function SystemChart({ system, here }: { system: StarSystem; here: Vec3 }) {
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
      {!isNear && (
        <span className="chart-item here" style={{ left: `${at.x}%`, top: `${at.y}%` }}>
          <i className="icon icon-ship" />
        </span>
      )}
    </div>
  );
}

function GalaxyChart({ current, onOpenSystem }: { current: StarSystem; onOpenSystem: () => void }) {
  const reach = Math.max(...SYSTEMS.map(({ galaxyPosition: { x, z } }) => Math.max(Math.abs(x), Math.abs(z))));
  const project = ({ x, z }: Vec3): Point => ({ x: CENTER + (x / reach) * 38, y: CENTER + (z / reach) * 38 });
  const from = project(current.galaxyPosition);

  return (
    <div className="chart">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {SYSTEMS.map(({ id, galaxyPosition }) => {
          const to = project(galaxyPosition);
          return <line key={id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />;
        })}
      </svg>
      {SYSTEMS.map(({ id, name, star, galaxyPosition }) => (
        <ChartButton
          key={id}
          at={project(galaxyPosition)}
          id={star.id}
          name={name}
          icon="star"
          color={star.color}
          here={id === current.id}
          onClick={id === current.id ? onOpenSystem : undefined}
        />
      ))}
    </div>
  );
}

interface ChartButtonProps {
  at: Point;
  id: string;
  name: string;
  icon: string;
  color: string;
  here: boolean;
  /** Selects the place by default. */
  onClick?: () => void;
}

function ChartButton({ at, id, name, icon, color, here, onClick }: ChartButtonProps) {
  const selected = useUi(({ selection }) => selection?.id === id);
  return (
    <button
      type="button"
      className={here ? "chart-item here" : "chart-item"}
      style={{ left: `${at.x}%`, top: `${at.y}%`, color }}
      aria-pressed={selected}
      onClick={onClick ?? (() => select({ kind: "place", id }))}
    >
      <i className={`icon icon-${icon}`} />
      <span className="chart-name">
        {name}
        {here && <span className="muted"> (you)</span>}
      </span>
    </button>
  );
}

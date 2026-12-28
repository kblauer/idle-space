import {
  distance,
  dockedAt,
  findPlace,
  findSystem,
  type Flight,
  isDriveEngaged,
  parkingSpot,
  type Place,
  planApproach,
  planCourse,
  sampleFlight,
} from "@idle/shared";
import { orders } from "../net/connection";
import { type Ship, useGame } from "../net/store";
import { describeFlight, formatDistance, formatDuration } from "./format";
import { leaveHelm } from "./helm";
import { select, type Selection, setMapOpen, useUi } from "./state";

const KINDS: Record<Place["kind"], string> = {
  star: "Star",
  planet: "Planet",
  station: "Station",
  asteroids: "Asteroid field",
};

interface Target {
  name: string;
  details: string;
  /** By the same rules as on the server, to show what the order will do. */
  plan: Flight | null;
  order: () => void;
}

function targetOf({ kind, id }: Selection, own: Ship, ships: Record<string, Ship>, now: number): Target | null {
  const here = sampleFlight(own.flight, now);
  const system = findSystem(here.systemId)!;

  if (kind === "ship") {
    const ship = ships[id];
    if (!ship) return null;
    const there = sampleFlight(ship.flight, now);
    const away =
      there.systemId === system.id
        ? formatDistance(distance(here.position, there.position))
        : `In the ${findSystem(there.systemId)!.name} system`;
    return {
      name: ship.name,
      details: `${describeFlight(ship.flight, now)} · ${away}`,
      plan: planApproach(own.flight, own.id, ship.flight, now),
      order: () => orders.approach(id),
    };
  }

  const place = findPlace(id)!;
  const common = { plan: planCourse(own.flight, own.id, place, now), order: () => orders.setCourse(id) };
  if (place.systemId !== system.id) {
    const target = findSystem(place.systemId)!;
    const lightYears = distance(system.galaxyPosition, target.galaxyPosition).toFixed(1);
    return { ...common, name: `${target.name} system`, details: `Star system · ${lightYears} ly` };
  }
  const away = formatDistance(distance(here.position, parkingSpot(place, own.id)));
  return { ...common, name: place.name, details: `${KINDS[place.kind]} · ${away}` };
}

/** What is selected, how far it is, and the button to go there. */
export function TargetPanel({ own, now }: { own: Ship; now: number }) {
  const selection = useUi((state) => state.selection);
  const ships = useGame((state) => state.ships);
  const online = useGame((state) => state.status === "online");
  const target = selection && targetOf(selection, own, ships, now);
  if (!target) return null;

  const { name, details, plan, order } = target;
  return (
    <section className="panel target" aria-label="Target">
      <div className="target-text">
        <strong>{name}</strong>
        <span className="muted">
          {details}
          {plan && ` · ${formatDuration(plan.legs.at(-1)!.arriveAt - now)}`}
        </span>
      </div>
      <button
        type="button"
        className="primary"
        disabled={!plan || !online}
        onClick={() => {
          leaveHelm();
          order();
          select(null);
          setMapOpen(false);
        }}
      >
        {plan ? actionOf(plan) : reasonOf(own.flight, selection.id, now)}
      </button>
      <button type="button" aria-label="Clear target" onClick={() => select(null)}>
        ✕
      </button>
    </section>
  );
}

function actionOf(plan: Flight): string {
  const modes = plan.legs.map((leg) => leg.mode);
  if (modes.includes("spoolWarp")) return "Engage warp drive";
  if (modes.includes("spoolFtl")) return "Engage FTL drive";
  return findPlace(plan.destinationId)?.kind === "station" ? "Dock" : "Autopilot";
}

function reasonOf(flight: Flight, targetId: string, now: number): string {
  if (isDriveEngaged(flight, now)) return "Drive engaged";
  if (flight.destinationId !== targetId) return "Not reachable";
  if (dockedAt(flight, now)) return "Docked here";
  return sampleFlight(flight, now).arrived ? "You are here" : "On course";
}

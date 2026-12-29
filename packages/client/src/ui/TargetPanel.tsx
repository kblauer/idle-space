import {
  type Assets,
  canDock,
  distance,
  dockedAt,
  engageEnemies,
  findPlace,
  findRock,
  findSystem,
  type Flight,
  isDriveEngaged,
  isFighting,
  MINERALS,
  parkingSpot,
  padSizes,
  type Place,
  planApproach,
  planCourse,
  planMining,
  sampleFlight,
  SHIPS,
  startMining,
  statsOf,
  THREATS,
} from "@idle/shared";
import { orders } from "../net/connection";
import { type Ship, useGame } from "../net/store";
import { describeShip, formatCredits, formatDistance, formatDuration } from "./format";
import { leaveHelm } from "./helm";
import { Button, CloseButton } from "./kit/Button";
import { Panel } from "./kit/display";
import { select, type Selection, useUi } from "./state";

const KINDS: Record<Place["kind"], string> = {
  star: "Star",
  planet: "Planet",
  station: "Station",
  asteroids: "Asteroid belt",
};

interface Target {
  name: string;
  details: string;
  /** What the order will do, by the same rules as on the server. Or why it is not possible. */
  action: string;
  /** When the ship arrives. Null when the order is not possible. */
  arriveAt: number | null;
  order: () => void;
}

interface Situation {
  own: Ship;
  assets: Assets;
  ships: Record<string, Ship>;
  now: number;
}

function targetOf({ kind, id }: Selection, { own, assets, ships, now }: Situation): Target | null {
  const here = sampleFlight(own.flight, now);
  const system = findSystem(here.systemId)!;
  const drive = statsOf(assets);
  const others = Object.values(ships).filter(({ id }) => id !== own.id).map(({ flight }) => flight);
  const trip = (plan: Flight | null) => ({
    action: plan ? actionOf(plan) : reasonOf(own.flight, id, now),
    arriveAt: plan && plan.legs.at(-1)!.arriveAt,
  });

  if (kind === "rock") {
    const rock = findRock(id);
    if (!rock) return null;
    const { name, price } = MINERALS[rock.mineral];
    const plan = planMining(own.flight, rock, now, drive);
    const possible = plan && startMining(assets, rock, plan.startAt, now);
    const away = rock.systemId === system.id ? ` · ${formatDistance(distance(here.position, rock.position))}` : "";
    let action = plan?.flight === own.flight ? "Mine" : "Approach and mine";
    if (!plan) action = isDriveEngaged(own.flight, now) ? "Drive engaged" : "Not reachable";
    else if (!possible) {
      const chosen = assets.mining?.rockId === id && now < assets.mining.endAt;
      action = !chosen ? "Hold full" : now < assets.mining!.startAt ? "On course" : "Mining";
    }
    return {
      name: `${name} asteroid`,
      details: `${formatCredits(price)} per unit${away}`,
      action,
      arriveAt: possible ? plan.startAt : null,
      order: () => orders.mine(id),
    };
  }

  if (kind === "site") {
    const contract = assets.contracts.active.find((active) => active.id === id);
    if (contract?.kind !== "hunt" || contract.cleared) return null;
    const plan = engageEnemies(assets, own.flight, own.id, id, now);
    let action = "Attack";
    if (!plan) action = isDriveEngaged(own.flight, now) ? "Drive engaged" : assets.contracts.battle ? "On course" : "Not reachable";
    const { site, waves, threat } = contract;
    const isHere = findPlace(contract.stationId)!.systemId === system.id;
    return {
      name: "Riven raiders",
      details: `${THREATS[threat - 1]!.name} threat · ${waves.length} waves${isHere ? ` · ${formatDistance(distance(here.position, site))}` : ""}`,
      action,
      arriveAt: plan && plan.assets.contracts.battle!.startAt,
      order: () => orders.engage(id),
    };
  }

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
      details: `${SHIPS[ship.model].name} · ${describeShip(ship, now)} · ${away}`,
      ...trip(planApproach(own.flight, own.id, ship.flight, now, drive, others)),
      order: () => orders.approach(id),
    };
  }

  const place = findPlace(id)!;
  const common = { ...trip(planCourse(own.flight, own.id, place, now, drive, others)), order: () => orders.setCourse(id) };
  if (place.systemId !== system.id) {
    const target = findSystem(place.systemId)!;
    const lightYears = distance(system.galaxyPosition, target.galaxyPosition).toFixed(1);
    return { ...common, name: `${target.name} system`, details: `Star system · ${lightYears} ly` };
  }
  const away = formatDistance(distance(here.position, parkingSpot(place, own.id, drive.size)));
  if (place.kind !== "station") return { ...common, name: place.name, details: `${KINDS[place.kind]} · ${away}` };
  const pads = padSizes(place.layout).map((size) => size[0]!.toUpperCase());
  return {
    ...common,
    ...(canDock(place, drive.size) ? {} : { action: "Pads too small" }),
    name: place.name,
    details: `Station · Pads ${pads.join(" ")} · ${away}`,
  };
}

/** What is selected, how far it is, and the button to go there. */
export function TargetPanel({ own, now }: { own: Ship; now: number }) {
  const selection = useUi((state) => state.selection);
  const ships = useGame((state) => state.ships);
  const online = useGame((state) => state.status === "online");
  const assets = useGame((state) => state.assets);
  const target = selection && targetOf(selection, { own, assets, ships, now });
  if (!target) return null;

  const { name, details, action, arriveAt, order } = target;
  return (
    <Panel className="target" label="Target">
      <div className="target-text">
        <strong>{name}</strong>
        <span className="muted">
          {details}
          {arriveAt !== null && arriveAt > now && ` · ${formatDuration(arriveAt - now)}`}
        </span>
      </div>
      <Button
        variant="primary"
        disabled={arriveAt === null || !online}
        onClick={() => {
          leaveHelm();
          order();
          select(null);
        }}
      >
        {arriveAt !== null && isFighting(own.battle, now) ? "Retreat and go" : action}
      </Button>
      <CloseButton label="Clear target" onClick={() => select(null)} />
    </Panel>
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

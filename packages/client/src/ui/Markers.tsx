import { findPlace, findRock, findSystem, MINERALS, type Place, sampleFlight, THREATS } from "@idle/shared";
import { useEffect, useRef } from "react";
import { type Ship, useGame } from "../net/store";
import { frame, useSystemId } from "../scene/frame";
import { type Marker, markers } from "../scene/markers";
import { select, type Selection, useUi } from "./state";

const PRIORITY: Record<Place["kind"], number> = { station: 2, planet: 3, star: 4, asteroids: 5 };

/** Names over everything worth flying to. `updateMarkers` moves them along with the scene. */
export function Markers() {
  const system = findSystem(useSystemId())!;
  const ships = useGame((state) => state.ships);
  const playerId = useGame((state) => state.playerId);

  return (
    <div className="markers">
      {system.places.map((place) => (
        <PlaceMarker key={place.id} place={place} />
      ))}
      {Object.values(ships).map((ship) => ship.id !== playerId && <ShipMarker key={ship.id} ship={ship} />)}
      <SiteMarkers systemId={system.id} />
      <RockMarker />
    </div>
  );
}

/** Only for the selected asteroid: there are hundreds. */
function RockMarker() {
  const id = useUi(({ selection }) => (selection?.kind === "rock" ? selection.id : null));
  const rock = findRock(id);
  if (!rock) return null;
  return (
    <MarkerButton
      selection={{ kind: "rock", id: rock.id }}
      icon="asteroids"
      name={MINERALS[rock.mineral].name}
      // Shown at any size.
      radius={0}
      priority={0}
      position={() => (rock.systemId === frame.own.systemId && !frame.indoors ? rock.position : null)}
    />
  );
}

/** Where the enemies of the pilot's contracts are. */
function SiteMarkers({ systemId }: { systemId: string }) {
  const { active, battle } = useGame((state) => state.assets.contracts);
  return active.map(
    (contract) =>
      contract.kind === "hunt" &&
      !contract.cleared &&
      contract.id !== battle?.contractId &&
      findPlace(contract.stationId)!.systemId === systemId && (
        <MarkerButton
          key={contract.id}
          selection={{ kind: "site", id: contract.id }}
          icon="site"
          name={`${THREATS[contract.threat - 1]!.name} threat`}
          radius={0}
          priority={1}
          position={() => (frame.indoors ? null : contract.site)}
        />
      ),
  );
}

function PlaceMarker({ place }: { place: Place }) {
  return (
    <MarkerButton
      selection={{ kind: "place", id: place.id }}
      icon={place.kind}
      name={place.name}
      radius={place.radius}
      priority={PRIORITY[place.kind]}
      position={() => (frame.indoors ? null : place.position)}
    />
  );
}

function ShipMarker({ ship }: { ship: Ship }) {
  return (
    <MarkerButton
      selection={{ kind: "ship", id: ship.id }}
      icon="ship"
      name={ship.name}
      radius={5}
      priority={1}
      position={() => {
        const { systemId, position } = sampleFlight(ship.flight, frame.now);
        return systemId === frame.own.systemId && !frame.stowed.has(ship.id) ? position : null;
      }}
    />
  );
}

interface MarkerButtonProps extends Pick<Marker, "position" | "radius" | "priority"> {
  selection: Selection;
  icon: string;
  name: string;
}

function MarkerButton({ selection: { kind, id }, icon, name, radius, priority, position }: MarkerButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  const range = useRef<HTMLSpanElement>(null);
  const selected = useUi(({ selection }) => selection?.kind === kind && selection.id === id);

  useEffect(() => {
    const marker: Marker = {
      element: button.current!,
      range: range.current!,
      position,
      radius,
      priority: selected ? 0 : priority,
    };
    markers.add(marker);
    return () => void markers.delete(marker);
  }, [position, radius, priority, selected]);

  return (
    <button ref={button} type="button" className="marker" aria-pressed={selected} onClick={() => select({ kind, id })}>
      <i className={`icon icon-${icon}`} />
      <span className="marker-text">
        {name}
        <span ref={range} className="muted" />
      </span>
    </button>
  );
}

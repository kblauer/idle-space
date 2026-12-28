import {
  DESTINATIONS,
  distance,
  findDestination,
  hasArrived,
  parkingSpot,
  positionAt,
  progressAt,
  STARTER_SHIP_SPEED,
  tripDurationMs,
} from "@idle/shared";
import { useEffect, useState } from "react";
import { setCourse } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";

/** Re-renders a few times per second so that timers count down. */
function useServerNow(): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function formatDuration(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function describe(ship: Ship, now: number): string {
  const name = findDestination(ship.destinationId)?.name ?? "deep space";
  return hasArrived(ship, now) ? `Docked at ${name}` : `En route to ${name}`;
}

export function Hud() {
  const { status, playerId, ships } = useGame();
  const now = useServerNow();
  const own = playerId ? ships[playerId] : undefined;
  const others = Object.values(ships).filter((ship) => ship.id !== playerId);

  if (status === "replaced") {
    return (
      <div className="overlay" role="alert">
        <p>Your ship is now controlled from another tab or device.</p>
        <button type="button" onClick={() => location.reload()}>
          Take control here
        </button>
      </div>
    );
  }

  return (
    <div className="hud">
      <section className="panel pilots" aria-label="Pilots">
        <strong data-testid="own-name">{own?.name ?? "…"}</strong>
        <span className="muted" role="status">
          {status === "online" ? `${others.length + 1} online` : "Connecting…"}
        </span>
        <ul>
          {others.slice(0, 5).map((ship) => (
            <li key={ship.id}>
              {ship.name} <span className="muted">{describe(ship, now)}</span>
            </li>
          ))}
        </ul>
      </section>

      {own && (
        <section className="panel navigation" aria-label="Navigation">
          <div className="trip">
            <span data-testid="own-trip">{describe(own, now)}</span>
            {!hasArrived(own, now) && <span className="muted">{formatDuration(own.arriveAt - now)}</span>}
          </div>
          <progress value={progressAt(own, now)} aria-label="Trip progress" />
          <div className="destinations">
            {DESTINATIONS.map((destination) => {
              const spot = parkingSpot(destination, own.id);
              const here = positionAt(own, now);
              const selected = destination.id === own.destinationId;
              return (
                <button
                  key={destination.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={selected || status !== "online"}
                  onClick={() => setCourse(destination.id)}
                >
                  {destination.name}
                  <span className="muted">
                    {selected
                      ? "Selected"
                      : `${Math.round(distance(here, spot))} u · ${formatDuration(tripDurationMs(here, spot, STARTER_SHIP_SPEED))}`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

import { dockedAt, isDriveEngaged, length, sampleFlight } from "@idle/shared";
import { useEffect, useState } from "react";
import { orders } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";
import { describeFlight, formatDuration, formatSpeed } from "./format";
import { canSteer, leaveHelm, listenToKeys, takeHelm } from "./helm";
import { HelmControls } from "./HelmControls";
import { MapView } from "./MapView";
import { Markers } from "./Markers";
import { SettingsDialog } from "./SettingsDialog";
import { select, setMapOpen, setSettingsOpen, useUi } from "./state";
import { TargetPanel } from "./TargetPanel";

/** Re-renders often enough for smooth timers and loading bars. */
function useServerNow(): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function Hud() {
  const status = useGame((state) => state.status);
  if (status !== "replaced") {
    return (
      <>
        <Markers />
        <Panels online={status === "online"} />
      </>
    );
  }
  return (
    <div className="overlay" role="alert">
      <p>Your ship is now controlled from another tab or device.</p>
      <button type="button" onClick={() => location.reload()}>
        Take control here
      </button>
    </div>
  );
}

function Panels({ online }: { online: boolean }) {
  const { playerId, ships } = useGame();
  const mapOpen = useUi((state) => state.mapOpen);
  const settingsOpen = useUi((state) => state.settingsOpen);
  const helm = useUi((state) => state.helm);
  const now = useServerNow();
  const own = playerId ? ships[playerId] : undefined;
  const others = Object.values(ships).filter((ship) => ship.id !== playerId);
  useEffect(listenToKeys, []);

  return (
    <>
      <div className="hud">
        <div className="hud-top">
          <section className="panel pilots" aria-label="Pilots">
            <strong data-testid="own-name">{own?.name ?? "…"}</strong>
            <span className="muted" role="status">
              {online ? `${others.length + 1} online` : "Connecting…"}
            </span>
            <ul>
              {others.slice(0, 5).map((ship) => (
                <li key={ship.id}>
                  <button type="button" onClick={() => select({ kind: "ship", id: ship.id })}>
                    {ship.name} <span className="muted">{describeFlight(ship.flight, now)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <div className="menu">
            <button type="button" disabled={!own} onClick={() => setMapOpen(true)}>
              Map
            </button>
            <button type="button" onClick={() => setSettingsOpen(true)}>
              Settings
            </button>
          </div>
        </div>
        {own && (
          <div className="hud-bottom">
            {helm && online && <HelmControls />}
            {!mapOpen && <TargetPanel own={own} now={now} />}
            <FlightPanel own={own} now={now} online={online} />
          </div>
        )}
      </div>
      {own && mapOpen && <MapView own={own} now={now} />}
      {settingsOpen && <SettingsDialog />}
    </>
  );
}

function FlightPanel({ own, now, online }: { own: Ship; now: number; online: boolean }) {
  const helm = useUi((state) => state.helm);
  const { leg, velocity, progress, arrived } = sampleFlight(own.flight, now);
  const travelling = !arrived && leg.mode !== "helm";
  const spooling = travelling && leg.mode.startsWith("spool");
  const engaged = isDriveEngaged(own.flight, now);
  const { departAt } = own.flight.legs[0]!;
  const { arriveAt } = own.flight.legs.at(-1)!;

  let phase = formatSpeed(length(velocity));
  if (spooling) phase = leg.mode === "spoolWarp" ? "Spooling warp drive" : "Spooling FTL drive";
  else if (engaged) phase = `${leg.mode === "ftl" ? "FTL" : "Warp"} · ${phase}`;

  return (
    <section className="panel" aria-label="Flight">
      <div className="trip">
        <span data-testid="own-trip">{describeFlight(own.flight, now)}</span>
        <span className="muted">
          {phase}
          {travelling && ` · ${formatDuration((spooling ? leg.arriveAt : arriveAt) - now)}`}
        </span>
      </div>
      {spooling && <progress className="spool" value={progress} aria-label={phase} />}
      {travelling && !spooling && (
        <progress value={(now - departAt) / (arriveAt - departAt)} aria-label="Trip progress" />
      )}
      {!engaged && (
        <div className="actions">
          {dockedAt(own.flight, now) && (
            <button type="button" disabled={!online} onClick={orders.undock}>
              Undock
            </button>
          )}
          {travelling && (
            <button type="button" disabled={!online} onClick={orders.stop}>
              Cancel
            </button>
          )}
          {helm && (
            <button
              type="button"
              onClick={() => {
                leaveHelm();
                orders.stop();
              }}
            >
              Release helm
            </button>
          )}
          {!helm && canSteer(own, now) && (
            <button type="button" disabled={!online} onClick={takeHelm}>
              Take the helm
            </button>
          )}
        </div>
      )}
    </section>
  );
}

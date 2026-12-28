import {
  cargoAt,
  dockedAt,
  isDriveEngaged,
  isMining,
  length,
  miningCycles,
  type MiningJob,
  sampleFlight,
  statsOf,
  unitsIn,
} from "@idle/shared";
import { useEffect, useState } from "react";
import { orders } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";
import { AccountWindow, ChooseName, SignIn } from "./Account";
import { CargoWindow, SellWindow } from "./CargoWindows";
import { describeShip, formatDuration, formatSpeed } from "./format";
import { FactoryView } from "./FactoryView";
import { canSteer, leaveHelm, listenToKeys, takeHelm } from "./helm";
import { HelmControls } from "./HelmControls";
import { MapView } from "./MapView";
import { Markers } from "./Markers";
import { Menu } from "./Menu";
import { RockHint } from "./RockHint";
import { SettingsDialog } from "./SettingsDialog";
import { ShipView } from "./ShipView";
import { select, useUi } from "./state";
import { StationWindow } from "./StationWindow";
import { TargetPanel } from "./TargetPanel";
import { Window } from "./Window";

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
  switch (status) {
    case "signedOut":
      return <SignIn />;
    case "unnamed":
      return <ChooseName />;
    case "replaced":
      return (
        <div className="overlay" role="alert">
          <p>Your ship is now controlled from another tab or device.</p>
          <button type="button" onClick={() => location.reload()}>
            Take control here
          </button>
        </div>
      );
    default:
      return (
        <>
          <Markers />
          <RockHint />
          <Panels online={status === "online"} />
        </>
      );
  }
}

function Panels({ online }: { online: boolean }) {
  const { playerId, ships, assets } = useGame();
  const open = useUi((state) => state.open);
  const helm = useUi((state) => state.helm);
  const factory = useUi((state) => state.factory);
  const now = useServerNow();
  const own = playerId ? ships[playerId] : undefined;
  useEffect(listenToKeys, []);

  // Nothing here works before the first connection.
  if (!own) {
    return (
      <p className="connecting" role="status">
        Connecting…
      </p>
    );
  }
  const cargo = cargoAt(assets, now);
  const station = dockedAt(own.flight, now);
  return (
    <>
      <div className="hud">
        <Menu
          name={own.name}
          credits={assets.credits}
          pilotsOnline={online ? Object.keys(ships).length : null}
          docked={!!station}
        />
        <div className="hud-main">
          {open === "cargo" && <CargoWindow cargo={cargo} hold={statsOf(assets.fitting).hold} />}
          {open === "sell" && <SellWindow cargo={cargo} station={station} online={online} />}
          {open === "station" && <StationWindow cargo={cargo} docked={station} now={now} online={online} />}
          {open === "pilots" && <PilotsWindow now={now} />}
          {open === "settings" && <SettingsDialog />}
          {open === "account" && <AccountWindow name={own.name} />}
          <div className="hud-bottom">
            {helm && online && <HelmControls />}
            {open !== "map" && <TargetPanel own={own} now={now} />}
            <FlightPanel own={own} now={now} online={online} />
          </div>
        </div>
      </div>
      {open === "map" && <MapView own={own} now={now} />}
      {open === "ship" && <ShipView docked={station} now={now} online={online} />}
      {factory && (
        <FactoryView
          key={`${factory.stationId}:${factory.index}`}
          {...factory}
          docked={station}
          now={now}
          online={online}
        />
      )}
    </>
  );
}

function PilotsWindow({ now }: { now: number }) {
  const { playerId, ships } = useGame();
  const others = Object.values(ships).filter((ship) => ship.id !== playerId);
  return (
    <Window title="Pilots">
      {others.length === 0 && <p className="muted">No other pilots are online.</p>}
      <ul className="pilots">
        {others.map((ship) => (
          <li key={ship.id}>
            <button type="button" onClick={() => select({ kind: "ship", id: ship.id })}>
              {ship.name} <span className="muted">{describeShip(ship, now)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Window>
  );
}

/** How far the current unit is, and how full the hold. */
function MiningProgress({ job, now }: { job: MiningJob; now: number }) {
  const assets = useGame((state) => state.assets);
  return (
    <>
      <span className="muted">
        Hold {unitsIn(cargoAt(assets, now))} / {statsOf(assets.fitting).hold} · full in {formatDuration(job.endAt - now)}
      </span>
      <progress className="spool" value={miningCycles(job, now) % 1} aria-label="Mining cycle" />
    </>
  );
}

function FlightPanel({ own, now, online }: { own: Ship; now: number; online: boolean }) {
  const helm = useUi((state) => state.helm);
  const { leg, velocity, progress, arrived } = sampleFlight(own.flight, now);
  const travelling = !arrived && leg.mode !== "helm";
  const spooling = travelling && leg.mode.startsWith("spool");
  const engaged = isDriveEngaged(own.flight, now);
  const mining = isMining(own.mining, now) ? own.mining : null;
  const { departAt } = own.flight.legs[0]!;
  const { arriveAt } = own.flight.legs.at(-1)!;

  let phase = formatSpeed(length(velocity));
  if (spooling) phase = leg.mode === "spoolWarp" ? "Spooling warp drive" : "Spooling FTL drive";
  else if (engaged) phase = `${leg.mode === "ftl" ? "FTL" : "Warp"} · ${phase}`;

  return (
    <section className="panel" aria-label="Flight">
      <div className="trip">
        <span data-testid="own-trip">{describeShip(own, now)}</span>
        <span className="muted">
          {phase}
          {travelling && ` · ${formatDuration((spooling ? leg.arriveAt : arriveAt) - now)}`}
        </span>
      </div>
      {mining && <MiningProgress job={mining} now={now} />}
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
          {mining && (
            <button type="button" disabled={!online} onClick={orders.stop}>
              Stop mining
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

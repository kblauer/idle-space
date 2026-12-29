import {
  cargoAt,
  dockedAt,
  findRock,
  freightIn,
  isDriveEngaged,
  isFighting,
  isMining,
  isOpenEnded,
  length,
  MINERALS,
  miningCycles,
  type MiningJob,
  pendingLaunch,
  sampleFlight,
  statsOf,
  unitsIn,
} from "@idle/shared";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { orders } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";
import { AccountWindow, ChooseName, SignIn } from "./Account";
import { BattlePanel, EnemyMarkers } from "./BattlePanel";
import { CargoWindow, SellWindow } from "./CargoWindows";
import { ContractsWindow } from "./ContractsWindow";
import { describeShip, formatDuration, formatSpeed } from "./format";
import { DebugWindow } from "./DebugWindow";
import { FactoryView } from "./FactoryView";
import { canSteer, leaveHelm, listenToKeys, takeHelm } from "./helm";
import { HelmControls } from "./HelmControls";
import { Button } from "./kit/Button";
import { Actions, Meter, Panel } from "./kit/display";
import { Window } from "./kit/Window";
import { MapView } from "./MapView";
import { Markers } from "./Markers";
import { Menu } from "./Menu";
import { RockHint } from "./RockHint";
import { SettingsDialog } from "./SettingsDialog";
import { ShipView } from "./ShipView";
import { select, useUi } from "./state";
import { StationWindow } from "./StationWindow";
import { TargetPanel } from "./TargetPanel";
import { closeWindow, useWindows, WINDOW_IDS, type WindowId } from "./windows";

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
          <Button onClick={() => location.reload()}>
            Take control here
          </Button>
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
  const { playerId, ships, assets, account } = useGame();
  const open = useWindows((state) => state.open);
  const helm = useUi((state) => state.helm);
  const factory = useUi((state) => state.factory);
  const now = useServerNow();
  const own = playerId ? ships[playerId] : undefined;
  const mayDebug = !!account?.debug;
  useEffect(listenToKeys, []);
  useEffect(() => {
    // It may have been open when the pilot could still use it.
    if (account && !mayDebug) closeWindow("debug");
  }, [account, mayDebug]);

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
  const windows: Record<WindowId, () => ReactNode> = {
    map: () => <MapView own={own} now={now} />,
    cargo: () => (
      <CargoWindow cargo={cargo} hold={statsOf(assets).hold} own={own} now={now} online={online} />
    ),
    sell: () => <SellWindow cargo={cargo} station={station} online={online} />,
    station: () => <StationWindow cargo={cargo} docked={station} now={now} online={online} />,
    contracts: () => <ContractsWindow own={own} docked={station} now={now} online={online} />,
    ship: () => <ShipView cargo={cargo} docked={station} now={now} online={online} />,
    pilots: () => <PilotsWindow now={now} />,
    settings: () => <SettingsDialog />,
    account: () => <AccountWindow name={own.name} />,
    debug: () => mayDebug && <DebugWindow own={own} docked={station} now={now} online={online} />,
  };
  return (
    <>
      {own.battle && <EnemyMarkers own={own} battle={own.battle} now={now} />}
      <div className="hud">
        <Menu
          name={own.name}
          credits={assets.credits}
          pilotsOnline={online ? Object.keys(ships).length : null}
          docked={!!station}
          mayDebug={mayDebug}
        />
        <div className="hud-main">
          <div className="hud-bottom">
            {helm && online && <HelmControls />}
            <TargetPanel own={own} now={now} />
            {own.battle && <BattlePanel own={own} battle={own.battle} now={now} online={online} />}
            <FlightPanel own={own} now={now} online={online} />
          </div>
        </div>
      </div>
      <div className="windows">
        {/* In a fixed order: `Window` decides which one is in front, and moving elements would reset their scrolling. */}
        {WINDOW_IDS.map((id) => open.includes(id) && <Fragment key={id}>{windows[id]()}</Fragment>)}
      </div>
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
    <Window id="pilots" title="Pilots" aside={others.length}>
      {others.length === 0 && <p className="muted">No other pilots are online.</p>}
      <ul className="pilots">
        {others.map((ship) => (
          <li key={ship.id}>
            <Button variant="quiet" wide onClick={() => select({ kind: "ship", id: ship.id })}>
              {ship.name} <span className="muted">{describeShip(ship, now)}</span>
            </Button>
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
        Hold {unitsIn(cargoAt(assets, now)) + freightIn(assets)} / {statsOf(assets).hold} · full in {formatDuration(job.endAt - now)}
      </span>
      <Meter tone="drive" value={miningCycles(job, now) % 1} label="Mining cycle" />
    </>
  );
}

function FlightPanel({ own, now, online }: { own: Ship; now: number; online: boolean }) {
  const helm = useUi((state) => state.helm);
  const { leg, velocity, progress, arrived } = sampleFlight(own.flight, now);
  const travelling = !arrived && !isOpenEnded(leg);
  const fighting = isFighting(own.battle, now);
  const spooling = travelling && leg.mode.startsWith("spool");
  const engaged = isDriveEngaged(own.flight, now);
  const mining = isMining(own.mining, now) ? own.mining : null;
  const launch = useGame((state) => pendingLaunch(state.assets, now));
  const launchRock = findRock(launch?.rockId);
  const { departAt } = own.flight.legs[0]!;
  const { arriveAt } = own.flight.legs.at(-1)!;

  let phase = formatSpeed(length(velocity));
  if (spooling) phase = leg.mode === "spoolWarp" ? "Spooling warp drive" : "Spooling FTL drive";
  else if (engaged) phase = `${leg.mode === "ftl" ? "FTL" : "Warp"} · ${phase}`;

  return (
    <Panel label="Flight">
      <div className="trip">
        <span data-testid="own-trip">
          {launchRock
            ? `Approaching ${MINERALS[launchRock.mineral].name} asteroid to fire a miner`
            : describeShip(own, now)}
        </span>
        <span className="muted">
          {phase}
          {travelling && ` · ${formatDuration((spooling ? leg.arriveAt : arriveAt) - now)}`}
        </span>
      </div>
      {mining && <MiningProgress job={mining} now={now} />}
      {spooling && <Meter tone="drive" value={progress} label={phase} />}
      {travelling && !spooling && (
        <Meter value={(now - departAt) / (arriveAt - departAt)} label="Trip progress" />
      )}
      {!engaged && (
        <Actions>
          {dockedAt(own.flight, now) && (
            <Button disabled={!online} onClick={orders.undock}>
              Undock
            </Button>
          )}
          {travelling && (
            <Button disabled={!online} onClick={orders.stop}>
              Cancel
            </Button>
          )}
          {fighting && (
            <Button variant="danger" disabled={!online} onClick={orders.stop}>
              Retreat
            </Button>
          )}
          {mining && (
            <Button disabled={!online} onClick={orders.stop}>
              Stop mining
            </Button>
          )}
          {helm && (
            <Button
              onClick={() => {
                leaveHelm();
                orders.stop();
              }}
            >
              Release helm
            </Button>
          )}
          {!helm && canSteer(own, now) && (
            <Button disabled={!online} onClick={takeHelm}>
              Take the helm
            </Button>
          )}
        </Actions>
      )}
    </Panel>
  );
}

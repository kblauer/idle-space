import {
  ABILITIES,
  ABILITY_IDS,
  type AbilityId,
  type Battle,
  battleAt,
  CHARGE_MS,
  type Contract,
  type Enemy,
  ENEMIES,
  payingStation,
  sampleFlight,
} from "@idle/shared";
import { useEffect, useRef } from "react";
import { orders } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";
import { enemyPosition } from "../scene/battle/maneuvers";
import { frame } from "../scene/frame";
import { type Marker, markers } from "../scene/markers";
import { useBindings } from "./bindings";
import { formatCredits, formatDuration } from "./format";
import { Button } from "./kit/Button";
import { classes } from "./kit/classes";
import { Actions, Meter, Panel } from "./kit/display";

/** The pilot's next target: the enemy after the one that all weapons fire at. */
export function focusNext(): void {
  const { ships, playerId } = useGame.getState();
  const battle = playerId ? ships[playerId]?.battle : null;
  if (!battle) return;
  const { alive, focus } = battleAt(battle, serverNow());
  if (alive.length === 0) return;
  const at = alive.findIndex(({ id }) => id === focus);
  orders.battle({ kind: "focus", enemy: alive[(at + 1) % alive.length]!.id });
}

interface BattlePanelProps {
  own: Ship;
  battle: Battle;
  now: number;
  online: boolean;
}

/** How the fight goes, and what the pilot can do about it. */
export function BattlePanel({ own, battle, now, online }: BattlePanelProps) {
  const contract = useGame(({ assets }) => assets.contracts.active.find(({ id }) => id === battle.contractId));
  const { fighter, waves, startAt } = battle;
  if (now < startAt) {
    // On the way there, the flight panel says enough.
    if (sampleFlight(own.flight, now).leg.mode !== "patrol") return null;
    return (
      <Panel label="Battle">
        <div className="trip">
          <span>The ship is being repaired</span>
          <span className="muted">Attack in {formatDuration(startAt - now)}</span>
        </div>
      </Panel>
    );
  }

  const state = battleAt(battle, now);
  if (state.result) return <Outcome result={state.result} contract={contract} online={online} />;
  const charging = state.alive.flatMap(({ chargedAt }) => chargedAt ?? []);
  const heavyIn = charging.length > 0 ? Math.min(...charging) - now : null;

  return (
    <Panel label="Battle" className={classes("battle", heavyIn !== null && "battle-alarm")}>
      <div className="trip">
        <span>
          Wave {Math.max(1, state.wave + 1)} of {waves.length}
        </span>
        <span className={heavyIn === null ? "muted" : "battle-warning"} role={heavyIn === null ? undefined : "alert"}>
          {heavyIn !== null
            ? `Heavy shot in ${(Math.max(0, heavyIn) / 1_000).toFixed(1)} s`
            : state.alive.length > 0
              ? `${state.alive.length} ${state.alive.length === 1 ? "enemy" : "enemies"}`
              : "More are coming"}
        </span>
      </div>
      <div className="battle-bars">
        {fighter.shield > 0 && <Bar name="Shield" tone="drive" value={state.shield} max={fighter.shield} />}
        <Bar name="Hull" value={state.integrity} max={fighter.integrity} />
      </div>
      <div className="abilities" role="group" aria-label="Abilities">
        {ABILITY_IDS.map((id) => (
          <AbilityButton
            key={id}
            id={id}
            active={now < state.activeUntil[id]}
            left={state.readyAt[id] - now}
            urged={id === "brace" && heavyIn !== null && heavyIn < CHARGE_MS / 2}
            online={online}
          />
        ))}
      </div>
    </Panel>
  );
}

function Bar({ name, value, max, tone }: { name: string; value: number; max: number; tone?: "drive" }) {
  return (
    <div>
      <span className="muted">
        {name} {Math.ceil(value)}
      </span>
      <Meter label={name} value={value} max={max} tone={tone} />
    </div>
  );
}

interface AbilityButtonProps {
  id: AbilityId;
  active: boolean;
  /** Until it can be used again, in ms. */
  left: number;
  /** Now is the best moment. */
  urged: boolean;
  online: boolean;
}

function AbilityButton({ id, active, left, urged, online }: AbilityButtonProps) {
  const key = useBindings((bindings) => bindings[id].find((binding) => binding)?.label);
  const { name, description, cooldownMs } = ABILITIES[id];
  const waiting = left > 0;
  return (
    <Button
      className={classes("ability", active && "ability-active", urged && !waiting && "ability-urged")}
      title={description}
      aria-label={waiting ? `${name}, ready in ${formatDuration(left)}` : name}
      disabled={!online || waiting}
      onClick={() => orders.battle({ kind: id })}
    >
      {name} {key && !waiting && <kbd className="key">{key}</kbd>}
      {waiting && <span className="muted">{Math.ceil(left / 1_000)}</span>}
      {waiting && <i className="ability-wait" style={{ width: `${(left / cooldownMs) * 100}%` }} />}
    </Button>
  );
}

interface OutcomeProps {
  result: "won" | "lost";
  contract?: Contract;
  online: boolean;
}

function Outcome({ result, contract, online }: OutcomeProps) {
  if (!contract) return null;
  const { id, name } = payingStation(contract);
  return (
    <Panel label="Battle">
      <div className="trip">
        <strong>{result === "won" ? "All enemies destroyed" : "The enemies drove you off"}</strong>
        <span className="muted">{result === "won" && formatCredits(contract.reward)}</span>
      </div>
      <p className="muted battle-text">
        {result === "won"
          ? `Return to ${name} to be paid.`
          : "Repairs take a minute. You can try again as often as you like, or come back with a better ship."}
      </p>
      <Actions>
        {result === "lost" && (
          <Button disabled={!online} onClick={() => orders.engage(contract.id)}>
            Try again
          </Button>
        )}
        <Button variant={result === "won" ? "primary" : undefined} disabled={!online} onClick={() => orders.setCourse(id)}>
          Return to {name}
        </Button>
      </Actions>
    </Panel>
  );
}

/** Frames around the enemies in the scene. Choosing one makes all weapons fire at it. */
export function EnemyMarkers({ own, battle, now }: { own: Ship; battle: Battle; now: number }) {
  if (now < battle.startAt) return null;
  const { result, alive, focus } = battleAt(battle, now);
  if (result) return null;
  return (
    <div className="markers">
      {alive.map((enemy) => (
        <EnemyMarker key={enemy.id} enemy={enemy} own={own} battle={battle} focused={enemy.id === focus} now={now} />
      ))}
    </div>
  );
}

interface EnemyMarkerProps {
  enemy: Enemy;
  own: Ship;
  battle: Battle;
  focused: boolean;
  now: number;
}

function EnemyMarker({ enemy, own, battle, focused, now }: EnemyMarkerProps) {
  const button = useRef<HTMLButtonElement>(null);
  const range = useRef<HTMLSpanElement>(null);
  const { id, type, health, chargedAt } = enemy;

  useEffect(() => {
    const marker: Marker = {
      element: button.current!,
      range: range.current!,
      position: () => {
        const current = battleAt(battle, frame.now).enemies[id];
        return current ? enemyPosition(current, own, battle) : null;
      },
      radius: 0,
      priority: focused ? -2 : -1,
    };
    markers.add(marker);
    return () => void markers.delete(marker);
  }, [id, own, battle, focused]);

  const { name, health: full } = ENEMIES[type];
  return (
    <button
      ref={button}
      type="button"
      className={classes("marker enemy-marker", chargedAt !== null && now < chargedAt && "enemy-charging")}
      aria-pressed={focused}
      aria-label={`Attack ${name}, ${Math.ceil((health / full) * 100)}% left`}
      onClick={() => orders.battle({ kind: "focus", enemy: focused ? null : id })}
    >
      <span className="enemy-health">
        <i style={{ width: `${(health / full) * 100}%` }} />
      </span>
      <span className="marker-text">
        {name}
        <span ref={range} className="muted" />
      </span>
    </button>
  );
}

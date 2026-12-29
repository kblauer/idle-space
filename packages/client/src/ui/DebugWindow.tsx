import {
  AU,
  DEBUG_AMOUNT,
  DEBUG_RANGE,
  type DebugOrder,
  distance,
  findPlace,
  findRock,
  findSystem,
  isMinerId,
  isModuleId,
  ITEM_IDS,
  type ItemId,
  ITEMS,
  KM,
  length,
  MINER_IDS,
  MINERAL_IDS,
  type Place,
  rockReach,
  isOpenEnded,
  sampleFlight,
  type Station,
  statsOf,
  SYSTEMS,
  type Vec3,
} from "@idle/shared";
import { useState } from "react";
import { orders } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";
import { describeShip, formatDistance, formatDuration, formatSpeed } from "./format";
import { leaveHelm } from "./helm";
import { Button, Segmented } from "./kit/Button";
import { Actions, Readout, Section } from "./kit/display";
import { Field, NumberInput, Select } from "./kit/fields";
import { Window } from "./kit/Window";
import { type Selection, useUi } from "./state";

interface DebugWindowProps {
  own: Ship;
  docked?: Station;
  now: number;
  online: boolean;
}

/** For testing. The server only follows orders of the accounts in its `DEBUG_EMAILS`. */
export function DebugWindow({ own, docked, now, online }: DebugWindowProps) {
  return (
    <Window id="debug" title="Debug">
      <Telemetry own={own} now={now} />
      <Teleport own={own} online={online} />
      <Credits online={online} />
      <Items docked={docked} online={online} />
    </Window>
  );
}

const inMetres = (value: number) => `${Math.round(value).toLocaleString("en")} m`;
const inDegrees = (radians: number) => `${((radians * 180) / Math.PI).toFixed(1)}°`;

function Telemetry({ own, now }: { own: Ship; now: number }) {
  const drive = statsOf(useGame((state) => state.assets));
  const { flight } = own;
  const { systemId, position, velocity, heading, leg, progress, arrived } = sampleFlight(flight, now);
  const system = findSystem(systemId)!;
  const nearest = system.places.reduce((a, b) =>
    distance(position, a.position) <= distance(position, b.position) ? a : b,
  );
  const last = flight.legs.at(-1)!;
  const end = sampleFlight(flight, last.arriveAt);
  const travelling = !arrived && !isOpenEnded(leg);
  return (
    <>
      <Section title="Position" aside={system.name}>
        <Readout
          rows={[
            ["X", inMetres(position.x)],
            ["Y", inMetres(position.y)],
            ["Z", inMetres(position.z)],
            ["From the star", formatDistance(length(position))],
            ["Nearest place", `${nearest.name}, ${formatDistance(distance(position, nearest.position))}`],
          ]}
        />
      </Section>
      <Section title="Flight statistics">
        <Readout
          rows={[
            ["Status", describeShip(own, now)],
            ["Speed", `${formatSpeed(length(velocity))} (engines up to ${formatSpeed(drive.speed)})`],
            ["Acceleration", `${drive.acceleration} m/s²`],
            ["FTL and warp speed", `${Math.round(drive.ftl * 100)}%`],
            ["Heading", `${inDegrees(Math.atan2(heading.x, heading.z))}, pitch ${inDegrees(Math.asin(heading.y))}`],
            ["Throttle", leg.mode === "helm" ? `${Math.round(leg.throttle * 100)}%` : "–"],
            ["Leg", `${leg.mode}, ${flight.legs.indexOf(leg) + 1} of ${flight.legs.length}`],
            ["Leg progress", travelling ? `${Math.round(progress * 100)}%` : "–"],
            ["Destination", findPlace(flight.destinationId)?.name ?? "–"],
            ["Arrival", travelling ? `in ${formatDuration(last.arriveAt - now)}` : "–"],
            [
              "Distance left",
              !travelling
                ? "–"
                : end.systemId === systemId
                  ? formatDistance(distance(position, end.position))
                  : "In another system",
            ],
          ]}
        />
      </Section>
    </>
  );
}

const UNITS = { m: 1, km: KM, AU } as const;
type Unit = keyof typeof UNITS;
const AXES = ["x", "y", "z"] as const;

function teleport(order: DebugOrder): void {
  // Otherwise the next helm order would come from before.
  leaveHelm();
  orders.debug(order);
}

function Teleport({ own, online }: { own: Ship; online: boolean }) {
  const selection = useUi((state) => state.selection);
  const [placeId, setPlaceId] = useState("haven");
  const [systemId, setSystemId] = useState(() => sampleFlight(own.flight, serverNow()).systemId);
  const [unit, setUnit] = useState<Unit>("km");
  const [point, setPoint] = useState<Record<keyof Vec3, string>>({ x: "0", y: "0", z: "0" });

  const position = Object.fromEntries(AXES.map((axis) => [axis, parseFloat(point[axis]) * UNITS[unit]])) as unknown as Vec3;
  const possible = AXES.every((axis) => Math.abs(position[axis]) <= DEBUG_RANGE);
  const show = (metres: Vec3, next: Unit) => {
    setUnit(next);
    setPoint(Object.fromEntries(AXES.map((axis) => [axis, `${metres[axis] / UNITS[next]}`])) as typeof point);
  };

  return (
    <Section title="Teleport">
      <div className="field-row">
        <Field label="Place">
          <Select value={placeId} onChange={({ target }) => setPlaceId(target.value)}>
            {SYSTEMS.map((system) => (
              <optgroup key={system.id} label={system.name}>
                {system.places.map(({ id, name, kind }: Place) => (
                  <option key={id} value={id}>
                    {name} ({kind})
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Button variant="primary" disabled={!online} onClick={() => teleport({ kind: "teleport", placeId })}>
          Go to place
        </Button>
      </div>
      <Button
        wide
        disabled={!online || !selection}
        onClick={() => {
          const order = selection && orderTo(selection);
          if (order) teleport(order);
        }}
      >
        Go to the selected target
      </Button>
      <div className="field-row">
        <Field label="System">
          <Select value={systemId} onChange={({ target }) => setSystemId(target.value)}>
            {SYSTEMS.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Segmented
          label="Unit"
          options={(Object.keys(UNITS) as Unit[]).map((id) => [id, id] as const)}
          value={unit}
          // The point stays the same.
          onChange={(next) => (possible ? show(position, next) : setUnit(next))}
        />
      </div>
      <div className="field-row">
        {AXES.map((axis) => (
          <Field key={axis} label={axis.toUpperCase()}>
            <NumberInput
              step="any"
              inputMode="text"
              value={point[axis]}
              onChange={({ target }) => setPoint({ ...point, [axis]: target.value })}
            />
          </Field>
        ))}
      </div>
      <Actions>
        <Button
          onClick={() => {
            const here = sampleFlight(own.flight, serverNow());
            setSystemId(here.systemId);
            show(here.position, unit);
          }}
        >
          Use current position
        </Button>
        <Button
          variant="primary"
          disabled={!online || !possible}
          onClick={() => teleport({ kind: "jump", systemId, position })}
        >
          Go to point
        </Button>
      </Actions>
    </Section>
  );
}

/** Next to a ship or a rock, because they are solid. */
function orderTo({ kind, id }: Selection): DebugOrder | null {
  if (kind === "place") return { kind: "teleport", placeId: id };
  const beside = (systemId: string, { x, y, z }: Vec3, gap: number): DebugOrder => ({
    kind: "jump",
    systemId,
    position: { x, y: y + gap, z },
  });
  if (kind === "rock") {
    const rock = findRock(id);
    return rock ? beside(rock.systemId, rock.position, rockReach(rock) + 200) : null;
  }
  const ship = useGame.getState().ships[id];
  if (!ship) return null;
  const { systemId, position } = sampleFlight(ship.flight, serverNow());
  return beside(systemId, position, 150);
}

/** Whole and positive, or 0 for anything else. */
const parseAmount = (text: string) => Math.min(DEBUG_AMOUNT, Math.max(0, Math.floor(Number(text)) || 0));

function Credits({ online }: { online: boolean }) {
  const [text, setText] = useState("10000");
  const amount = parseAmount(text);
  const give = (sign: 1 | -1) => orders.debug({ kind: "credits", amount: sign * amount });
  return (
    <Section title="Credits">
      <div className="field-row">
        <Field label="Credits">
          <NumberInput min={1} value={text} onChange={({ target }) => setText(target.value)} />
        </Field>
        <Button disabled={!online || !amount} onClick={() => give(1)}>
          Give credits
        </Button>
        <Button variant="danger" disabled={!online || !amount} onClick={() => give(-1)}>
          Take credits
        </Button>
      </div>
    </Section>
  );
}

const GROUPS: readonly (readonly [name: string, items: readonly ItemId[]])[] = [
  ["Minerals", MINERAL_IDS],
  ["Components", ITEM_IDS.filter((id) => ITEMS[id].recipe && !isMinerId(id) && !isModuleId(id))],
  ["Auto-miners", MINER_IDS],
  ["Ship modules", ITEM_IDS.filter(isModuleId)],
];
const STATIONS = SYSTEMS.flatMap(({ places }) => places.filter((place) => place.kind === "station"));

function Items({ docked, online }: { docked?: Station; online: boolean }) {
  const [item, setItem] = useState<ItemId>("ferrite");
  const [text, setText] = useState("10");
  /** The id of a station, or empty for the hold. */
  const [target, setTarget] = useState("");
  const amount = parseAmount(text);
  const give = (sign: 1 | -1) =>
    orders.debug({ kind: "item", item, amount: sign * amount, stationId: target || null });
  return (
    <Section title="Cargo and modules">
      <div className="field-row">
        <Field label="Item">
          <Select value={item} onChange={({ target }) => setItem(target.value as ItemId)}>
            {GROUPS.map(([name, items]) => (
              <optgroup key={name} label={name}>
                {items.map((id) => (
                  <option key={id} value={id}>
                    {ITEMS[id].name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Units">
          <NumberInput min={1} value={text} onChange={({ target }) => setText(target.value)} />
        </Field>
      </div>
      <Field label="Where">
        <Select value={target} onChange={({ target }) => setTarget(target.value)}>
          <option value="">Hold</option>
          {STATIONS.map(({ id, name }) => (
            <option key={id} value={id}>
              Storage at {name}
              {id === docked?.id && " (docked)"}
            </option>
          ))}
        </Select>
      </Field>
      <Actions>
        <Button disabled={!online || !amount} onClick={() => give(1)}>
          Give items
        </Button>
        <Button variant="danger" disabled={!online || !amount} onClick={() => give(-1)}>
          Take items
        </Button>
      </Actions>
      <p className="muted">
        The hold takes no more than it has room for. The Ship window installs modules from the storage where you are
        docked.
      </p>
    </Section>
  );
}

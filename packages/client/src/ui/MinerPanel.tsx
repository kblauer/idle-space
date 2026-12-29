import {
  AUTO_MINERS,
  deployedMiners,
  distance,
  findSystem,
  isDriveEngaged,
  MINER_LIMIT,
  type MinerId,
  MINERAL_IDS,
  type MineralId,
  minerRate,
  MINERALS,
  rocksByDistance,
  sampleFlight,
  type Station,
} from "@idle/shared";
import { useState } from "react";
import { orders } from "../net/connection";
import { type Ship, useGame } from "../net/store";
import { formatDistance, formatRate } from "./format";
import { leaveHelm } from "./helm";
import { ItemIcon } from "./ItemName";
import { Button } from "./kit/Button";
import { Section } from "./kit/display";
import { Field, Select } from "./kit/fields";

interface MinerPanelProps {
  miner: MinerId;
  own: Ship;
  now: number;
  online: boolean;
}

/** What a miner in the hold can do, and the choice of where to fire it. */
export function MinerPanel({ miner, own, now, online }: MinerPanelProps) {
  const [aiming, setAiming] = useState(false);
  const deployed = useGame((state) => deployedMiners(state.assets).length);
  const { name, efficiency } = AUTO_MINERS[miner];
  const { systemId } = sampleFlight(own.flight, now);
  return (
    <Section title={name} aside={`${deployed} / ${MINER_LIMIT} at work`}>
      <p className="muted">
        Mines {formatRate(minerRate(miner))} for a station, at {Math.round(efficiency * 100)}% of the speed of a basic
        mining laser. It goes on until you recall it.
      </p>
      {deployed >= MINER_LIMIT ? (
        <p>All your miners are at work. Recall one at its station first.</p>
      ) : aiming ? (
        // The asteroids of another system are different ones.
        <Aim key={systemId} miner={miner} own={own} now={now} online={online} onDone={() => setAiming(false)} />
      ) : (
        <Button variant="primary" wide disabled={!online} onClick={() => setAiming(true)}>
          Fire at an asteroid
        </Button>
      )}
    </Section>
  );
}

/** There are hundreds in every belt. */
const LISTED = 25;

function Aim({ miner, own, now, online, onDone }: MinerPanelProps & { onDone(): void }) {
  const here = sampleFlight(own.flight, now);
  const stations = findSystem(here.systemId)!.places.filter((place): place is Station => place.kind === "station");
  // Sorted once, so that nothing moves away under a finger while the ship flies.
  const [rocks] = useState(() => rocksByDistance(here.systemId, here.position));
  const [mineral, setMineral] = useState<MineralId | "">("");
  const [stationId, setStationId] = useState(stations[0]?.id ?? "");
  const engaged = isDriveEngaged(own.flight, now);
  const listed = rocks.filter((rock) => !mineral || rock.mineral === mineral).slice(0, LISTED);

  return (
    <>
      <div className="field-row">
        <Field label="Deliver to">
          <Select value={stationId} onChange={({ target }) => setStationId(target.value)}>
            {stations.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Mineral">
          <Select value={mineral} onChange={({ target }) => setMineral(target.value as MineralId | "")}>
            <option value="">All</option>
            {MINERAL_IDS.map((id) => (
              <option key={id} value={id}>
                {MINERALS[id].name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <p className="muted">
        {engaged
          ? "The drive is engaged. Wait for the arrival."
          : "Pick an asteroid. The autopilot flies there if it is out of range, and then the miner is fired."}
      </p>
      <ul className="rocks" aria-label="Asteroids, the closest first">
        {listed.map(({ id, mineral, position }) => (
          <li key={id}>
            <Button
              variant="quiet"
              wide
              disabled={!online || engaged || !stationId}
              onClick={() => {
                leaveHelm();
                orders.fireMiner({ miner, rockId: id, stationId });
                onDone();
              }}
            >
              <ItemIcon id={mineral} />
              {MINERALS[mineral].name}
              <span className="muted">{formatDistance(distance(position, here.position))}</span>
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

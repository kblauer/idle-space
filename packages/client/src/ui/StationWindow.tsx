import {
  AUTO_MINERS,
  type Cargo,
  FACTORY_LIMITS,
  factoryPrice,
  findPlace,
  findRock,
  flowWith,
  holdingsOf,
  isMachine,
  ITEM_IDS,
  type ItemId,
  minerIncome,
  minerRate,
  MINERALS,
  type Station,
  statsOf,
  storageAt,
  unitsIn,
  valueOf,
  wholeUnits,
} from "@idle/shared";
import { useState } from "react";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { formatCredits, formatRate } from "./format";
import { ItemName } from "./ItemName";
import { useUi } from "./state";
import { Button, Segmented } from "./kit/Button";
import { Actions, Section, Table } from "./kit/display";
import { Select } from "./kit/fields";
import { Window } from "./kit/Window";

interface StationWindowProps {
  /** In the hold. */
  cargo: Cargo;
  docked?: Station;
  now: number;
  online: boolean;
}

/** The pilot's storage and factories. Those at other stations can only be looked at. */
export function StationWindow({ cargo, docked, now, online }: StationWindowProps) {
  const assets = useGame((state) => state.assets);
  const [chosen, setChosen] = useState<string | null>(null);
  const known = Object.keys(assets.stations).filter((id) => id !== docked?.id);
  const options = docked ? [docked.id, ...known] : known;
  const station = findPlace(chosen && options.includes(chosen) ? chosen : options[0]);

  return (
    <Window id="station" title="Station" aside={station?.kind === "station" && station.name}>
      {station?.kind !== "station" ? (
        <p className="muted">Dock at a station to use its storage and to build factories.</p>
      ) : (
        <>
          {options.length > 1 && (
            <Select aria-label="Station" value={station.id} onChange={({ target }) => setChosen(target.value)}>
              {options.map((id) => (
                <option key={id} value={id}>
                  {findPlace(id)!.name}
                </option>
              ))}
            </Select>
          )}
          {station !== docked && <p className="muted">Dock here to change anything.</p>}
          <Factories station={station} here={station === docked && online} />
          <Miners station={station} here={station === docked && online} now={now} />
          <Storage station={station} here={station === docked && online} cargo={cargo} now={now} />
        </>
      )}
    </Window>
  );
}

/** `here` is whether orders are possible. */
function Factories({ station, here }: { station: Station; here: boolean }) {
  const assets = useGame((state) => state.assets);
  const { factories } = holdingsOf(assets, station.id);
  const limit = FACTORY_LIMITS[station.size];
  const price = factoryPrice(factories.length);
  return (
    <Section title="Factories" aside={`${factories.length} / ${limit}`}>
      {factories.map(({ layout, off }, index) => {
        const machines = layout.filter(({ kind }) => isMachine(kind)).length;
        return (
          <div key={index} className="station-row">
            <span>
              Factory {index + 1}{" "}
              <span className="muted">
                {machines} {machines === 1 ? "machine" : "machines"}
                {off && " · Off"}
              </span>
            </span>
            <span className="station-buttons">
              <Button
                aria-label={`Factory ${index + 1} on`}
                title={off ? "Switch it on" : "Switch it off. It keeps its machines"}
                pressed={!off}
                disabled={!here}
                onClick={() => orders.switchFactory({ factory: index, on: !!off })}
              >
                {off ? "Off" : "On"}
              </Button>
              <Button onClick={() => useUi.setState({ factory: { stationId: station.id, index } })}>
                {here ? "Design" : "View"} factory {index + 1}
              </Button>
            </span>
          </div>
        );
      })}
      {factories.length < limit ? (
        <Button
          variant="primary"
          wide
          disabled={!here || assets.credits < price}
          onClick={orders.buyFactory}
        >
          Buy factory for {formatCredits(price)}
        </Button>
      ) : (
        <p className="muted">There is no room for more factories here.</p>
      )}
    </Section>
  );
}

/** Those that supply this station. */
function Miners({ station, here, now }: { station: Station; here: boolean; now: number }) {
  const { miners = [] } = holdingsOf(
    useGame((state) => state.assets),
    station.id,
  );
  if (miners.length === 0) return null;
  return (
    <Section title="Auto-miners" aside={miners.length}>
      {miners.map(({ id, miner, rockId, startAt }) => {
        const rock = findRock(rockId);
        return (
          <div key={id} className="station-row">
            <span>
              {AUTO_MINERS[miner].name}{" "}
              <span className="muted">
                {rock && MINERALS[rock.mineral].name} ·{" "}
                {now < startAt ? "On its way" : formatRate(minerRate(miner))}
              </span>
            </span>
            <Button
              title="Bring it back into the storage"
              disabled={!here}
              onClick={() => orders.recallMiner(id)}
            >
              Recall
            </Button>
          </div>
        );
      })}
    </Section>
  );
}

const AMOUNTS = [
  [1, 1],
  [10, 10],
  [Infinity, "All"],
] as const;

function Storage({ station, here, cargo, now }: { station: Station; here: boolean; cargo: Cargo; now: number }) {
  const assets = useGame((state) => state.assets);
  const [amount, setAmount] = useState<number>(Infinity);
  const holdings = holdingsOf(assets, station.id);
  const exact = storageAt(holdings, now);
  const { net } = flowWith(holdings.factories, exact, minerIncome(holdings.miners ?? [], now));
  const storage = wholeUnits(exact);
  const aboard = here ? cargo : {};
  const room = statsOf(assets).hold - unitsIn(cargo);
  const items = ITEM_IDS.filter((id) => exact[id] || aboard[id] || net[id]);

  const move = (id: ItemId, available: number | undefined, order: (cargo: Cargo) => void, limit = Infinity) => {
    const units = Math.min(amount, available ?? 0, limit);
    return { disabled: !here || units <= 0, onClick: () => order({ [id]: units }) };
  };

  return (
    <Section title="Storage">
      {items.length === 0 ? (
        <p className="muted">Nothing is stored here. Factories take their materials from this storage.</p>
      ) : (
        <>
          <Actions>
            <Segmented label="Units to move" options={AMOUNTS} value={amount} onChange={setAmount} />
            <Button disabled={!here || unitsIn(cargo) === 0} onClick={() => orders.store(cargo)}>
              Store all cargo
            </Button>
          </Actions>
          <Table columns={["Item", "Stored", "Hold", ""]}>
              {items.map((id) => (
                <tr key={id}>
                  <td>
                    <ItemName id={id} />
                    {!!net[id] && (
                      <span className="muted rate">
                        {net[id] > 0 && "+"}
                        {formatRate(net[id])}
                      </span>
                    )}
                  </td>
                  <td>
                    {storage[id] ?? 0}
                    <Unfinished units={(exact[id] ?? 0) - (storage[id] ?? 0)} />
                  </td>
                  <td>{aboard[id] ?? 0}</td>
                  <td className="storage-actions">
                    <Button {...move(id, aboard[id], orders.store)}>
                      Store
                    </Button>
                    <Button {...move(id, storage[id], orders.load, room)}>
                      Load
                    </Button>
                    <Button
                      title={`Sell for ${formatCredits(valueOf({ [id]: 1 }))} each`}
                      {...move(id, storage[id], orders.sellStored)}
                    >
                      Sell
                    </Button>
                  </td>
                </tr>
              ))}
          </Table>
        </>
      )}
    </Section>
  );
}

/** How far the next unit is. */
function Unfinished({ units }: { units: number }) {
  const percent = Math.floor(units * 100);
  return percent > 0 ? <span className="muted rate">+ {percent}%</span> : null;
}

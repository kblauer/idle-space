import {
  type Cargo,
  FACTORY_LIMITS,
  factoryPrice,
  findPlace,
  flowWith,
  holdingsOf,
  isMachine,
  ITEM_IDS,
  type ItemId,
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
import { Window } from "./Window";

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
    <Window title="Station">
      {station?.kind !== "station" ? (
        <p className="muted">Dock at a station to use its storage and to build factories.</p>
      ) : (
        <>
          {options.length > 1 ? (
            <select aria-label="Station" value={station.id} onChange={({ target }) => setChosen(target.value)}>
              {options.map((id) => (
                <option key={id} value={id}>
                  {findPlace(id)!.name}
                </option>
              ))}
            </select>
          ) : (
            <p>{station.name}</p>
          )}
          {station !== docked && <p className="muted">Dock here to change anything.</p>}
          <Factories station={station} here={station === docked && online} />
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
    <section aria-label="Factories">
      <h2>
        Factories{" "}
        <span className="muted">
          {factories.length} / {limit}
        </span>
      </h2>
      {factories.map(({ layout }, index) => {
        const machines = layout.filter(({ kind }) => isMachine(kind)).length;
        return (
          <div key={index} className="station-row">
            <span>
              Factory {index + 1}{" "}
              <span className="muted">
                {machines} {machines === 1 ? "machine" : "machines"}
              </span>
            </span>
            <button type="button" onClick={() => useUi.setState({ factory: { stationId: station.id, index } })}>
              {here ? "Design" : "View"} factory {index + 1}
            </button>
          </div>
        );
      })}
      {factories.length < limit ? (
        <button
          type="button"
          className="primary wide"
          disabled={!here || assets.credits < price}
          onClick={orders.buyFactory}
        >
          Buy factory for {formatCredits(price)}
        </button>
      ) : (
        <p className="muted">There is no room for more factories here.</p>
      )}
    </section>
  );
}

const AMOUNTS = [1, 10, Infinity];

function Storage({ station, here, cargo, now }: { station: Station; here: boolean; cargo: Cargo; now: number }) {
  const assets = useGame((state) => state.assets);
  const [amount, setAmount] = useState(Infinity);
  const holdings = holdingsOf(assets, station.id);
  const exact = storageAt(holdings, now);
  const { net } = flowWith(holdings.factories, exact);
  const storage = wholeUnits(exact);
  const aboard = here ? cargo : {};
  const room = statsOf(assets.fitting).hold - unitsIn(cargo);
  const items = ITEM_IDS.filter((id) => exact[id] || aboard[id] || net[id]);

  const move = (id: ItemId, available: number | undefined, order: (cargo: Cargo) => void, limit = Infinity) => {
    const units = Math.min(amount, available ?? 0, limit);
    return { disabled: !here || units <= 0, onClick: () => order({ [id]: units }) };
  };

  return (
    <section aria-label="Storage">
      <h2>Storage</h2>
      {items.length === 0 ? (
        <p className="muted">Nothing is stored here. Factories take their materials from this storage.</p>
      ) : (
        <>
          <div className="actions" role="group" aria-label="Units to move">
            {AMOUNTS.map((units) => (
              <button key={units} type="button" aria-pressed={amount === units} onClick={() => setAmount(units)}>
                {units === Infinity ? "All" : units}
              </button>
            ))}
            <button type="button" disabled={!here || unitsIn(cargo) === 0} onClick={() => orders.store(cargo)}>
              Store all cargo
            </button>
          </div>
          <table className="storage">
            <thead>
              <tr>
                <th>Item</th>
                <th>Stored</th>
                <th>Hold</th>
                <th />
              </tr>
            </thead>
            <tbody>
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
                    <button type="button" {...move(id, aboard[id], orders.store)}>
                      Store
                    </button>
                    <button type="button" {...move(id, storage[id], orders.load, room)}>
                      Load
                    </button>
                    <button
                      type="button"
                      title={`Sell for ${formatCredits(valueOf({ [id]: 1 }))} each`}
                      {...move(id, storage[id], orders.sellStored)}
                    >
                      Sell
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/** How far the next unit is. */
function Unfinished({ units }: { units: number }) {
  const percent = Math.floor(units * 100);
  return percent > 0 ? <span className="muted rate">+ {percent}%</span> : null;
}

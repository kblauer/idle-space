import {
  type Cargo,
  HOLD_SIZE,
  MINERAL_IDS,
  type MineralId,
  MINERALS,
  type Station,
  unitsIn,
  valueOf,
} from "@idle/shared";
import { useState } from "react";
import { orders } from "../net/connection";
import { formatCredits } from "./format";
import { Window } from "./Window";

const contentsOf = (cargo: Cargo) => MINERAL_IDS.filter((id) => cargo[id]).map((id) => ({ id, units: cargo[id]! }));

function Mineral({ id }: { id: MineralId }) {
  return (
    <span className="mineral">
      <i className="icon icon-asteroids" style={{ color: MINERALS[id].color }} />
      {MINERALS[id].name}
    </span>
  );
}

export function CargoWindow({ cargo }: { cargo: Cargo }) {
  const used = unitsIn(cargo);
  return (
    <Window title="Cargo">
      <p>
        <span data-testid="hold">
          {used} / {HOLD_SIZE}
        </span>{" "}
        units{used >= HOLD_SIZE && " · hold full"}
      </p>
      <progress value={used} max={HOLD_SIZE} aria-label="Hold" />
      {used === 0 ? (
        <p className="muted">The hold is empty. Fly to an asteroid belt and choose an asteroid to mine it.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Mineral</th>
              <th>Units</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {contentsOf(cargo).map(({ id, units }) => (
              <tr key={id}>
                <td>
                  <Mineral id={id} />
                </td>
                <td>{units}</td>
                <td>{formatCredits(valueOf({ [id]: units }))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Window>
  );
}

/** Everything is selected at first. */
export function SellWindow({ cargo, station, online }: { cargo: Cargo; station?: Station; online: boolean }) {
  /** Units to keep aboard. */
  const [kept, setKept] = useState<Cargo>({});
  const contents = contentsOf(cargo);
  const sold: Cargo = {};
  for (const { id, units } of contents) sold[id] = Math.max(0, units - (kept[id] ?? 0));
  const sell = (id: MineralId, units: number) => setKept({ ...kept, [id]: cargo[id]! - units });

  return (
    <Window title="Sell">
      {!station ? (
        <p className="muted">Dock at a station to sell your cargo.</p>
      ) : contents.length === 0 ? (
        <p className="muted">The hold is empty. {station.name} buys all minerals.</p>
      ) : (
        <>
          <p className="muted">Choose what to sell to {station.name}.</p>
          <table>
            <thead>
              <tr>
                <th>Mineral</th>
                <th>Per unit</th>
                <th>Units</th>
              </tr>
            </thead>
            <tbody>
              {contents.map(({ id, units }) => (
                <tr key={id}>
                  <td>
                    <label className="sell-choice">
                      <input
                        type="checkbox"
                        checked={sold[id]! > 0}
                        onChange={(event) => sell(id, event.target.checked ? units : 0)}
                      />
                      <Mineral id={id} />
                    </label>
                  </td>
                  <td>{formatCredits(MINERALS[id].price)}</td>
                  <td>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={units}
                      value={sold[id]}
                      aria-label={`Units of ${MINERALS[id].name} to sell`}
                      onChange={({ target }) =>
                        sell(id, Math.min(units, Math.max(0, Math.floor(target.valueAsNumber || 0))))
                      }
                    />{" "}
                    <span className="muted">/ {units}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className="primary"
            disabled={!online || unitsIn(sold) === 0}
            onClick={() => {
              orders.sell(sold);
              setKept({});
            }}
          >
            Sell for {formatCredits(valueOf(sold))}
          </button>
        </>
      )}
    </Window>
  );
}

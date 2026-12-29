import {
  type Cargo,
  ITEM_IDS,
  type ItemId,
  ITEMS,
  type Station,
  unitsIn,
  valueOf,
} from "@idle/shared";
import { useState } from "react";
import { orders } from "../net/connection";
import { formatCredits } from "./format";
import { ItemName } from "./ItemName";
import { Button } from "./kit/Button";
import { Meter, Table } from "./kit/display";
import { Checkbox, NumberInput } from "./kit/fields";
import { Window } from "./kit/Window";

const contentsOf = (cargo: Cargo) => ITEM_IDS.filter((id) => cargo[id]).map((id) => ({ id, units: cargo[id]! }));

export function CargoWindow({ cargo, hold }: { cargo: Cargo; hold: number }) {
  const used = unitsIn(cargo);
  return (
    <Window id="cargo" title="Cargo">
      <p>
        <span data-testid="hold">
          {used} / {hold}
        </span>{" "}
        units{used >= hold && " · hold full"}
      </p>
      <Meter value={used} max={hold} label="Hold" />
      {used === 0 ? (
        <p className="muted">The hold is empty. Fly to an asteroid belt and choose an asteroid to mine it.</p>
      ) : (
        <Table columns={["Item", "Units", "Value"]}>
          {contentsOf(cargo).map(({ id, units }) => (
            <tr key={id}>
              <td>
                <ItemName id={id} />
              </td>
              <td>{units}</td>
              <td>{formatCredits(valueOf({ [id]: units }))}</td>
            </tr>
          ))}
        </Table>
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
  const sell = (id: ItemId, units: number) => setKept({ ...kept, [id]: cargo[id]! - units });

  return (
    <Window id="sell" title="Sell">
      {!station ? (
        <p className="muted">Dock at a station to sell your cargo.</p>
      ) : contents.length === 0 ? (
        <p className="muted">The hold is empty. {station.name} buys everything.</p>
      ) : (
        <>
          <p className="muted">Choose what to sell to {station.name}.</p>
          <Table columns={["Item", "Per unit", "Units"]}>
              {contents.map(({ id, units }) => (
                <tr key={id}>
                  <td>
                    <label className="sell-choice">
                      <Checkbox
                        checked={sold[id]! > 0}
                        onChange={(event) => sell(id, event.target.checked ? units : 0)}
                      />
                      <ItemName id={id} />
                    </label>
                  </td>
                  <td>{formatCredits(ITEMS[id].price)}</td>
                  <td>
                    <NumberInput
                      min={0}
                      max={units}
                      value={sold[id]}
                      aria-label={`Units of ${ITEMS[id].name} to sell`}
                      onChange={({ target }) =>
                        sell(id, Math.min(units, Math.max(0, Math.floor(target.valueAsNumber || 0))))
                      }
                    />{" "}
                    <span className="muted">/ {units}</span>
                  </td>
                </tr>
              ))}
          </Table>
          <Button
            variant="primary"
            wide
            disabled={!online || unitsIn(sold) === 0}
            onClick={() => {
              orders.sell(sold);
              setKept({});
            }}
          >
            Sell for {formatCredits(valueOf(sold))}
          </Button>
        </>
      )}
    </Window>
  );
}

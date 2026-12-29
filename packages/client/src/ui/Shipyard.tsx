import {
  canDock,
  freightIn,
  type Cargo,
  SHIP_IDS,
  type ShipId,
  SHIPS,
  type Station,
  tradeShip,
  unitsIn,
} from "@idle/shared";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { formatCredits, formatSpeed } from "./format";
import { Button } from "./kit/Button";
import { Section } from "./kit/display";
import { ShipOutline, viewOf } from "./ShipOutline";

interface ShipyardProps {
  /** In the hold. */
  cargo: Cargo;
  docked: Station;
  now: number;
  online: boolean;
}

/** Other ships that the pilot can trade the current one in for. */
export function Shipyard({ cargo, docked, now, online }: ShipyardProps) {
  const assets = useGame((state) => state.assets);
  return (
    <Section title="Trade in your ship" label="Ships for sale">
      <p className="muted">
        The price is the difference to your {SHIPS[assets.ship].name}. Its modules go into the storage here, and cargo stays
        aboard.
      </p>
      <ul className="modules">
        {SHIP_IDS.filter((id) => id !== assets.ship).map((id) => {
          const { name, description, size, speed, hold, shield, integrity, guns, price } = SHIPS[id];
          const difference = price - SHIPS[assets.ship].price;
          let action = difference > 0 ? `Buy for ${formatCredits(difference)}` : `Get ${formatCredits(-difference)} back`;
          if (!canDock(docked, size)) action = "No pad here is large enough";
          else if (unitsIn(cargo) + freightIn(assets) > hold) action = "Unload cargo first";
          return (
            <li key={id} className="ship-offer">
              <ShipIcon ship={id} />
              <div>
                <strong>{name}</strong>
                <p className="muted">{description}</p>
                <p className="muted">
                  {formatSpeed(speed)} · Hold {hold} · Hull {integrity} · Shield {shield} · Firepower {guns}
                </p>
                <Button
                  variant="primary"
                  wide
                  aria-label={`${name}: ${action}`}
                  disabled={!online || !tradeShip(assets, docked, id, now)}
                  onClick={() => orders.tradeShip(id)}
                >
                  {action}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** All of them at the same scale. */
function ShipIcon({ ship }: { ship: ShipId }) {
  const { x, y, width, height } = viewOf(ship);
  const percent = { small: 45, medium: 70, large: 100 }[SHIPS[ship].size];
  return (
    <svg viewBox={`${x} ${y} ${width} ${height}`} className="ship-icon" aria-hidden="true">
      <g transform={`translate(${x + width / 2} ${y + height / 2}) scale(${percent / 100}) translate(${-x - width / 2} ${-y - height / 2})`}>
        <ShipOutline ship={ship} />
      </g>
    </svg>
  );
}

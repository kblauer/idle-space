import {
  type Assets,
  type Contract,
  CONTRACT_LIMIT,
  distance,
  fighterOf,
  findPlace,
  findSystem,
  type Forecast,
  forecastOf,
  type HaulContract,
  type HuntContract,
  lightYearsBetween,
  nextOffersAt,
  obstacleTo,
  offersAt,
  payingStation,
  sampleFlight,
  type Station,
  THREATS,
} from "@idle/shared";
import { type ReactNode, useMemo } from "react";
import { orders } from "../net/connection";
import { type Ship, useGame } from "../net/store";
import { formatCredits, formatDistance, formatDuration } from "./format";
import { Button } from "./kit/Button";
import { Actions, Readout, Section } from "./kit/display";
import { Window } from "./kit/Window";
import { select } from "./state";

interface ContractsWindowProps {
  own: Ship;
  docked?: Station;
  now: number;
  online: boolean;
}

/** The pilot's contracts, and those that the station offers. */
export function ContractsWindow({ own, docked, now, online }: ContractsWindowProps) {
  const assets = useGame((state) => state.assets);
  const { active, taken } = assets.contracts;
  const offers = docked ? offersAt(docked, now).filter(({ id }) => !taken.includes(id)) : [];
  const hunts = offers.filter((offer) => offer.kind === "hunt");
  const hauls = offers.filter((offer) => offer.kind === "haul");
  const list = (contracts: readonly Contract[]) => (
    <ul className="contracts">
      {contracts.map((offer) => (
        <Offer key={offer.id} offer={offer} assets={assets} now={now} online={online} />
      ))}
    </ul>
  );

  return (
    <Window id="contracts" title="Contracts" aside={docked?.name}>
      <Section title="Accepted" aside={`${active.length} / ${CONTRACT_LIMIT}`}>
        {active.length === 0 && (
          <p className="muted">{docked ? "Choose one of the offers below." : "Dock at a station to see what it offers."}</p>
        )}
        <ul className="contracts">
          {active.map((contract) => (
            <Accepted key={contract.id} contract={contract} own={own} docked={docked} now={now} online={online} />
          ))}
        </ul>
      </Section>
      {docked && (
        <>
          <p className="muted contracts-timer">New offers in {formatDuration(nextOffersAt(now) - now)}</p>
          {hunts.length > 0 && <Section title="Extermination">{list(hunts)}</Section>}
          {hauls.length > 0 && <Section title="Hauling">{list(hauls)}</Section>}
          {offers.length === 0 && <p className="muted">You took everything that {docked.name} had to offer.</p>}
        </>
      )}
    </Window>
  );
}

function Card({ contract, children }: { contract: Contract; children: ReactNode }) {
  const title = contract.kind === "haul" ? contract.goods : `${THREATS[contract.threat - 1]!.name} threat`;
  return (
    <li className="contract" aria-label={title}>
      <div className="contract-title">
        <strong>{title}</strong>
        <span className="contract-reward">{formatCredits(contract.reward)}</span>
      </div>
      {contract.kind === "haul" ? <HaulDetails contract={contract} /> : <HuntDetails contract={contract} />}
      {children}
    </li>
  );
}

function HaulDetails({ contract }: { contract: HaulContract }) {
  const from = findPlace(contract.stationId) as Station;
  const to = payingStation(contract);
  const lightYears = lightYearsBetween(from, to);
  return (
    <Readout
      rows={[
        ["To", lightYears > 0 ? `${to.name}, ${findSystem(to.systemId)!.name}` : to.name],
        ["Distance", lightYears > 0 ? `${lightYears.toFixed(1)} ly` : `${formatDistance(distance(from.position, to.position))}, this system`],
        ["Freight", `${contract.units} units`],
      ]}
    />
  );
}

const FORECASTS: Readonly<Record<Forecast, string>> = {
  easy: "Your ship can do this alone",
  risky: "May go wrong without your help",
  skill: "Only with your help",
  hopeless: "Too strong for your ship",
};

function HuntDetails({ contract }: { contract: HuntContract }) {
  const { ship, fitting } = useGame((state) => state.assets);
  const { threat, waves } = contract;
  const forecast = useMemo(() => forecastOf(waves, fighterOf({ ship, fitting })), [waves, ship, fitting]);
  return (
    <Readout
      rows={[
        [
          "Difficulty",
          <span key="threat" className="threat" role="img" aria-label={`${threat} of ${THREATS.length}`}>
            {THREATS.map(({ name }, i) => (
              <i key={name} className={i < threat ? "threat-on" : undefined} />
            ))}
          </span>,
        ],
        ["Enemies", `${waves.flat().length} in ${waves.length} waves`],
        ["Outlook", <span key="outlook" className={`outlook-${forecast}`}>{FORECASTS[forecast]}</span>],
      ]}
    />
  );
}

function Offer({ offer, assets, now, online }: { offer: Contract; assets: Assets; now: number; online: boolean }) {
  const obstacle = obstacleTo(assets, offer, now);
  return (
    <Card contract={offer}>
      <Button variant="primary" wide disabled={!online || !!obstacle} onClick={() => orders.acceptContract(offer.id)}>
        {obstacle ?? "Accept"}
      </Button>
    </Card>
  );
}

interface AcceptedProps extends ContractsWindowProps {
  contract: Contract;
}

function Accepted({ contract, own, docked, now, online }: AcceptedProps) {
  const engaged = useGame(({ assets }) => assets.contracts.battle?.contractId === contract.id);
  const target = payingStation(contract);
  const done = contract.kind === "haul" || !!contract.cleared;
  const { systemId } = sampleFlight(own.flight, now);
  const show = () => {
    if (systemId !== target.systemId) select({ kind: "place", id: findSystem(target.systemId)!.star.id });
    else select(done ? { kind: "place", id: target.id } : { kind: "site", id: contract.id });
  };
  return (
    <Card contract={contract}>
      {contract.kind === "hunt" && contract.cleared && <p>All enemies are destroyed. Return to {target.name}.</p>}
      <Actions>
        {done && docked === target ? (
          <Button variant="primary" disabled={!online} onClick={() => orders.turnInContract(contract.id)}>
            {contract.kind === "haul" ? "Deliver" : "Report"} for {formatCredits(contract.reward)}
          </Button>
        ) : (
          <Button disabled={engaged} onClick={show}>
            {engaged ? "Under way" : "Set waypoint"}
          </Button>
        )}
        <Button
          variant="danger"
          disabled={!online || engaged}
          title={contract.kind === "haul" ? "The freight is thrown away" : undefined}
          onClick={() => orders.abandonContract(contract.id)}
        >
          Abandon
        </Button>
      </Actions>
    </Card>
  );
}

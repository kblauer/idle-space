import { describe, expect, it } from "vitest";
import { battleAt } from "./battle";
import {
  abandonContract,
  acceptContract,
  type Contract,
  CONTRACT_LIMIT,
  engageEnemies,
  freightIn,
  haulReward,
  holdSpace,
  type HuntContract,
  lightYearsBetween,
  nextOffersAt,
  obstacleTo,
  OFFER_PERIOD_MS,
  offersAt,
  REPAIR_MS,
  turnInContract,
} from "./contracts";
import { canDock, dockedAt, hasArrived, parkedAt, planCourse, sampleFlight } from "./flight";
import { leaveWork } from "./launch";
import { type Assets, NO_ASSETS } from "./mining";
import { SHIP_IDS, SHIPS } from "./ships";
import { loadCargo, tradeShip, updateHoldings } from "./station";
import { findPlace, type Station, SYSTEMS } from "./universe";
import { distance } from "./vec";

const NOW = 100 * OFFER_PERIOD_MS + 5_000;
const haven = findPlace("haven") as Station;
const stations = SYSTEMS.flatMap(({ places }) => places.filter((place) => place.kind === "station"));
const everywhere = [0, 1, 2].flatMap((i) => stations.map((station) => ({ station, now: NOW + i * OFFER_PERIOD_MS })));
const hauls = everywhere.flatMap(({ station, now }) => offersAt(station, now)).filter((offer) => offer.kind === "haul");

const accept = (assets: Assets, offer: Contract) => acceptContract(assets, haven, offer.id, NOW)!;
const hunt = offersAt(haven, NOW).find((offer) => offer.kind === "hunt") as HuntContract;
const haul = offersAt(haven, NOW).find((offer) => offer.kind === "haul")!;

describe("offers", () => {
  it("include freight and a fight for every ship at every station where it can dock", () => {
    for (const { station, now } of everywhere) {
      for (const ship of SHIP_IDS.filter((id) => canDock(station, SHIPS[id].size))) {
        const possible = offersAt(station, now).filter((offer) => !obstacleTo({ ...NO_ASSETS, ship }, offer, now));
        expect(possible.some((offer) => offer.kind === "haul" && offer.units <= 10)).toBe(true);
        expect(possible.some((offer) => offer.kind === "hunt" && offer.threat === 1)).toBe(true);
      }
    }
  });

  it("are different at each station, and change with time", () => {
    const lists = everywhere.map(({ station, now }) => JSON.stringify(offersAt(station, now)));
    expect(new Set(lists).size).toBe(lists.length);
    expect(offersAt(haven, nextOffersAt(NOW) - 1)).toBe(offersAt(haven, nextOffersAt(NOW) - 1));
    expect(offersAt(haven, nextOffersAt(NOW))).not.toEqual(offersAt(haven, NOW));
  });

  it("often lead to other systems, and pay more for more freight and longer ways", () => {
    const away = hauls.filter((offer) => {
      const [from, to] = [offer.stationId, offer.destinationId].map((id) => findPlace(id) as Station);
      expect(from).not.toBe(to);
      return lightYearsBetween(from!, to!) > 0;
    });
    expect(away.length / hauls.length).toBeGreaterThan(0.6);
    expect(away.length).toBeLessThan(hauls.length);
    const byDistance = stations.filter((other) => other !== haven).sort((a, b) => lightYearsBetween(haven, a) - lightYearsBetween(haven, b));
    const [near, far] = [byDistance[0]!, byDistance.at(-1)!];
    expect(haulReward(haven, far, 50)).toBeGreaterThan(haulReward(haven, near, 50));
    expect(haulReward(haven, near, 500)).toBeGreaterThan(haulReward(haven, near, 50));
  });

  it("have fights in open space that pay more the harder they are", () => {
    const paid = new Map<number, number[]>();
    for (const { station, now } of everywhere) {
      for (const offer of offersAt(station, now)) {
        if (offer.kind !== "hunt") continue;
        paid.set(offer.threat, [...(paid.get(offer.threat) ?? []), offer.reward]);
        const { places } = SYSTEMS.find(({ id }) => id === station.systemId)!;
        expect(places.every(({ position, radius }) => distance(position, offer.site) > radius * 3)).toBe(true);
      }
    }
    const levels = [...paid.keys()].sort((a, b) => a - b);
    for (const level of levels.slice(1)) {
      expect(Math.min(...paid.get(level)!)).toBeGreaterThan(Math.max(...(paid.get(level - 1) ?? [0])));
    }
  });
});

describe("contracts", () => {
  it("can be accepted once, up to a limit, and only where they are offered", () => {
    const taken = accept(NO_ASSETS, hunt);
    expect(taken.contracts.active).toEqual([hunt]);
    expect(accept(taken, hunt)).toBeNull();
    expect(accept(abandonContract(taken, hunt.id)!, hunt)).toBeNull();
    expect(acceptContract(NO_ASSETS, findPlace("tether") as Station, hunt.id, NOW)).toBeNull();
    expect(acceptContract(NO_ASSETS, haven, hunt.id, nextOffersAt(NOW))).toBeNull();
    const contracts = { ...NO_ASSETS.contracts, active: Array.from({ length: CONTRACT_LIMIT }, () => haul) };
    expect(accept({ ...NO_ASSETS, contracts }, hunt)).toBeNull();
  });

  it("need room for their freight, which cannot be used for anything else", () => {
    const { units } = haul as Extract<Contract, { kind: "haul" }>;
    const full: Assets = { ...NO_ASSETS, cargo: { ferrite: 101 - units } };
    expect(accept(full, haul)).toBeNull();
    const loaded = accept({ ...NO_ASSETS, cargo: { ferrite: 100 - units } }, haul);
    expect(freightIn(loaded)).toBe(units);
    expect(holdSpace(loaded, NOW)).toBe(0);
    const stored = updateHoldings(loaded, "haven", NOW, { storage: { ferrite: 5 } });
    expect(loadCargo(stored, "haven", { ferrite: 1 }, NOW)).toBeNull();
    const large = { ...loaded, ship: "halberd", cargo: { ferrite: 100 } } as const;
    expect(tradeShip(large, haven, "wayfarer", NOW)).toBeNull();
  });

  it("pay for freight at its destination", () => {
    const loaded = accept(NO_ASSETS, haul);
    expect(turnInContract(loaded, haven, haul.id)).toBeNull();
    const destination = findPlace((haul as Extract<Contract, { kind: "haul" }>).destinationId) as Station;
    const paid = turnInContract(loaded, destination, haul.id)!;
    expect(paid.credits).toBe(haul.reward);
    expect(freightIn(paid)).toBe(0);
    expect(turnInContract(paid, destination, haul.id)).toBeNull();
  });
});

describe("a fight for a contract", () => {
  const docked = parkedAt(haven, "pilot", 0);
  const start = (assets: Assets, now = NOW) => engageEnemies(assets, docked, "pilot", hunt.id, now)!;

  it("begins on arrival, goes on alone, and is paid after the return", () => {
    const { flight, assets } = start(accept(NO_ASSETS, hunt));
    const battle = assets.contracts.battle!;
    const before = sampleFlight(flight, battle.startAt - 1);
    const after = sampleFlight(flight, battle.startAt + 1);
    expect(distance(before.position, after.position)).toBeLessThan(5);
    expect(distance(after.position, hunt.site)).toBeLessThan(3_000);
    expect(hasArrived(flight, Infinity)).toBe(false);
    expect(abandonContract(assets, hunt.id)).toBeNull();
    expect(engageEnemies(assets, flight, "pilot", hunt.id, battle.startAt + 1)).toBeNull();

    const later = battle.startAt + 600_000;
    expect(battleAt(battle, later).result).toBe("won");
    const cleared = leaveWork(assets, later);
    expect(cleared.contracts).toMatchObject({ battle: null, active: [{ id: hunt.id, cleared: true }], repairedAt: 0 });
    const home = planCourse(flight, "pilot", haven, later)!;
    expect(dockedAt(home, home.legs.at(-1)!.arriveAt)).toBe(haven);
    expect(turnInContract(cleared, haven, hunt.id)).toMatchObject({ credits: hunt.reward, contracts: { active: [] } });
    expect(turnInContract(accept(NO_ASSETS, hunt), haven, hunt.id)).toBeNull();
  });

  it("can be tried again after a retreat, once the ship is repaired", () => {
    const { flight, assets } = start(accept(NO_ASSETS, hunt));
    const { startAt } = assets.contracts.battle!;
    // Turning around on the way there is no defeat.
    expect(leaveWork(assets, startAt - 1).contracts).toMatchObject({ battle: null, repairedAt: 0 });
    const retreatAt = startAt + 5_000;
    const beaten = leaveWork(assets, retreatAt);
    expect(beaten.contracts).toMatchObject({ battle: null, active: [hunt], repairedAt: retreatAt + REPAIR_MS });
    const again = engageEnemies(beaten, flight, "pilot", hunt.id, retreatAt)!;
    expect(again.flight).toBe(flight);
    expect(again.assets.contracts.battle).toMatchObject({ startAt: retreatAt + REPAIR_MS, commands: [] });
  });
});

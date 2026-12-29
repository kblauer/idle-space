import { describe, expect, it } from "vitest";
import {
  type Battle,
  battleAt,
  BattleState,
  commandBattle,
  fighterOf,
  forecastOf,
  rehearse,
} from "./battle";
import { type HuntContract, OFFER_PERIOD_MS, offersAt, THREATS } from "./contracts";
import type { EnemyId } from "./enemies";
import { type FittedModule, fits } from "./fitting";
import type { ModuleId } from "./modules";
import { type ShipId, SHIPS } from "./ships";
import { SYSTEMS } from "./universe";

/** Puts in as many of each module as there is room for, up to a number. */
function shipWith(ship: ShipId, modules: readonly (readonly [ModuleId, number])[] = []) {
  const fitting: FittedModule[] = [];
  for (const [module, most] of modules) {
    let count = 0;
    SHIPS[ship].hull.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const added = { module, x, y, turns: 0 } as const;
        if (count >= most || !fits(ship, fitting, added)) continue;
        fitting.push(added);
        count++;
      }
    });
  }
  return fighterOf({ ship, fitting });
}

const bare = shipWith("wayfarer");
const armed = shipWith("wayfarer", [["autocannon", 4], ["deflector", 3]]);
const gunship = shipWith("halberd", [["railgun", 4], ["bulwark", 4]]);
const flagship = shipWith("colossus", [["titanEngine", 4], ["plasmaLance", 99], ["railgun", 99], ["bulwark", 30]]);

const START = 1_000_000;
const battleOf = (waves: EnemyId[][], fighter = bare): Battle => ({
  contractId: "test",
  waves,
  startAt: START,
  fighter,
  commands: [],
});

describe("a battle", () => {
  it("ends the same way however often it is looked at", () => {
    const battle = battleOf([["gnat", "gnat"], ["talon"]], armed);
    const often = { ...battle };
    for (let now = START; now < START + 120_000; now += 333) battleAt(often, now);
    const once = battleAt(battle, START + 120_000);
    expect(once.result).toBe("won");
    expect(battleAt(often, START + 120_000)).toMatchObject({ overAt: once.overAt, integrity: once.integrity });
  });

  it("is not changed by orders after the fact, and is the same when started over with them", () => {
    let battle = battleOf([["talon", "talon", "mantis"]], armed);
    let now = START + 3_050;
    const order = (value: unknown) => {
      const next = commandBattle(battle, value, now);
      if (next) battle = next;
      return next;
    };
    expect(order({ kind: "focus", enemy: 2 })).not.toBeNull();
    now += 1_010;
    expect(order({ kind: "overcharge" })).not.toBeNull();
    now += 5;
    // Twice, unknown, and at nobody.
    expect(order({ kind: "overcharge" })).toBeNull();
    expect(order({ kind: "win" })).toBeNull();
    expect(order({ kind: "focus", enemy: 9 })).toBeNull();
    expect(order(null)).toBeNull();
    now += 60_000;
    const fresh = new BattleState(battle);
    fresh.advance(now);
    const kept = battleAt(battle, now);
    expect(kept).toMatchObject({ integrity: fresh.integrity, shield: fresh.shield, overAt: fresh.overAt, now: fresh.now });
  });

  it("takes no orders before it begins or after it is over", () => {
    const battle = battleOf([["gnat"]], gunship);
    expect(commandBattle(battle, { kind: "brace" }, START - 1)).toBeNull();
    expect(battleAt(battle, START + 60_000).result).toBe("won");
    expect(commandBattle(battle, { kind: "brace" }, START + 60_000)).toBeNull();
    expect(commandBattle(null, { kind: "brace" }, START)).toBeNull();
  });

  it("has heavy shots that bracing weakens and an ion pulse prevents", () => {
    const fighter = { ...gunship, guns: 1, weapons: [], evasion: 1 };
    const battle = battleOf([["mantis"]], fighter);
    const firedAt = (() => {
      for (let now = START; ; now += 200) {
        if (battleAt(battle, now).events.some((event) => event.kind === "attack" && event.heavy)) return now;
      }
    })();
    const lostWith = (kind: "brace" | "pulse" | null) => {
      const at = firedAt - 1_100;
      const state = new BattleState({ ...battle, commands: kind ? [{ kind, at }] : [] });
      state.advance(firedAt - 200);
      const before = state.shield;
      state.advance(firedAt);
      return before - state.shield;
    };
    expect(lostWith(null)).toBeGreaterThan(100);
    expect(lostWith("brace")).toBeLessThan(lostWith(null) / 3);
    expect(lostWith("pulse")).toBeLessThanOrEqual(0);
  });
});

describe("the balance", () => {
  const hunts = SYSTEMS.flatMap(({ places }) =>
    places.flatMap((place) => (place.kind === "station" ? offersAt(place, 7 * OFFER_PERIOD_MS) : [])),
  ).filter((offer): offer is HuntContract => offer.kind === "hunt");

  /** The part of all fights at a threat level that a ship wins. */
  function wins(threat: number, fighter: Battle["fighter"], skilled: boolean): number {
    const battles = hunts.filter((hunt) => hunt.threat === threat).slice(0, 25);
    expect(battles.length).toBeGreaterThan(5);
    const won = battles.filter(({ id, waves }) => {
      const state = rehearse({ contractId: id, waves, startAt: START, fighter, commands: [] }, skilled);
      return state.result === "won";
    });
    return won.length / battles.length;
  }

  it("lets every ship win the easiest fights alone, also without any modules", () => {
    for (const ship of ["wayfarer", "halberd", "colossus"] as const) expect(wins(1, shipWith(ship), false)).toBe(1);
  });

  it("asks for better ships at each step, but for none that cannot be built", () => {
    expect(wins(2, bare, false)).toBeLessThan(0.5);
    expect(wins(3, bare, true)).toBeLessThan(0.2);
    expect(wins(3, armed, false)).toBeGreaterThan(0.5);
    expect(wins(5, armed, true)).toBeLessThan(0.2);
    expect(wins(4, gunship, false)).toBeGreaterThan(0.8);
    expect(wins(7, gunship, true)).toBeLessThan(0.2);
    expect(wins(THREATS.length, flagship, false)).toBeGreaterThan(0.8);
  });

  it("rewards pilots who take part", () => {
    for (const [threat, fighter] of [[2, bare], [4, armed], [5, gunship]] as const) {
      expect(wins(threat, fighter, true)).toBeGreaterThan(wins(threat, fighter, false) + 0.3);
    }
  });

  it("is what the forecast says", () => {
    const [easiest, hardest] = [1, THREATS.length].map((threat) => hunts.find((hunt) => hunt.threat === threat)!);
    expect(forecastOf(easiest!.waves, bare)).toBe("easy");
    expect(forecastOf(hardest!.waves, bare)).toBe("hopeless");
  });
});

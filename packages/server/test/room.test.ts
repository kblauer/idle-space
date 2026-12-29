import type { Server } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import {
  type Account,
  type Assets,
  berthAt,
  BLUEPRINT_LIMIT,
  type BlueprintResult,
  CLOSE_REPLACED,
  endOf,
  findPlace,
  type Flight,
  GALAXY_ROOM,
  ITEMS,
  MINERALS,
  MINING_CYCLE_MS,
  MSG,
  NO_ASSETS,
  offersAt,
  parkedAt,
  type Part,
  type Place,
  type Rock,
  rocksOf,
  type Station,
  toStation,
  type Welcome,
} from "@idle/shared";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { type Auth, createAuth } from "../src/auth";
import { MemoryPlayerStore, type PlayerProgress } from "../src/store";

const PORT = 25_670;
const url = `http://localhost:${PORT}`;
const store = new MemoryPlayerStore();
let server: Server;
let pilotCount = 0;
let auth: Auth;

beforeAll(async () => {
  const secret = "a-secret-that-is-only-used-in-tests";
  auth = createAuth({ baseURL: url, secret, guests: true, debuggers: [] });
  server = createApp({ store, auth });
  await server.listen(PORT);
});
afterAll(() => server.gracefullyShutdown(false));

/** Signs in a new user and returns the session cookie. */
async function signIn(): Promise<string> {
  const response = await fetch(`${url}/api/auth/sign-in/anonymous`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: "{}",
  });
  expect(response.status).toBe(200);
  return response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
}

const account = async (cookie = ""): Promise<Account> =>
  (await (await fetch(`${url}/api/account`, { headers: { Cookie: cookie } })).json()) as Account;

const chooseName = (cookie: string, name: unknown) =>
  fetch(`${url}/api/pilot`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name }),
  });

/** A signed-in user with a pilot, who may already have made some progress. */
async function newPilot(progress?: Partial<PlayerProgress>): Promise<string> {
  const cookie = await signIn();
  const create = vi.spyOn(store, "create");
  expect((await chooseName(cookie, `Tester ${++pilotCount}`)).status).toBe(200);
  const { id } = (await create.mock.results[0]!.value)!;
  create.mockRestore();
  if (progress) await store.save(id, { ...NO_ASSETS, flight: null, revision: 1, ...progress });
  return cookie;
}

const connect = (cookie: string): Promise<Room> =>
  new Client(url, { headers: { Cookie: cookie } }).joinOrCreate(GALAXY_ROOM);

async function join(cookie: string) {
  const room = await connect(cookie);
  room.reconnection.enabled = false;
  const pilot = { room, playerId: "", assets: null as unknown as Assets };
  room.onMessage(MSG.assets, (assets: Assets) => (pilot.assets = assets));
  await new Promise<void>((resolve) => {
    room.onMessage(MSG.welcome, (welcome: Welcome) => {
      Object.assign(pilot, welcome);
      resolve();
    });
  });
  await vi.waitFor(() => expect(room.state.ships?.get(pilot.playerId)).toBeDefined());
  return pilot;
}

const flightOf = (room: Room, playerId: string): Flight => JSON.parse(room.state.ships.get(playerId).flight);

it("shows pilots each other's trips", async () => {
  const a = await join(await newPilot());
  const b = await join(await newPilot());
  a.room.send(MSG.setCourse, "cinder");
  await vi.waitFor(() => {
    const seen = flightOf(b.room, a.playerId);
    expect(seen.destinationId).toBe("cinder");
    expect(seen.legs.at(-1)!.arriveAt).toBeGreaterThan(Date.now());
  });
  await a.room.leave();
  await vi.waitFor(() => expect(b.room.state.ships.get(a.playerId)).toBeUndefined());
  await b.room.leave();
});

it("gives every docked ship a berth of its own, and shows what it is armed with", async () => {
  const railgun = { module: "railgun", x: 0, y: 5, turns: 0 } as const;
  const pod = { module: "cargoPod", x: 5, y: 5, turns: 0 } as const;
  const watcher = await join(await newPilot());
  const pilots = [watcher];
  for (let i = 0; i < 5; i++) pilots.push(await join(await newPilot({ fitting: [railgun, pod] })));
  await vi.waitFor(() => expect(watcher.room.state.ships.size).toBeGreaterThanOrEqual(pilots.length));
  const berths = pilots.map(({ playerId }) => JSON.stringify(endOf(flightOf(watcher.room, playerId))));
  expect(new Set(berths).size).toBe(pilots.length);
  const mountsOf = (id: string) => JSON.parse(watcher.room.state.ships.get(id).mounts);
  expect(mountsOf(pilots[1]!.playerId)).toEqual([railgun]);
  expect(mountsOf(watcher.playerId)).toEqual([]);
  await Promise.all(pilots.map(({ room }) => room.leave()));
});

it("resumes the same trip after reconnecting", async () => {
  const cookie = await newPilot();
  const first = await join(cookie);
  first.room.send(MSG.setCourse, "verdance");
  await vi.waitFor(() => expect(flightOf(first.room, first.playerId).destinationId).toBe("verdance"));
  const flight = flightOf(first.room, first.playerId);
  await first.room.leave();

  const second = await join(cookie);
  expect(second.playerId).toBe(first.playerId);
  expect(flightOf(second.room, second.playerId)).toEqual(flight);
  await second.room.leave();
});

it("hands the ship to the newest connection of a pilot", async () => {
  const cookie = await newPilot();
  const first = await join(cookie);
  const closed = new Promise<number>((resolve) => {
    first.room.onLeave((code) => resolve(code));
  });
  const second = await join(cookie);
  expect(await closed).toBe(CLOSE_REPLACED);
  second.room.send(MSG.setCourse, "drift");
  await vi.waitFor(() => expect(flightOf(second.room, second.playerId).destinationId).toBe("drift"));
  await second.room.leave();
});

it("lets go of the helm when the pilot leaves", async () => {
  const cookie = await newPilot();
  const first = await join(cookie);
  // Cancelling the undocking is the quickest way out of the berth.
  first.room.send(MSG.undock);
  await vi.waitFor(() => expect(flightOf(first.room, first.playerId).destinationId).toBeNull());
  first.room.send(MSG.helm, { heading: { x: 0, y: 1, z: 0 }, throttle: 1 });
  await vi.waitFor(() => expect(flightOf(first.room, first.playerId).legs[0]).toMatchObject({ throttle: 1 }));
  await first.room.leave();

  const second = await join(cookie);
  expect(flightOf(second.room, second.playerId).legs[0]).toMatchObject({ mode: "helm", throttle: 0 });
  await second.room.leave();
});

it("ignores invalid orders", async () => {
  const { room, playerId } = await join(await newPilot());
  room.send(MSG.helm, { heading: { x: 0, y: 1, z: 0 }, throttle: 1 }); // Still docked.
  room.send(MSG.helm, "full speed");
  room.send(MSG.approach, playerId);
  room.send(MSG.approach, { evil: true });
  room.send(MSG.setCourse, "nowhere");
  room.send(MSG.setCourse, { evil: true });
  await room.request(MSG.time);
  expect(flightOf(room, playerId).destinationId).toBe("haven");
  await room.leave();
});

it("needs a signed-in user with a username, and offers no private rooms", async () => {
  expect(await account()).toEqual({ signedIn: false, name: null, google: false, guest: true, debug: false });
  await expect(connect("")).rejects.toThrow(/Sign in/);
  await expect(connect("better-auth.session_token=forged.value")).rejects.toThrow(/Sign in/);
  expect((await chooseName("", "Nobody")).status).toBe(401);

  const cookie = await signIn();
  expect(await account(cookie)).toMatchObject({ signedIn: true, name: null });
  await expect(connect(cookie)).rejects.toThrow(/Sign in/);
  await expect(new Client(url, { headers: { Cookie: cookie } }).create(GALAXY_ROOM)).rejects.toThrow();
});

it("gives every username to one pilot only, regardless of case", async () => {
  const [a, b] = [await signIn(), await signIn()];
  expect((await chooseName(a, "<script>")).status).toBe(400);
  const attempts = await Promise.all([chooseName(a, "Nova Prime"), chooseName(b, "nova prime")]);
  expect(attempts.map(({ status }) => status).sort()).toEqual([200, 409]);

  const [first, second] = attempts[0]!.status === 200 ? [a, b] : [b, a];
  await chooseName(second, "Orbit");
  // The first username is chosen once. Later changes go through the room.
  await chooseName(first, "Something else");
  expect((await account(first)).name).toMatch(/nova prime/i);

  const { room, playerId } = await join(second);
  expect(await room.request(MSG.rename, "NOVA PRIME")).toBe("taken");
  expect(await room.request(MSG.rename, "x")).toBe("invalid");
  expect(await room.request(MSG.rename, "ORBIT")).toBe("ok");
  await vi.waitFor(() => expect(room.state.ships.get(playerId).name).toBe("ORBIT"));
  expect((await account(second)).name).toBe("ORBIT");
  await room.leave();
});

const drift = findPlace("drift") as Extract<Place, { kind: "asteroids" }>;
const rock = rocksOf(drift)[0]!;
/** Next to a rock, for as long as it takes. */
const besideRock = ({ systemId, position, size }: Rock): Flight => ({
  destinationId: null,
  legs: [
    { mode: "impulse", systemId, path: [{ ...position, y: position.y + size * 2 }], departAt: 1, arriveAt: 1 },
  ],
});

it("flies to a rock that is out of range, and mines after the arrival", async () => {
  const cookie = await newPilot({ flight: parkedAt(drift, "anyone", 1) });
  const pilot = await join(cookie);
  pilot.room.send(MSG.mine, rock.id);
  await vi.waitFor(() => expect(pilot.assets.mining?.rockId).toBe(rock.id));
  await vi.waitFor(() => {
    const { arriveAt } = flightOf(pilot.room, pilot.playerId).legs.at(-1)!;
    expect(arriveAt).toBeGreaterThan(Date.now());
    expect(pilot.assets.mining!.startAt).toBe(arriveAt);
    expect(JSON.parse(pilot.room.state.ships.get(pilot.playerId).mining)).toEqual(pilot.assets.mining);
  });
  pilot.room.send(MSG.stop);
  await vi.waitFor(() => expect(pilot.assets).toEqual(NO_ASSETS));
  await pilot.room.leave();
});

it("goes on mining while the pilot is offline, and keeps the ore when they fly away", async () => {
  // As if the pilot had left 20 cycles ago.
  const startAt = Date.now() - 20 * MINING_CYCLE_MS - 1_000;
  const mining = { rockId: rock.id, startAt, endAt: startAt + 100 * MINING_CYCLE_MS };
  const cookie = await newPilot({ flight: besideRock(rock), mining });
  const pilot = await join(cookie);
  expect(pilot.assets.mining).toEqual(mining);
  pilot.room.send(MSG.setCourse, "haven");
  await vi.waitFor(() => expect(pilot.assets).toEqual({ ...NO_ASSETS, cargo: { [rock.mineral]: 20 } }));
  await pilot.room.leave();

  const again = await join(cookie);
  expect(again.assets.cargo).toEqual({ [rock.mineral]: 20 });
  await again.room.leave();
});

it("fires a miner after the trip to an asteroid, or puts it back when the trip is given up", async () => {
  const order = { miner: "autoMiner1", rockId: rock.id, stationId: "haven" };
  const away = await join(await newPilot({ flight: parkedAt(drift, "anyone", 1), cargo: { autoMiner1: 1 } }));
  away.room.send(MSG.fireMiner, { ...order, stationId: "perch" });
  away.room.send(MSG.fireMiner, order);
  await vi.waitFor(() => expect(away.assets.stations.haven?.miners).toHaveLength(1));
  await vi.waitFor(() => {
    const { arriveAt } = flightOf(away.room, away.playerId).legs.at(-1)!;
    expect(away.assets.stations.haven!.miners![0]!.launchAt).toBe(arriveAt);
  });
  expect(away.assets.cargo).toEqual({});
  away.room.send(MSG.stop);
  await vi.waitFor(() => expect(away.assets.cargo).toEqual({ autoMiner1: 1 }));
  expect(away.assets.stations.haven!.miners).toEqual([]);
  await away.room.leave();
});

it("recalls miners at their station only", async () => {
  const miner = { id: 3, miner: "autoMiner1", rockId: rock.id, from: rock.position, launchAt: 1, startAt: 1 } as const;
  const stations = { haven: { storage: {}, factories: [], miners: [miner], since: Date.now() - 600_000 } };
  const away = await join(await newPilot({ flight: besideRock(rock), stations }));
  away.room.send(MSG.recallMiner, 3);
  await away.room.request(MSG.time);
  expect(away.assets.stations.haven!.miners).toHaveLength(1);
  await away.room.leave();

  const docked = await join(await newPilot({ stations }));
  docked.room.send(MSG.recallMiner, 3);
  await vi.waitFor(() => expect(docked.assets.stations.haven!.miners).toEqual([]));
  expect(docked.assets.stations.haven!.storage.autoMiner1).toBe(1);
  expect(docked.assets.stations.haven!.storage[rock.mineral]).toBeCloseTo(20, 0);
  await docked.room.leave();
});

it("does not mine with a full hold", async () => {
  const pilot = await join(await newPilot({ flight: besideRock(rock), cargo: { ferrite: 100 } }));
  pilot.room.send(MSG.mine, rock.id);
  pilot.room.send(MSG.mine, "drift:9999");
  pilot.room.send(MSG.mine, { evil: true });
  await pilot.room.request(MSG.time);
  expect(pilot.assets.mining).toBeNull();
  await pilot.room.leave();
});

it("sells ore at stations only, and never more than there is", async () => {
  const cargo = { ferrite: 10, iridium: 1 };
  const away = await join(await newPilot({ flight: besideRock(rock), cargo }));
  away.room.send(MSG.sell, { ferrite: 1 });
  await away.room.request(MSG.time);
  expect(away.assets.credits).toBe(0);
  await away.room.leave();

  const cookie = await newPilot({ cargo });
  const docked = await join(cookie);
  docked.room.send(MSG.sell, { ferrite: 11 });
  docked.room.send(MSG.sell, { ferrite: -5 });
  docked.room.send(MSG.sell, { ferrite: 4 });
  docked.room.send(MSG.sell, { ferrite: 7 });
  await docked.room.request(MSG.time);
  const expected = { ...NO_ASSETS, credits: 4 * MINERALS.ferrite.price, cargo: { ferrite: 6, iridium: 1 } };
  await vi.waitFor(() => expect(docked.assets).toEqual(expected));
  await docked.room.leave();

  const again = await join(cookie);
  expect(again.assets).toEqual(expected);
  await again.room.leave();
});

/** Ferrite to steel. */
const steelMill: Part[] = [
  { kind: "import", x: 0, y: 0, direction: 0, item: "ferrite" },
  { kind: "smelter", x: 1, y: 0, direction: 3, item: "steel" },
  { kind: "belt", x: 3, y: 0, direction: 0, item: null },
];

it("buys, designs and supplies a factory, which works while the pilot is offline", async () => {
  const cookie = await newPilot({ credits: 5_000, cargo: { ferrite: 50 } });
  const pilot = await join(cookie);
  pilot.room.send(MSG.design, { factory: 0, layout: steelMill }); // There is no factory yet.
  pilot.room.send(MSG.buyFactory);
  pilot.room.send(MSG.store, { ferrite: 51 });
  pilot.room.send(MSG.store, { ferrite: 50 });
  await vi.waitFor(() => expect(pilot.assets.stations.haven?.storage).toEqual({ ferrite: 50 }));
  expect(pilot.assets).toMatchObject({ credits: 4_000, cargo: {} });

  // A floor that is full of parts must still fit into one message.
  const layout: Part[] = Array.from({ length: 280 }, (_, i) => {
    const edge = i % 20 === 0 || i % 20 === 19 || i < 20 || i >= 260;
    const item = edge ? "titaniumPlate" : null;
    return { kind: edge ? "import" : "splitter", x: i % 20, y: Math.floor(i / 20), direction: 3, item };
  });
  await new Promise((resolve) => setTimeout(resolve, 600));
  pilot.room.send(MSG.design, { factory: 0, layout });
  await vi.waitFor(() => expect(pilot.assets.stations.haven!.factories[0]!.layout).toEqual(layout));
  await pilot.room.leave();
});

it("credits what factories made while the pilot was away", async () => {
  const layout: Part[] = [
    { kind: "import", x: 0, y: 3, direction: 0, item: "ferrite" },
    { kind: "belt", x: 1, y: 3, direction: 3, item: null },
    { kind: "smelter", x: 1, y: 1, direction: 3, item: "steel" },
    { kind: "export", x: 1, y: 0, direction: 0, item: null },
  ];
  const stations = { haven: { storage: { ferrite: 24 }, factories: [{ layout }], since: Date.now() - 3_600_000 } };
  const pilot = await join(await newPilot({ stations }));
  pilot.room.send(MSG.load, { steel: 13 });
  pilot.room.send(MSG.load, { steel: 10 });
  pilot.room.send(MSG.sellStored, { steel: 2 });
  await vi.waitFor(() => expect(pilot.assets.credits).toBe(2 * ITEMS.steel.price));
  expect(pilot.assets.cargo).toEqual({ steel: 10 });
  expect(pilot.assets.stations.haven!.storage).toEqual({});
  await pilot.room.leave();
});

it("fits modules from the storage, which make the ship better", async () => {
  const module = { module: "fusionDrive", x: 3, y: 12, turns: 0 } as const;
  const stations = { haven: { storage: { fusionDrive: 1 }, factories: [], since: 0 } };
  const cookie = await newPilot({ stations });
  const pilot = await join(cookie);
  pilot.room.send(MSG.refit, [{ ...module, y: 5 }]);
  pilot.room.send(MSG.refit, [module, { ...module, x: 7 }]);
  pilot.room.send(MSG.refit, [module]);
  await vi.waitFor(() => expect(pilot.assets.fitting).toEqual([module]));
  expect(pilot.assets.stations.haven!.storage).toEqual({});
  pilot.room.send(MSG.undock);
  await vi.waitFor(() =>
    expect(flightOf(pilot.room, pilot.playerId).legs[0]).toMatchObject({ engine: { speed: 520, acceleration: 56 } }),
  );
  // Away from the station nothing can be changed.
  pilot.room.send(MSG.refit, []);
  pilot.room.send(MSG.buyFactory);
  await pilot.room.request(MSG.time);
  await pilot.room.leave();
  const again = await join(cookie);
  expect(again.assets.fitting).toEqual([module]);
  await again.room.leave();
});

it("trades ships, and moves them to a pad of their size", async () => {
  const cookie = await newPilot({ credits: 460_000 });
  const pilot = await join(cookie);
  const padOf = () => {
    const haven = findPlace("haven") as Station;
    return berthAt(haven.layout, toStation(haven, endOf(flightOf(pilot.room, pilot.playerId))))?.size;
  };
  expect(padOf()).toBe("small");
  pilot.room.send(MSG.tradeShip, "yacht");
  pilot.room.send(MSG.tradeShip, "colossus");
  await vi.waitFor(() => expect(pilot.room.state.ships.get(pilot.playerId).model).toBe("colossus"));
  expect(pilot.assets).toMatchObject({ ship: "colossus", credits: 60_000 });
  expect(padOf()).toBe("large");
  await pilot.room.leave();
  const again = await join(cookie);
  expect(again.assets.ship).toBe("colossus");
  await again.room.leave();
});

it("accepts contracts where they are offered, and pays for them once they are done", async () => {
  const haven = findPlace("haven") as Station;
  const offers = offersAt(haven, Date.now());
  const haul = offers.find((offer) => offer.kind === "haul")!;
  const hunt = offers.find((offer) => offer.kind === "hunt")!;
  const cookie = await newPilot();
  const pilot = await join(cookie);
  pilot.room.send(MSG.acceptContract, "nothing");
  pilot.room.send(MSG.acceptContract, haul.id);
  pilot.room.send(MSG.acceptContract, haul.id);
  pilot.room.send(MSG.acceptContract, hunt.id);
  pilot.room.send(MSG.turnInContract, haul.id);
  pilot.room.send(MSG.turnInContract, hunt.id);
  await pilot.room.request(MSG.time);
  expect(pilot.assets.contracts.active).toEqual([haul, hunt]);
  expect(pilot.assets.credits).toBe(0);
  await pilot.room.leave();

  const again = await join(cookie);
  expect(again.assets.contracts.active).toEqual([haul, hunt]);
  again.room.send(MSG.abandonContract, hunt.id);
  await vi.waitFor(() => expect(again.assets.contracts.active).toEqual([haul]));
  await again.room.leave();

  const { active } = again.assets.contracts;
  const there = await join(
    await newPilot({
      flight: parkedAt(findPlace(haul.kind === "haul" && haul.destinationId)!, "anyone", 1),
      contracts: { ...NO_ASSETS.contracts, active },
    }),
  );
  there.room.send(MSG.turnInContract, haul.id);
  await vi.waitFor(() => expect(there.assets.credits).toBe(haul.reward));
  expect(there.assets.contracts.active).toEqual([]);
  await there.room.leave();
});

it("fights for a contract, takes orders meanwhile, and shows the battle to others", async () => {
  const hunt = offersAt(findPlace("haven") as Station, Date.now()).find((offer) => offer.kind === "hunt")!;
  if (hunt.kind !== "hunt") throw new Error("No fight");
  const contracts = { ...NO_ASSETS.contracts, active: [hunt] };
  const patrol = { mode: "patrol", systemId: "meridian", center: hunt.site, radius: 900, angle: 0, departAt: 1, arriveAt: 1 } as const;
  const flight: Flight = { destinationId: null, legs: [patrol] };
  const fighter = { integrity: 250, shield: 0, evasion: 0.25, guns: 14, weapons: [] };
  const battle = { contractId: hunt.id, waves: hunt.waves, startAt: Date.now() - 4_000, fighter, commands: [] };

  const traveller = await join(await newPilot({ contracts }));
  traveller.room.send(MSG.engage, hunt.id);
  await vi.waitFor(() => expect(traveller.assets.contracts.battle?.contractId).toBe(hunt.id));
  await vi.waitFor(() => {
    const leg = flightOf(traveller.room, traveller.playerId).legs.at(-1)!;
    expect(leg.mode).toBe("patrol");
    expect(traveller.assets.contracts.battle!.startAt).toBe(leg.departAt);
  });

  const pilot = await join(await newPilot({ flight, contracts: { ...contracts, battle } }));
  pilot.room.send(MSG.battle, { kind: "brace" });
  pilot.room.send(MSG.battle, { kind: "brace" });
  pilot.room.send(MSG.battle, { kind: "surrender" });
  // Steering by accident must not end the fight.
  pilot.room.send(MSG.helm, { heading: { x: 0, y: 1, z: 0 }, throttle: 1 });
  await vi.waitFor(() => expect(pilot.assets.contracts.battle?.commands).toMatchObject([{ kind: "brace" }]));
  await vi.waitFor(() => {
    const seen = JSON.parse(traveller.room.state.ships.get(pilot.playerId).battle);
    expect(seen).toEqual(pilot.assets.contracts.battle);
  });
  expect(flightOf(pilot.room, pilot.playerId)).toEqual(flight);
  pilot.room.send(MSG.stop);
  await vi.waitFor(() => expect(pilot.assets.contracts.battle).toBeNull());
  expect(pilot.assets.contracts.repairedAt).toBeGreaterThan(Date.now());
  await pilot.room.leave();
  await traveller.room.leave();

  const winner = await join(
    await newPilot({ flight, contracts: { ...contracts, battle: { ...battle, startAt: Date.now() - 900_000 } } }),
  );
  winner.room.send(MSG.setCourse, "haven");
  await vi.waitFor(() => expect(winner.assets.contracts).toMatchObject({ battle: null, active: [{ cleared: true }] }));
  await winner.room.leave();
});

it("keeps the blueprints of each pilot, up to the limit", async () => {
  const cookie = await newPilot();
  const { room } = await join(cookie);
  const parts: Part[] = [{ kind: "import", x: 4, y: 4, direction: 0, item: "ferrite" }];
  const saved: BlueprintResult = await room.request(MSG.saveBlueprint, { name: "Ore", parts });
  if (saved.result !== "ok") throw new Error(saved.result);
  expect(saved.blueprint).toMatchObject({ name: "Ore", parts });
  expect(await room.request(MSG.saveBlueprint, { name: "", parts })).toEqual({ result: "failed" });

  const other = await join(await newPilot());
  expect(await other.room.request(MSG.blueprints)).toEqual({ blueprints: [] });
  await other.room.request(MSG.deleteBlueprint, saved.blueprint.id);
  expect(await room.request(MSG.blueprints)).toEqual({ blueprints: [saved.blueprint] });
  expect(await room.request(MSG.deleteBlueprint, "not an id")).toBe(false);
  expect(await room.request(MSG.deleteBlueprint, saved.blueprint.id)).toBe(true);
  expect(await room.request(MSG.blueprints)).toEqual({ blueprints: [] });

  const load = vi.spyOn(store, "blueprints").mockResolvedValue(Array(BLUEPRINT_LIMIT).fill(saved.blueprint));
  expect(await room.request(MSG.saveBlueprint, { name: "Ore", parts })).toEqual({ result: "full" });
  load.mockRestore();
  await room.leave();
  await other.room.leave();
});

it("carries out debug orders of nobody but debuggers", async () => {
  const cookie = await newPilot();
  const pilot = await join(cookie);
  const give = { kind: "credits", amount: 5_000 };
  expect((await account(cookie)).debug).toBe(false);
  pilot.room.send(MSG.debug, give);
  pilot.room.send(MSG.debug, { kind: "teleport", placeId: "perch" });
  await pilot.room.request(MSG.time);
  expect(pilot.assets).toEqual(NO_ASSETS);
  expect(flightOf(pilot.room, pilot.playerId).destinationId).toBe("haven");
  await pilot.room.leave();

  const { userOf } = auth;
  const listed = vi.spyOn(auth, "userOf").mockImplementation(async (headers) => {
    const user = await userOf(headers);
    return user && { ...user, debug: true };
  });
  try {
    const tester = await join(cookie);
    tester.room.send(MSG.debug, "everything");
    tester.room.send(MSG.debug, give);
    tester.room.send(MSG.debug, { kind: "teleport", placeId: "perch" });
    await vi.waitFor(() => expect(tester.assets.credits).toBe(5_000));
    await vi.waitFor(() => expect(flightOf(tester.room, tester.playerId).destinationId).toBe("perch"));
    await tester.room.leave();
  } finally {
    listed.mockRestore();
  }
  // The right to debug is checked again for each connection.
  const again = await join(cookie);
  again.room.send(MSG.debug, give);
  await again.room.request(MSG.time);
  expect(again.assets.credits).toBe(5_000);
  await again.room.leave();
});

it("hides storage errors from clients", async () => {
  const cookie = await newPilot();
  const load = vi.spyOn(store, "load").mockRejectedValue(new Error("secret query"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(connect(cookie)).rejects.toThrow(/^Could not load pilot$/);
  } finally {
    load.mockRestore();
    log.mockRestore();
  }
});

it("reports health", async () => {
  const response = await fetch(`${url}/health`);
  expect(response.status).toBe(200);
});

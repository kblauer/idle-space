import { type AuthContext, type Client, Room, ServerError } from "@colyseus/core";
import {
  abandonContract,
  acceptContract,
  type Assets,
  type BlueprintList,
  type BlueprintResult,
  buyFactory,
  cancelLaunch,
  CLOSE_REPLACED,
  commandBattle,
  debug,
  designFactory,
  dockedAt,
  endBattle,
  engageEnemies,
  findPlace,
  findRock,
  fireMiner,
  type Flight,
  isFighting,
  isShipId,
  leaveWork,
  loadCargo,
  mountedModules,
  MSG,
  type NameResult,
  parkedAt,
  parseBlueprint,
  parseCargo,
  parseDebugOrder,
  parseDesignOrder,
  parseFireOrder,
  parseFitting,
  parseHelmOrder,
  parseName,
  parseSwitchOrder,
  planApproach,
  planCourse,
  planHelm,
  planMining,
  planUndock,
  recallMiner,
  refitShip,
  releaseHelm,
  returnToBerth,
  sampleFlight,
  sellCargo,
  sellStored,
  START_STATION_ID,
  startMining,
  type Station,
  statsOf,
  storeCargo,
  switchFactory,
  tradeShip,
  turnInContract,
  type Welcome,
} from "@idle/shared";
import type { Auth, User } from "./auth";
import { GalaxyState, ShipState } from "./state";
import type { PlayerRecord, PlayerStore } from "./store";

/** Helm orders arrive many times per second. A crash may lose this much manual flying. */
const HELM_SAVE_INTERVAL_MS = 10_000;
/** Working out how a new factory runs can take a while, so nobody may keep the server busy with it. */
const DESIGN_INTERVAL_MS = 500;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

interface Pilot {
  id: string;
  name: string;
  flight: Flight;
  assets: Assets;
  revision: number;
  /** The one connection that controls the ship. Null while the pilot is offline. */
  client: Client | null;
  helmSavedAt: number;
  designedAt: number;
  mayDebug: boolean;
}

/** What an order changes. */
type Change = Partial<Pick<Pilot, "flight" | "assets">>;

/** What a connection was let in with. */
interface Entry {
  player: PlayerRecord;
  mayDebug: boolean;
}

interface GalaxyOptions {
  store: PlayerStore;
  auth: Auth;
}

/** Holds the ships of all connected pilots. */
export class GalaxyRoom extends Room<{ state: GalaxyState }> {
  override state = new GalaxyState();
  override maxMessagesPerSecond = 30;
  // Keeps `pilots` when the last one leaves.
  override autoDispose = false;

  private store!: PlayerStore;
  private auth!: Auth;
  /**
   * Everyone who was online since the server started. They are kept after they leave, because what the store has may
   * be older: a pilot can return while the last save is still on its way.
   */
  private readonly pilots = new Map<string, Pilot>();

  /** The options come from the room definition, which overrides client options. */
  override onCreate({ store, auth }: GalaxyOptions) {
    this.store = store;
    this.auth = auth;
    this.onMessage(MSG.time, () => Date.now());
    this.onMessage(MSG.rename, (client: Client, name: unknown) => this.rename(client, name));
    this.onMessage(MSG.blueprints, (client: Client) => this.blueprints(client));
    this.onMessage(MSG.saveBlueprint, (client: Client, payload: unknown) => this.saveBlueprint(client, payload));
    this.onMessage(MSG.deleteBlueprint, (client: Client, id: unknown) => this.deleteBlueprint(client, id));

    this.onFlightOrder(MSG.setCourse, ({ flight, id, assets }, now, placeId) => {
      const place = findPlace(placeId);
      return place ? planCourse(flight, id, place, now, statsOf(assets), this.flightsWithout(id)) : null;
    });
    this.onFlightOrder(MSG.approach, ({ flight, id, assets }, now, shipId) => {
      const target = this.pilots.get(shipId as string);
      if (!target?.client || shipId === id) return null;
      return planApproach(flight, id, target.flight, now, statsOf(assets), this.flightsWithout(id));
    });
    this.onFlightOrder(MSG.helm, ({ flight, assets }, now, payload) => {
      const order = parseHelmOrder(payload);
      // Letting go of the fight takes a clearer order than touching a steering key.
      return order && !isFighting(assets.contracts.battle, now) ? planHelm(flight, order.heading, order.throttle, now, statsOf(assets)) : null;
    });
    this.onFlightOrder(MSG.stop, ({ flight, assets }, now) => {
      const { arrived, heading } = sampleFlight(flight, now);
      if (arrived) return assets.mining && flight;
      return planHelm(flight, heading, 0, now);
    });
    this.onFlightOrder(MSG.undock, ({ flight, assets }, now) => planUndock(flight, now, statsOf(assets)));

    this.onOrder(MSG.mine, ({ flight, assets }, now, rockId) => {
      const rock = findRock(rockId);
      const plan = rock && planMining(flight, rock, now, statsOf(assets));
      const next = plan && startMining(endBattle(cancelLaunch(assets, now), now), rock, plan.startAt, now);
      return next ? { flight: plan.flight, assets: next } : null;
    });
    this.onOrder(MSG.fireMiner, ({ flight, assets }, now, payload) => {
      const order = parseFireOrder(payload);
      return order ? fireMiner(assets, flight, order, now) : null;
    });
    this.onOrder(MSG.tradeShip, ({ id, flight, assets }, now, ship) => {
      const station = dockedAt(flight, now);
      const next = station && isShipId(ship) && tradeShip(assets, station, ship, now);
      // The new ship may need another pad.
      return next ? { flight: parkedAt(station, id, now, statsOf(next).size, this.flightsWithout(id)), assets: next } : null;
    });
    this.onOrder(MSG.debug, ({ id, assets, mayDebug }, now, payload) => {
      const order = mayDebug && parseDebugOrder(payload);
      return order ? debug(order, id, assets, now, this.flightsWithout(id)) : null;
    });
    this.onOrder(MSG.engage, ({ id, flight, assets }, now, contractId) => engageEnemies(assets, flight, id, contractId, now));
    this.onOrder(MSG.battle, ({ assets }, now, order) => {
      const battle = commandBattle(assets.contracts.battle, order, now);
      return battle && { assets: { ...assets, contracts: { ...assets.contracts, battle } } };
    });
    this.onOrder(MSG.abandonContract, ({ assets }, _now, contractId) => {
      const next = abandonContract(assets, contractId);
      return next && { assets: next };
    });
    this.onStationOrder(MSG.acceptContract, ({ assets }, station, now, id) => acceptContract(assets, station, id, now));
    this.onStationOrder(MSG.turnInContract, ({ assets }, station, _now, id) => turnInContract(assets, station, id));
    this.onStationOrder(MSG.sell, ({ assets }, _station, now, payload) => {
      const cargo = parseCargo(payload);
      return cargo ? sellCargo(assets, cargo, now) : null;
    });
    this.onStationOrder(MSG.sellStored, ({ assets }, { id }, now, payload) => {
      const cargo = parseCargo(payload);
      return cargo ? sellStored(assets, id, cargo, now) : null;
    });
    this.onStationOrder(MSG.store, ({ assets }, { id }, now, payload) => {
      const cargo = parseCargo(payload);
      return cargo ? storeCargo(assets, id, cargo, now) : null;
    });
    this.onStationOrder(MSG.load, ({ assets }, { id }, now, payload) => {
      const cargo = parseCargo(payload);
      return cargo ? loadCargo(assets, id, cargo, now) : null;
    });
    this.onStationOrder(MSG.recallMiner, ({ assets }, { id }, now, minerId) => recallMiner(assets, id, minerId, now));
    this.onStationOrder(MSG.buyFactory, ({ assets }, station, now) => buyFactory(assets, station, now));
    this.onStationOrder(MSG.design, (pilot, { id }, now, payload) => {
      if (now - pilot.designedAt < DESIGN_INTERVAL_MS) return null;
      pilot.designedAt = now;
      const order = parseDesignOrder(payload);
      return order ? designFactory(pilot.assets, id, order.factory, order.layout, now) : null;
    });
    this.onStationOrder(MSG.switchFactory, ({ assets }, { id }, now, payload) => {
      const order = parseSwitchOrder(payload);
      return order ? switchFactory(assets, id, order.factory, order.on, now) : null;
    });
    this.onStationOrder(MSG.refit,({ assets }, { id }, now, payload) => {
      const fitting = parseFitting(assets.ship, payload);
      return fitting ? refitShip(assets, id, fitting, now) : null;
    });
  }

  /** `decide` returns what changes, or null to ignore the order. Payloads are unchecked client input. */
  private onOrder(type: string, decide: (pilot: Pilot, now: number, payload: unknown) => Change | null): void {
    this.onMessage(type, async (client: Client, payload: unknown) => {
      const pilot = this.pilotOf(client);
      if (!pilot) return;
      const now = Date.now();
      const change = decide(pilot, now, payload);
      if (!change) return;
      this.apply(pilot, change);
      if (type === MSG.helm && !change.assets) {
        if (now - pilot.helmSavedAt < HELM_SAVE_INTERVAL_MS) return;
        pilot.helmSavedAt = now;
      }
      // Saved with every other order, so a crash or deploy does not lose progress.
      await this.save(pilot);
    });
  }

  /** An order that moves the ship, which also ends mining and calls off a launch. */
  private onFlightOrder(type: string, plan: (pilot: Pilot, now: number, payload: unknown) => Flight | null): void {
    this.onOrder(type, (pilot, now, payload) => {
      const flight = plan(pilot, now, payload);
      if (!flight) return null;
      const assets = leaveWork(pilot.assets, now);
      return assets === pilot.assets ? { flight } : { flight, assets };
    });
  }

  /** An order that is only possible while docked, and concerns what the pilot owns. */
  private onStationOrder(
    type: string,
    decide: (pilot: Pilot, station: Station, now: number, payload: unknown) => Assets | null,
  ): void {
    this.onOrder(type, (pilot, now, payload) => {
      const station = dockedAt(pilot.flight, now);
      const assets = station && decide(pilot, station, now, payload);
      return assets ? { assets } : null;
    });
  }

  override async onAuth(_client: Client, _options: unknown, { headers }: AuthContext): Promise<Entry> {
    let user: User | null;
    let player: PlayerRecord | null;
    try {
      user = await this.auth.userOf(headers);
      player = user && (await this.store.load(user.id));
    } catch (error) {
      // Database errors contain queries and values, so clients only get a generic message.
      console.error("Could not load pilot", error);
      throw new ServerError(503, "Could not load pilot");
    }
    if (!user || !player) throw new ServerError(401, "Sign in and choose a username first");
    return { player, mayDebug: user.debug };
  }

  override onJoin(client: Client, _options: unknown, { player, mayDebug }: Entry) {
    const now = Date.now();
    client.userData = { playerId: player.id };
    let pilot = this.pilots.get(player.id);
    if (!pilot) {
      const { id, name, credits, cargo, mining, ship, fitting, stations, contracts, revision } = player;
      const assets: Assets = { credits, cargo, mining, ship, fitting, stations, contracts };
      const { size } = statsOf(assets);
      const flight = player.flight ?? parkedAt(findPlace(START_STATION_ID)!, id, now, size, this.flightsWithout(id));
      pilot = { id, name, flight, assets, revision, client: null, helmSavedAt: 0, designedAt: 0, mayDebug };
      this.pilots.set(id, pilot);
    }
    const previous = pilot.client;
    pilot.client = client;
    pilot.mayDebug = mayDebug;
    // Same pilot, newer connection: keep the live ship and hand over control.
    previous?.leave(CLOSE_REPLACED, "Connected from another tab or device");
    const drive = statsOf(pilot.assets);
    pilot.flight = returnToBerth(releaseHelm(pilot.flight, now), pilot.id, now, drive, this.flightsWithout(pilot.id));
    client.send(MSG.welcome, { playerId: pilot.id, assets: pilot.assets } satisfies Welcome);
    this.show(pilot);
  }

  override async onLeave(client: Client) {
    const pilot = this.pilotOf(client);
    // A replaced connection must not remove the ship its successor controls.
    if (!pilot) return;
    pilot.client = null;
    this.state.ships.delete(pilot.id);
    // Everything but manual flying was saved when it was ordered.
    if (pilot.flight.legs[0]!.mode !== "helm") return;
    pilot.flight = releaseHelm(pilot.flight, Date.now());
    await this.save(pilot);
  }

  /** Undefined unless this connection controls the ship. */
  private pilotOf(client: Client): Pilot | undefined {
    const { playerId } = (client.userData ?? {}) as { playerId?: string };
    const pilot = playerId ? this.pilots.get(playerId) : undefined;
    return pilot?.client === client ? pilot : undefined;
  }

  /** The flights of all other pilots who are online. */
  private flightsWithout(id: string): Flight[] {
    return [...this.pilots.values()].filter((pilot) => pilot.client && pilot.id !== id).map(({ flight }) => flight);
  }

  private apply(pilot: Pilot, change: Change): void {
    Object.assign(pilot, change);
    if (change.assets) pilot.client?.send(MSG.assets, change.assets);
    this.show(pilot);
  }

  /** Brings the state that everyone sees up to date. */
  private show(pilot: Pilot): void {
    const ship = this.state.ships.get(pilot.id);
    const synced = {
      name: pilot.name,
      flight: JSON.stringify(pilot.flight),
      mining: JSON.stringify(pilot.assets.mining),
      model: pilot.assets.ship,
      mounts: JSON.stringify(mountedModules(pilot.assets.fitting)),
      battle: JSON.stringify(pilot.assets.contracts.battle),
    };
    if (ship) Object.assign(ship, synced);
    else this.state.ships.set(pilot.id, new ShipState(synced));
  }

  private async rename(client: Client, payload: unknown): Promise<NameResult> {
    const pilot = this.pilotOf(client);
    if (!pilot) return "failed";
    const name = parseName(payload);
    if (!name) return "invalid";
    try {
      if (!(await this.store.rename(pilot.id, name))) return "taken";
    } catch (error) {
      console.error("Could not rename pilot", error);
      return "failed";
    }
    pilot.name = name;
    if (pilot.client) this.show(pilot);
    return "ok";
  }

  private async blueprints(client: Client): Promise<BlueprintList> {
    const pilot = this.pilotOf(client);
    try {
      return { blueprints: pilot ? await this.store.blueprints(pilot.id) : null };
    } catch (error) {
      console.error("Could not load blueprints", error);
      return { blueprints: null };
    }
  }

  private async saveBlueprint(client: Client, payload: unknown): Promise<BlueprintResult> {
    const pilot = this.pilotOf(client);
    const parsed = parseBlueprint(payload);
    if (!pilot || !parsed) return { result: "failed" };
    try {
      const blueprint = await this.store.saveBlueprint(pilot.id, parsed);
      return blueprint ? { result: "ok", blueprint } : { result: "full" };
    } catch (error) {
      console.error("Could not save blueprint", error);
      return { result: "failed" };
    }
  }

  private async deleteBlueprint(client: Client, id: unknown): Promise<boolean> {
    const pilot = this.pilotOf(client);
    if (!pilot || typeof id !== "string" || !UUID.test(id)) return false;
    try {
      await this.store.deleteBlueprint(pilot.id, id);
      return true;
    } catch (error) {
      console.error("Could not delete blueprint", error);
      return false;
    }
  }

  private async save(pilot: Pilot): Promise<void> {
    pilot.revision++;
    const { id, flight, assets, revision } = pilot;
    try {
      await this.store.save(id, { ...assets, flight: releaseHelm(flight, Date.now()), revision });
    } catch (error) {
      console.error("Could not save progress", error);
    }
  }
}

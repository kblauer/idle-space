import { createHash, randomUUID } from "node:crypto";
import { type Client, Room, ServerError } from "@colyseus/core";
import {
  CLOSE_REPLACED,
  findPlace,
  type Flight,
  type JoinOptions,
  isToken,
  MSG,
  parkedAt,
  parseHelmOrder,
  planApproach,
  planCourse,
  planHelm,
  planUndock,
  releaseHelm,
  sampleFlight,
  START_STATION_ID,
} from "@idle/shared";
import { GalaxyState, ShipState } from "./state";
import type { PlayerRecord, PlayerStore } from "./store";

/** Helm orders arrive many times per second. A crash may lose this much manual flying. */
const HELM_SAVE_INTERVAL_MS = 10_000;

function freshPlayer(): PlayerRecord {
  const id = randomUUID();
  return { id, name: `Pilot-${id.slice(0, 5).toUpperCase()}`, flight: null };
}

/** Holds the ships of all connected pilots. */
export class GalaxyRoom extends Room<{ state: GalaxyState }> {
  override state = new GalaxyState();
  override maxMessagesPerSecond = 30;

  private store!: PlayerStore;
  /** Player id -> the one connection that controls the ship. */
  private readonly pilots = new Map<string, Client>();
  /** The synced state holds these as JSON. */
  private readonly flights = new Map<string, Flight>();
  private readonly helmSavedAt = new Map<string, number>();

  /** `store` comes from the room definition, which overrides client options. */
  override onCreate({ store }: { store: PlayerStore }) {
    this.store = store;
    this.onMessage(MSG.time, () => Date.now());
    this.onOrder(MSG.setCourse, (flight, now, id, placeId) => {
      const place = findPlace(placeId);
      return place ? planCourse(flight, id, place, now) : null;
    });
    this.onOrder(MSG.approach, (flight, now, id, shipId) => {
      const target = this.flights.get(shipId as string);
      return target && shipId !== id ? planApproach(flight, id, target, now) : null;
    });
    this.onOrder(MSG.helm, (flight, now, _id, payload) => {
      const order = parseHelmOrder(payload);
      return order ? planHelm(flight, order.heading, order.throttle, now) : null;
    });
    this.onOrder(MSG.stop, (flight, now) => {
      const { arrived, heading } = sampleFlight(flight, now);
      return arrived ? null : planHelm(flight, heading, 0, now);
    });
    this.onOrder(MSG.undock, (flight, now) => planUndock(flight, now));
  }

  /** `plan` returns the new flight, or null to ignore the order. Payloads are unchecked client input. */
  private onOrder(
    type: string,
    plan: (flight: Flight, now: number, playerId: string, payload: unknown) => Flight | null,
  ): void {
    this.onMessage(type, async (client: Client, payload: unknown) => {
      const playerId = playerIdOf(client);
      if (!playerId || this.pilots.get(playerId) !== client) return;
      const now = Date.now();
      const flight = plan(this.flights.get(playerId)!, now, playerId, payload);
      if (!flight) return;
      this.setFlight(playerId, flight);
      if (type === MSG.helm) {
        if (now - (this.helmSavedAt.get(playerId) ?? 0) < HELM_SAVE_INTERVAL_MS) return;
        this.helmSavedAt.set(playerId, now);
      }
      // Saved with every other order, so a crash or deploy does not lose trips.
      await this.save(playerId, releaseHelm(flight, now));
    });
  }

  override async onAuth(_client: Client, options: Partial<JoinOptions> | undefined): Promise<PlayerRecord> {
    if (!isToken(options?.token)) throw new ServerError(400, "Invalid pilot token");
    const tokenHash = createHash("sha256").update(options.token).digest("hex");
    try {
      return await this.store.loadOrCreate(tokenHash, freshPlayer());
    } catch (error) {
      // Database errors contain queries and values, so clients only get a generic message.
      console.error("Could not load pilot", error);
      throw new ServerError(503, "Could not load pilot");
    }
  }

  override onJoin(client: Client, _options: unknown, player: PlayerRecord) {
    client.userData = { playerId: player.id };
    const previous = this.pilots.get(player.id);
    this.pilots.set(player.id, client);
    if (previous) {
      // Same pilot, newer connection: keep the live ship and hand over control.
      previous.leave(CLOSE_REPLACED, "Connected from another tab or device");
      this.setFlight(player.id, releaseHelm(this.flights.get(player.id)!, Date.now()));
    } else {
      const flight = player.flight ?? parkedAt(findPlace(START_STATION_ID)!, player.id, Date.now());
      this.flights.set(player.id, flight);
      this.state.ships.set(player.id, new ShipState({ name: player.name, flight: JSON.stringify(flight) }));
    }
    client.send("welcome", { playerId: player.id });
  }

  override async onLeave(client: Client) {
    const playerId = playerIdOf(client);
    // A replaced connection must not remove the ship its successor controls.
    if (!playerId || this.pilots.get(playerId) !== client) return;
    const flight = this.flights.get(playerId)!;
    this.pilots.delete(playerId);
    this.flights.delete(playerId);
    this.helmSavedAt.delete(playerId);
    this.state.ships.delete(playerId);
    // Everything but manual flying was saved when it was ordered.
    if (flight.legs[0]!.mode === "helm") await this.save(playerId, releaseHelm(flight, Date.now()));
  }

  private setFlight(playerId: string, flight: Flight): void {
    this.flights.set(playerId, flight);
    this.state.ships.get(playerId)!.flight = JSON.stringify(flight);
  }

  private async save(playerId: string, flight: Flight): Promise<void> {
    try {
      await this.store.saveFlight(playerId, flight);
    } catch (error) {
      console.error("Could not save flight", error);
    }
  }
}

function playerIdOf(client: Client): string | undefined {
  return (client.userData as { playerId: string } | undefined)?.playerId;
}

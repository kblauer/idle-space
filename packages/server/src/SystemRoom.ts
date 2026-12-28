import { createHash, randomUUID } from "node:crypto";
import { type Client, Room, ServerError } from "@colyseus/core";
import {
  CLOSE_REPLACED,
  findDestination,
  type JoinOptions,
  isToken,
  MSG,
  parkedAt,
  parkingSpot,
  planTrip,
  positionAt,
  START_DESTINATION_ID,
  STARTER_SHIP_SPEED,
  type TravelPlan,
} from "@idle/shared";
import { PointState, ShipState, SystemState } from "./state";
import type { PlayerRecord, PlayerStore } from "./store";

function freshPlayer(): PlayerRecord {
  const id = randomUUID();
  const start = findDestination(START_DESTINATION_ID)!;
  return {
    id,
    name: `Pilot-${id.slice(0, 5).toUpperCase()}`,
    travel: parkedAt(parkingSpot(start, id), start.id, Date.now()),
  };
}

/** One room per star system. Holds the ships of connected pilots. */
export class SystemRoom extends Room<{ state: SystemState }> {
  override state = new SystemState();
  override maxMessagesPerSecond = 20;

  private store!: PlayerStore;
  /** Player id -> the one connection that controls the ship. */
  private readonly pilots = new Map<string, Client>();
  /** Authoritative plans. The synced state holds a float32 copy for rendering. */
  private readonly plans = new Map<string, TravelPlan>();

  /** `store` comes from the room definition, which overrides client options. */
  override onCreate({ store }: { store: PlayerStore }) {
    this.store = store;
    this.onMessage(MSG.time, () => Date.now());
    this.onMessage(MSG.setCourse, (client, destinationId: unknown) => this.setCourse(client, destinationId));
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
    } else {
      this.plans.set(player.id, player.travel);
      this.state.ships.set(player.id, new ShipState({ name: player.name, ...toState(player.travel) }));
    }
    client.send("welcome", { playerId: player.id });
  }

  override onLeave(client: Client) {
    const playerId = playerIdOf(client);
    // A replaced connection must not remove the ship its successor controls.
    if (!playerId || this.pilots.get(playerId) !== client) return;
    this.pilots.delete(playerId);
    this.plans.delete(playerId);
    this.state.ships.delete(playerId);
  }

  private async setCourse(client: Client, destinationId: unknown): Promise<void> {
    const playerId = playerIdOf(client);
    const destination = findDestination(destinationId);
    if (!playerId || !destination || this.pilots.get(playerId) !== client) return;

    const current = this.plans.get(playerId);
    const ship = this.state.ships.get(playerId);
    if (!current || !ship || current.destinationId === destination.id) return;

    const now = Date.now();
    const plan = planTrip(
      positionAt(current, now),
      parkingSpot(destination, playerId),
      destination.id,
      STARTER_SHIP_SPEED,
      now,
    );
    this.plans.set(playerId, plan);
    ship.assign(toState(plan));
    // Saved on every command, so a crash or deploy does not lose trips.
    try {
      await this.store.saveTravel(playerId, plan);
    } catch (error) {
      console.error("Could not save travel plan", error);
    }
  }
}

function playerIdOf(client: Client): string | undefined {
  return (client.userData as { playerId: string } | undefined)?.playerId;
}

function toState(plan: TravelPlan) {
  return {
    destinationId: plan.destinationId,
    from: new PointState(plan.from),
    to: new PointState(plan.to),
    departAt: plan.departAt,
    arriveAt: plan.arriveAt,
  };
}

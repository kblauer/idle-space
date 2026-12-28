import { randomBytes } from "node:crypto";
import type { Server } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import { CLOSE_REPLACED, type Flight, GALAXY_ROOM, MSG } from "@idle/shared";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { MemoryPlayerStore } from "../src/store";

const PORT = 25_670;
const url = `http://localhost:${PORT}`;
let server: Server;

beforeAll(async () => {
  server = createApp({ store: new MemoryPlayerStore() });
  await server.listen(PORT);
});
afterAll(() => server.gracefullyShutdown(false));

const newToken = () => randomBytes(32).toString("hex");

async function join(token: string): Promise<{ room: Room; playerId: string }> {
  const room: Room = await new Client(url).joinOrCreate(GALAXY_ROOM, { token });
  room.reconnection.enabled = false;
  const { playerId } = await new Promise<{ playerId: string }>((resolve) => {
    room.onMessage("welcome", resolve);
  });
  await vi.waitFor(() => expect(room.state.ships?.get(playerId)).toBeDefined());
  return { room, playerId };
}

const flightOf = (room: Room, playerId: string): Flight => JSON.parse(room.state.ships.get(playerId).flight);

it("shows pilots each other's trips", async () => {
  const a = await join(newToken());
  const b = await join(newToken());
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

it("resumes the same trip after reconnecting", async () => {
  const token = newToken();
  const first = await join(token);
  first.room.send(MSG.setCourse, "verdance");
  await vi.waitFor(() => expect(flightOf(first.room, first.playerId).destinationId).toBe("verdance"));
  const flight = flightOf(first.room, first.playerId);
  await first.room.leave();

  const second = await join(token);
  expect(second.playerId).toBe(first.playerId);
  expect(flightOf(second.room, second.playerId)).toEqual(flight);
  await second.room.leave();
});

it("hands the ship to the newest connection of a pilot", async () => {
  const token = newToken();
  const first = await join(token);
  const closed = new Promise<number>((resolve) => {
    first.room.onLeave((code) => resolve(code));
  });
  const second = await join(token);
  expect(await closed).toBe(CLOSE_REPLACED);
  second.room.send(MSG.setCourse, "drift");
  await vi.waitFor(() => expect(flightOf(second.room, second.playerId).destinationId).toBe("drift"));
  await second.room.leave();
});

it("lets go of the helm when the pilot leaves", async () => {
  const token = newToken();
  const first = await join(token);
  // Cancelling the undocking is the quickest way out of the berth.
  first.room.send(MSG.undock);
  await vi.waitFor(() => expect(flightOf(first.room, first.playerId).destinationId).toBeNull());
  first.room.send(MSG.helm, { heading: { x: 0, y: 1, z: 0 }, throttle: 1 });
  await vi.waitFor(() => expect(flightOf(first.room, first.playerId).legs[0]).toMatchObject({ throttle: 1 }));
  await first.room.leave();

  const second = await join(token);
  expect(flightOf(second.room, second.playerId).legs[0]).toMatchObject({ mode: "helm", throttle: 0 });
  await second.room.leave();
});

it("ignores invalid orders", async () => {
  const { room, playerId } = await join(newToken());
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

it("rejects malformed tokens and private rooms", async () => {
  const client = new Client(url);
  await expect(client.joinOrCreate(GALAXY_ROOM, { token: "nope" })).rejects.toThrow();
  await expect(client.joinOrCreate(GALAXY_ROOM)).rejects.toThrow();
  await expect(client.create(GALAXY_ROOM, { token: newToken() })).rejects.toThrow();
});

it("hides storage errors from clients", async () => {
  const load = vi.spyOn(MemoryPlayerStore.prototype, "loadOrCreate").mockRejectedValue(new Error("secret query"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(new Client(url).joinOrCreate(GALAXY_ROOM, { token: newToken() })).rejects.toThrow(
      /^Could not load pilot$/,
    );
  } finally {
    load.mockRestore();
    log.mockRestore();
  }
});

it("reports health", async () => {
  const response = await fetch(`${url}/health`);
  expect(response.status).toBe(200);
});

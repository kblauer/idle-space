import { existsSync } from "node:fs";
import path from "node:path";
import { matchMaker, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GALAXY_ROOM } from "@idle/shared";
import express from "express";
import { serveAccounts } from "./account";
import type { Auth } from "./auth";
import { GalaxyRoom } from "./GalaxyRoom";
import type { PlayerStore } from "./store";

/** A factory with a part on every square needs most of this. */
const MAX_MESSAGE_BYTES = 24 * 1024;

export interface AppOptions {
  store: PlayerStore;
  auth: Auth;
  /** Folder with the built client. Skipped when missing, as in development. */
  clientDir?: string;
}

export function createApp({ store, auth, clientDir }: AppOptions): Server {
  // Clients may only join the shared room, not spawn private copies of it.
  matchMaker.controller.exposedMethods = ["joinOrCreate"];

  const server = new Server({
    greet: false,
    transport: new WebSocketTransport({ maxPayload: MAX_MESSAGE_BYTES }),
    express: (app) => {
      app.get("/health", async (_req, res) => {
        try {
          await store.check();
          res.json({ status: "ok" });
        } catch (error) {
          console.error("Health check failed", error);
          res.status(503).json({ status: "unavailable" });
        }
      });

      serveAccounts(app, auth, store);

      if (clientDir && existsSync(clientDir)) {
        // Hashed file names never change content; everything else must revalidate.
        app.use("/assets", express.static(path.join(clientDir, "assets"), { immutable: true, maxAge: "1y" }));
        app.use(express.static(clientDir));
      }
    },
  });
  server.define(GALAXY_ROOM, GalaxyRoom, { store, auth });
  server.onShutdown(() => store.close());
  return server;
}

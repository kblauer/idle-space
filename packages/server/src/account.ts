import { type Account, type NameResult, parseName } from "@idle/shared";
import { toNodeHandler } from "better-auth/node";
import express, { type Application, type Response } from "express";
import type { Auth } from "./auth";
import type { PlayerStore } from "./store";

/** Signing in, and choosing the first username. Everything after that goes through the room. */
export function serveAccounts(app: Application, auth: Auth, store: PlayerStore): void {
  // Before any body parser, because it reads the request itself.
  app.all("/api/auth/*splat", toNodeHandler(auth.handler));

  app.get("/api/account", async (req, res) => {
    try {
      const userId = await auth.userIdOf(req.headers);
      const name = userId && (await store.load(userId))?.name;
      res.set("Cache-Control", "no-store");
      res.json({ signedIn: !!userId, name: name || null, ...auth.methods } satisfies Account);
    } catch (error) {
      console.error("Could not load account", error);
      res.status(503).end();
    }
  });

  // JSON only: other sites cannot send that without permission.
  app.post("/api/pilot", express.json({ limit: "1kb" }), async (req, res) => {
    const reply = (status: number, result: NameResult): Response => res.status(status).json({ result });
    try {
      const userId = await auth.userIdOf(req.headers);
      if (!userId) return reply(401, "failed");
      const name = parseName((req.body as { name?: unknown } | undefined)?.name);
      if (!name) return reply(400, "invalid");
      return (await store.create(userId, name)) ? reply(200, "ok") : reply(409, "taken");
    } catch (error) {
      console.error("Could not create pilot", error);
      return reply(503, "failed");
    }
  });
}

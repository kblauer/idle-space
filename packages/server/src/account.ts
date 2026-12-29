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
      const user = await auth.userOf(req.headers);
      const name = user && (await store.load(user.id))?.name;
      res.set("Cache-Control", "no-store");
      res.json({ signedIn: !!user, name: name || null, debug: !!user?.debug, ...auth.methods } satisfies Account);
    } catch (error) {
      console.error("Could not load account", error);
      res.status(503).end();
    }
  });

  // JSON only: other sites cannot send that without permission.
  app.post("/api/pilot", express.json({ limit: "1kb" }), async (req, res) => {
    const reply = (status: number, result: NameResult): Response => res.status(status).json({ result });
    try {
      const user = await auth.userOf(req.headers);
      if (!user) return reply(401, "failed");
      const name = parseName((req.body as { name?: unknown } | undefined)?.name);
      if (!name) return reply(400, "invalid");
      return (await store.create(user.id, name)) ? reply(200, "ok") : reply(409, "taken");
    } catch (error) {
      console.error("Could not create pilot", error);
      return reply(503, "failed");
    }
  });
}

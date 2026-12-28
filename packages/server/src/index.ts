import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { PostgresPlayerStore } from "./db/postgresStore";
import { applyMigrations } from "./migrations";
import { MemoryPlayerStore, type PlayerStore } from "./store";

async function createStore(): Promise<PlayerStore> {
  const url = process.env.DATABASE_URL;
  if (url) {
    // Before listening: if this fails, the process exits and the deploy is rejected.
    await applyMigrations(url);
    return new PostgresPlayerStore(url);
  }
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production");
  console.warn("DATABASE_URL is not set: players are kept in memory only");
  return new MemoryPlayerStore();
}

const port = Number(process.env.PORT ?? 2567);
const clientDir = process.env.CLIENT_DIR ?? fileURLToPath(new URL("../../client/dist", import.meta.url));

await createApp({ store: await createStore(), clientDir }).listen(port);
console.log(`Server listening on port ${port}`);

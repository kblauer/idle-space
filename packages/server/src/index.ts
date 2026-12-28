import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { readAuthOptions } from "./config";
import { type Database, openDatabase } from "./db/database";
import { PostgresPlayerStore } from "./db/postgresStore";
import { applyMigrations } from "./migrations";
import { MemoryPlayerStore } from "./store";

async function connectDatabase(): Promise<Database | undefined> {
  const url = process.env.DATABASE_URL;
  if (url) {
    // Before listening: if this fails, the process exits and the deploy is rejected.
    await applyMigrations(url);
    return openDatabase(url);
  }
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production");
  console.warn("DATABASE_URL is not set: accounts and pilots are kept in memory only");
  return undefined;
}

const authOptions = readAuthOptions(process.env);
const db = await connectDatabase();
const store = db ? new PostgresPlayerStore(db) : new MemoryPlayerStore();
const auth = createAuth({ ...authOptions, db });
const port = Number(process.env.PORT ?? 2567);
const clientDir = process.env.CLIENT_DIR ?? fileURLToPath(new URL("../../client/dist", import.meta.url));

await createApp({ store, auth, clientDir }).listen(port);
console.log(`Server listening on port ${port}`);

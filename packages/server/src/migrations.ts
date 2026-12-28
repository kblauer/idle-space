import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Brings the database up to date. Does nothing when it already is. */
export async function applyMigrations(url: string): Promise<void> {
  const client = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    // Resolves to packages/server/drizzle from both src/ and dist/.
    await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
    console.log("Database schema is up to date");
  } finally {
    await client.end();
  }
}

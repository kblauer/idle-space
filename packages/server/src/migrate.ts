// Command line entry point for `pnpm db:migrate`. The server also migrates on startup.
import { applyMigrations } from "./migrations";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required to run migrations");
await applyMigrations(url);

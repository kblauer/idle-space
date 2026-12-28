import type { Flight } from "@idle/shared";
import { sql } from "drizzle-orm";
import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const players = pgTable("players", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** SHA-256 of the pilot's secret token. The token itself is never stored. */
  tokenHash: text("token_hash").notNull().unique(),
  name: text("name").notNull(),
  /**
   * Unused. The default is a parked ship that the previous version can load, in
   * case it still serves players or is rolled back to. Drop it in a later release.
   */
  legacyTravel: jsonb("travel")
    .notNull()
    .default(
      sql`'{"destinationId":"haven","from":{"x":0,"y":1,"z":70},"to":{"x":0,"y":1,"z":70},"departAt":0,"arriveAt":0}'::jsonb`,
    ),
  flight: jsonb("flight").$type<Flight>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

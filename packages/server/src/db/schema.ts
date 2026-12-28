import type { TravelPlan } from "@idle/shared";
import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const players = pgTable("players", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** SHA-256 of the pilot's secret token. The token itself is never stored. */
  tokenHash: text("token_hash").notNull().unique(),
  name: text("name").notNull(),
  travel: jsonb("travel").$type<TravelPlan>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

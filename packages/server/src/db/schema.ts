import { type Assets, type Cargo, type Flight, type Layout, type MiningJob, NO_ASSETS } from "@idle/shared";
import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });

// The four auth tables belong to Better Auth. Their properties must keep the names it expects.
export const authUsers = pgTable("auth_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  isAnonymous: boolean("is_anonymous").default(false),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" });

export const authSessions = pgTable("auth_sessions", {
  id: text("id").primaryKey(),
  userId: userId(),
  token: text("token").notNull().unique(),
  expiresAt: time("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const authAccounts = pgTable("auth_accounts", {
  id: text("id").primaryKey(),
  userId: userId(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: time("access_token_expires_at"),
  refreshTokenExpiresAt: time("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const authVerifications = pgTable("auth_verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null for pilots from before accounts existed. They can no longer be used. */
    userId: text("user_id")
      .unique()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    /** Unused, like `legacyTravel`: only the previous version identifies pilots by it. */
    legacyTokenHash: text("token_hash").unique(),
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
    credits: bigint("credits", { mode: "number" }).notNull().default(0),
    cargo: jsonb("cargo").$type<Cargo>().notNull().default({}),
    mining: jsonb("mining").$type<MiningJob>(),
    ship: text("ship").$type<Assets["ship"]>().notNull().default("wayfarer"),
    fitting: jsonb("fitting").$type<Assets["fitting"]>().notNull().default([]),
    stations: jsonb("stations").$type<Assets["stations"]>().notNull().default({}),
    contracts: jsonb("contracts").$type<Assets["contracts"]>().notNull().default(NO_ASSETS.contracts),
    /** Grows with every save. */
    revision: integer("revision").notNull().default(0),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Pilots without an account do not block names.
    uniqueIndex("players_username_unique")
      .on(sql`lower(${table.name})`)
      .where(sql`${table.userId} is not null`),
  ],
);

export const blueprints = pgTable(
  "blueprints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    parts: jsonb("parts").$type<Layout>().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [index("blueprints_player_id").on(table.playerId)],
);

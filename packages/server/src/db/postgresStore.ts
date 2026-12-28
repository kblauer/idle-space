import type { TravelPlan } from "@idle/shared";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { PlayerRecord, PlayerStore } from "../store";
import { players } from "./schema";

const columns = { id: players.id, name: players.name, travel: players.travel };

export class PostgresPlayerStore implements PlayerStore {
  private readonly client: postgres.Sql;
  private readonly db;

  constructor(url: string) {
    this.client = postgres(url, { max: 10, connect_timeout: 10 });
    this.db = drizzle(this.client);
  }

  async loadOrCreate(tokenHash: string, fresh: PlayerRecord): Promise<PlayerRecord> {
    // Insert first: two simultaneous first contacts must end up with one pilot.
    const [created] = await this.db
      .insert(players)
      .values({ ...fresh, tokenHash })
      .onConflictDoNothing({ target: players.tokenHash })
      .returning(columns);
    if (created) return created;

    const [existing] = await this.db.select(columns).from(players).where(eq(players.tokenHash, tokenHash));
    if (!existing) throw new Error("Player vanished between insert and select");
    return existing;
  }

  async saveTravel(playerId: string, travel: TravelPlan): Promise<void> {
    await this.db
      .update(players)
      .set({ travel })
      .where(and(eq(players.id, playerId), sql`(${players.travel}->>'departAt')::bigint <= ${travel.departAt}`));
  }

  async check(): Promise<void> {
    // Reads the real table, so a missing migration counts as unhealthy.
    await this.db.select(columns).from(players).limit(1);
  }

  async close(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}

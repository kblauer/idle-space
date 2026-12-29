import { type Blueprint, BLUEPRINT_LIMIT } from "@idle/shared";
import { and, asc, eq, lt } from "drizzle-orm";
import type { PlayerProgress, PlayerRecord, PlayerStore } from "../store";
import type { Database } from "./database";
import { blueprints, players } from "./schema";

const columns = {
  id: players.id,
  name: players.name,
  flight: players.flight,
  credits: players.credits,
  cargo: players.cargo,
  mining: players.mining,
  ship: players.ship,
  fitting: players.fitting,
  stations: players.stations,
  contracts: players.contracts,
  revision: players.revision,
};
const blueprintColumns = { id: blueprints.id, name: blueprints.name, parts: blueprints.parts };
const UNIQUE_VIOLATION = "23505";

export class PostgresPlayerStore implements PlayerStore {
  constructor(private readonly db: Database) {}

  async load(userId: string): Promise<PlayerRecord | null> {
    const [player] = await this.db.select(columns).from(players).where(eq(players.userId, userId));
    return player ?? null;
  }

  async create(userId: string, name: string): Promise<PlayerRecord | null> {
    // Insert first: of two simultaneous attempts, for the same user or the same name, one must win.
    const [created] = await this.db.insert(players).values({ userId, name }).onConflictDoNothing().returning(columns);
    return created ?? this.load(userId);
  }

  async rename(playerId: string, name: string): Promise<boolean> {
    try {
      await this.db.update(players).set({ name }).where(eq(players.id, playerId));
      return true;
    } catch (error) {
      if (((error as Error).cause as { code?: string } | undefined)?.code === UNIQUE_VIOLATION) return false;
      throw error;
    }
  }

  async save(playerId: string, progress: PlayerProgress): Promise<void> {
    await this.db
      .update(players)
      .set(progress)
      .where(and(eq(players.id, playerId), lt(players.revision, progress.revision)));
  }

  async blueprints(playerId: string): Promise<Blueprint[]> {
    return this.db
      .select(blueprintColumns)
      .from(blueprints)
      .where(eq(blueprints.playerId, playerId))
      .orderBy(asc(blueprints.createdAt));
  }

  async saveBlueprint(playerId: string, { name, parts }: Omit<Blueprint, "id">): Promise<Blueprint | null> {
    // Simultaneous attempts can exceed the limit by a few, which does no harm.
    if ((await this.db.$count(blueprints, eq(blueprints.playerId, playerId))) >= BLUEPRINT_LIMIT) return null;
    const [saved] = await this.db.insert(blueprints).values({ playerId, name, parts }).returning(blueprintColumns);
    return saved!;
  }

  async deleteBlueprint(playerId: string, id: string): Promise<void> {
    await this.db.delete(blueprints).where(and(eq(blueprints.id, id), eq(blueprints.playerId, playerId)));
  }

  async check(): Promise<void> {
    // Reads the real tables, so a missing migration counts as unhealthy.
    await this.db.select(columns).from(players).limit(1);
    await this.db.select(blueprintColumns).from(blueprints).limit(1);
  }

  async close(): Promise<void> {
    await this.db.$client.end({ timeout: 5 });
  }
}

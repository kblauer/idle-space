import { randomUUID } from "node:crypto";
import { type Assets, type Blueprint, BLUEPRINT_LIMIT, type Flight, NO_ASSETS } from "@idle/shared";

/** Everything that changes during play. Saved as a whole, so that ore and credits always match. */
export interface PlayerProgress extends Assets {
  /** Null until the first order. */
  flight: Flight | null;
  /** Grows with every save. */
  revision: number;
}

export interface PlayerRecord extends PlayerProgress {
  id: string;
  name: string;
}

/** Usernames are unique regardless of case. */
export interface PlayerStore {
  /** Null when the user has not chosen a username yet. */
  load(userId: string): Promise<PlayerRecord | null>;
  /** Returns the user's pilot, which may exist already, or null if the name is taken. */
  create(userId: string, name: string): Promise<PlayerRecord | null>;
  /** False if the name is taken. */
  rename(playerId: string, name: string): Promise<boolean>;
  /** Ignores revisions older than the stored one, so out-of-order writes are harmless. */
  save(playerId: string, progress: PlayerProgress): Promise<void>;
  /** Oldest first. */
  blueprints(playerId: string): Promise<Blueprint[]>;
  /** Null when the pilot has as many as allowed. */
  saveBlueprint(playerId: string, blueprint: Omit<Blueprint, "id">): Promise<Blueprint | null>;
  /** Does nothing unless it belongs to the pilot. */
  deleteBlueprint(playerId: string, id: string): Promise<void>;
  /** Rejects when the store is unusable. */
  check(): Promise<void>;
  close(): Promise<void>;
}

/** Development and test store. Everything is lost when the process exits. */
export class MemoryPlayerStore implements PlayerStore {
  private readonly byUser = new Map<string, PlayerRecord>();
  private readonly byPilot = new Map<string, Blueprint[]>();

  async load(userId: string): Promise<PlayerRecord | null> {
    const record = this.byUser.get(userId);
    return record ? { ...record } : null;
  }

  async create(userId: string, name: string): Promise<PlayerRecord | null> {
    const existing = await this.load(userId);
    if (existing || this.isTaken(name)) return existing;
    const id = randomUUID();
    this.byUser.set(userId, { ...NO_ASSETS, id, name, flight: null, revision: 0 });
    return this.load(userId);
  }

  async rename(playerId: string, name: string): Promise<boolean> {
    if (this.isTaken(name, playerId)) return false;
    const record = this.find(playerId);
    if (record) record.name = name;
    return true;
  }

  async save(playerId: string, progress: PlayerProgress): Promise<void> {
    const record = this.find(playerId);
    if (record && record.revision < progress.revision) Object.assign(record, progress);
  }

  async blueprints(playerId: string): Promise<Blueprint[]> {
    return this.byPilot.get(playerId) ?? [];
  }

  async saveBlueprint(playerId: string, blueprint: Omit<Blueprint, "id">): Promise<Blueprint | null> {
    const others = await this.blueprints(playerId);
    if (others.length >= BLUEPRINT_LIMIT) return null;
    const saved = { id: randomUUID(), ...blueprint };
    this.byPilot.set(playerId, [...others, saved]);
    return saved;
  }

  async deleteBlueprint(playerId: string, id: string): Promise<void> {
    this.byPilot.set(playerId, (await this.blueprints(playerId)).filter((blueprint) => blueprint.id !== id));
  }

  async check(): Promise<void> {}
  async close(): Promise<void> {}

  private find(playerId: string): PlayerRecord | undefined {
    return [...this.byUser.values()].find(({ id }) => id === playerId);
  }

  private isTaken(name: string, exceptId?: string): boolean {
    return [...this.byUser.values()].some(
      (record) => record.id !== exceptId && record.name.toLowerCase() === name.toLowerCase(),
    );
  }
}

import type { TravelPlan } from "@idle/shared";

export interface PlayerRecord {
  id: string;
  name: string;
  travel: TravelPlan;
}

export interface PlayerStore {
  /** Returns the pilot for this token hash, creating it with `fresh` on first contact. */
  loadOrCreate(tokenHash: string, fresh: PlayerRecord): Promise<PlayerRecord>;
  /** Ignores plans older than the stored one, so out-of-order writes are harmless. */
  saveTravel(playerId: string, travel: TravelPlan): Promise<void>;
  /** Rejects when the store is unusable. */
  check(): Promise<void>;
  close(): Promise<void>;
}

/** Development and test store. Everything is lost when the process exits. */
export class MemoryPlayerStore implements PlayerStore {
  private readonly byToken = new Map<string, PlayerRecord>();

  async loadOrCreate(tokenHash: string, fresh: PlayerRecord): Promise<PlayerRecord> {
    let record = this.byToken.get(tokenHash);
    if (!record) {
      record = { ...fresh };
      this.byToken.set(tokenHash, record);
    }
    return { ...record };
  }

  async saveTravel(playerId: string, travel: TravelPlan): Promise<void> {
    for (const record of this.byToken.values()) {
      if (record.id === playerId && record.travel.departAt <= travel.departAt) record.travel = travel;
    }
  }

  async check(): Promise<void> {}
  async close(): Promise<void> {}
}

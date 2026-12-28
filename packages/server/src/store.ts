import type { Flight } from "@idle/shared";

export interface PlayerRecord {
  id: string;
  name: string;
  /** Null until the first order, and for pilots from before flights existed. */
  flight: Flight | null;
}

export interface PlayerStore {
  /** Returns the pilot for this token hash, creating it with `fresh` on first contact. */
  loadOrCreate(tokenHash: string, fresh: PlayerRecord): Promise<PlayerRecord>;
  /** Ignores flights older than the stored one, so out-of-order writes are harmless. */
  saveFlight(playerId: string, flight: Flight): Promise<void>;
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

  async saveFlight(playerId: string, flight: Flight): Promise<void> {
    for (const record of this.byToken.values()) {
      if (record.id !== playerId) continue;
      if (!record.flight || record.flight.legs[0]!.departAt <= flight.legs[0]!.departAt) record.flight = flight;
    }
  }

  async check(): Promise<void> {}
  async close(): Promise<void> {}
}

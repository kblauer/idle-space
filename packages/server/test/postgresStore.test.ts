import { randomBytes, randomUUID } from "node:crypto";
import { findPlace, parkedAt } from "@idle/shared";
import { afterAll, describe, expect, it } from "vitest";
import { PostgresPlayerStore } from "../src/db/postgresStore";

// Needs a migrated database. CI always sets this.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("PostgresPlayerStore", () => {
  const store = new PostgresPlayerStore(url ?? "postgres://unused");
  afterAll(() => store.close());

  const fresh = () => ({ id: randomUUID(), name: "Pilot-TEST", flight: null });

  it("creates one pilot for simultaneous first contacts", async () => {
    const hash = randomBytes(32).toString("hex");
    const [a, b] = await Promise.all([store.loadOrCreate(hash, fresh()), store.loadOrCreate(hash, fresh())]);
    expect(a).toEqual(b);
    expect(a.flight).toBeNull();
  });

  it("keeps the newest flight when writes arrive out of order", async () => {
    const hash = randomBytes(32).toString("hex");
    const player = await store.loadOrCreate(hash, fresh());
    const older = parkedAt(findPlace("cinder")!, player.id, 2_000);
    const newer = parkedAt(findPlace("drift")!, player.id, 3_000);
    await store.saveFlight(player.id, newer);
    await store.saveFlight(player.id, older);
    expect((await store.loadOrCreate(hash, fresh())).flight).toEqual(newer);
  });
});

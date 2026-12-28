import { randomBytes, randomUUID } from "node:crypto";
import { parkedAt, planTrip } from "@idle/shared";
import { afterAll, describe, expect, it } from "vitest";
import { PostgresPlayerStore } from "../src/db/postgresStore";

// Needs a migrated database. CI always sets this.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("PostgresPlayerStore", () => {
  const store = new PostgresPlayerStore(url ?? "postgres://unused");
  afterAll(() => store.close());

  const origin = { x: 1.5, y: 0, z: 0 };
  const fresh = () => ({ id: randomUUID(), name: "Pilot-TEST", travel: parkedAt(origin, "haven", 1_000) });

  it("creates one pilot for simultaneous first contacts", async () => {
    const hash = randomBytes(32).toString("hex");
    const [a, b] = await Promise.all([store.loadOrCreate(hash, fresh()), store.loadOrCreate(hash, fresh())]);
    expect(a).toEqual(b);
  });

  it("keeps the newest plan when writes arrive out of order", async () => {
    const hash = randomBytes(32).toString("hex");
    const player = await store.loadOrCreate(hash, fresh());
    const older = planTrip(origin, { x: 9, y: 0, z: 0 }, "cinder", 1, 2_000);
    const newer = planTrip(origin, { x: 0, y: 0, z: 9 }, "drift", 1, 3_000);
    await store.saveTravel(player.id, newer);
    await store.saveTravel(player.id, older);
    expect((await store.loadOrCreate(hash, fresh())).travel).toEqual(newer);
  });
});

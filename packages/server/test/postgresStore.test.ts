import { randomUUID } from "node:crypto";
import { NO_ASSETS } from "@idle/shared";
import type { PlayerProgress } from "../src/store";
import { afterAll, describe, expect, it } from "vitest";
import { createAuth } from "../src/auth";
import { openDatabase } from "../src/db/database";
import { PostgresPlayerStore } from "../src/db/postgresStore";

// Needs a migrated database. CI always sets this.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("PostgresPlayerStore", () => {
  const db = openDatabase(url ?? "postgres://unused");
  const store = new PostgresPlayerStore(db);
  const baseURL = "http://localhost";
  const auth = createAuth({ baseURL, secret: "a-secret-that-is-only-used-in-tests", guests: true, debuggers: [], db });
  afterAll(() => store.close());

  const newName = () => randomUUID().slice(0, 13);
  /** Signs in like a browser would, which also covers the auth tables. */
  async function newUser(): Promise<string> {
    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-in/anonymous`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: baseURL },
        body: "{}",
      }),
    );
    const cookie = response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    return (await auth.userOf(new Headers({ cookie })))!.id;
  }

  it("creates one pilot for simultaneous attempts", async () => {
    const userId = await newUser();
    expect(await store.load(userId)).toBeNull();
    const [a, b] = await Promise.all([store.create(userId, newName()), store.create(userId, newName())]);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
    expect(a).toMatchObject({ ...NO_ASSETS, flight: null, revision: 0 });
  });

  it("keeps usernames unique regardless of case", async () => {
    const name = newName();
    const first = (await store.create(await newUser(), name))!;
    const userId = await newUser();
    expect(await store.create(userId, name.toUpperCase())).toBeNull();
    const second = (await store.create(userId, newName()))!;
    expect(await store.rename(second.id, name.toUpperCase())).toBe(false);
    expect(await store.rename(first.id, name.toUpperCase())).toBe(true);
  });

  it("keeps the newest progress when writes arrive out of order", async () => {
    const userId = await newUser();
    const { id } = (await store.create(userId, newName()))!;
    const older: PlayerProgress = { ...NO_ASSETS, flight: null, credits: 1, revision: 1 };
    const newer: PlayerProgress = {
      flight: null,
      credits: 3_000_000_000,
      cargo: {},
      mining: { rockId: "drift:0", startAt: 1, endAt: 2 },
      ship: "halberd",
      fitting: [{ module: "cargoPod", x: 3, y: 5, turns: 0 }],
      stations: { haven: { storage: { steel: 1.5 }, factories: [{ layout: [] }], since: 5 } },
      contracts: { active: [], taken: ["1:haven:hunt:0"], battle: null, repairedAt: 7 },
      revision: 2,
    };
    await store.save(id, newer);
    await store.save(id, older);
    expect(await store.load(userId)).toMatchObject(newer);
  });

  it("keeps blueprints for the pilot who saved them", async () => {
    const { id } = (await store.create(await newUser(), newName()))!;
    const other = (await store.create(await newUser(), newName()))!;
    const parts = [{ kind: "belt", x: 0, y: 0, direction: 0, item: null }] as const;
    const first = (await store.saveBlueprint(id, { name: "First", parts }))!;
    const second = (await store.saveBlueprint(id, { name: "Second", parts }))!;
    await store.deleteBlueprint(other.id, first.id);
    expect(await store.blueprints(id)).toEqual([first, second]);
    await store.deleteBlueprint(id, first.id);
    expect(await store.blueprints(id)).toEqual([second]);
  });
});

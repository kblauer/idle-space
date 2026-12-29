import { expect, it } from "vitest";
import { mayDebug } from "../src/auth";
import { readAuthOptions } from "../src/config";

const live = {
  NODE_ENV: "production",
  RAILWAY_ENVIRONMENT_ID: "x",
  RAILWAY_PUBLIC_DOMAIN: "game.example",
  AUTH_SECRET: "s",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
};

it("offers only Google on the live site", () => {
  expect(readAuthOptions(live)).toEqual({
    baseURL: "https://game.example",
    secret: "s",
    google: { clientId: "id", clientSecret: "secret" },
    guests: false,
    debuggers: [],
  });
  expect(() => readAuthOptions({ ...live, GUEST_LOGIN: "true" })).toThrow(/GUEST_LOGIN/);
});

it("refuses to start in production without its settings", () => {
  for (const name of ["AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RAILWAY_PUBLIC_DOMAIN"]) {
    expect(() => readAuthOptions({ ...live, [name]: undefined })).toThrow(/required/);
  }
});

it("lets guests in during development", () => {
  expect(readAuthOptions({})).toMatchObject({ guests: true, google: undefined, debuggers: "everyone" });
});

it("lets only listed addresses debug", () => {
  const DEBUG_EMAILS = " Dev@Example.com, ,second@example.com";
  const debuggers = ["dev@example.com", "second@example.com"];
  expect(readAuthOptions({ ...live, DEBUG_EMAILS })).toMatchObject({ debuggers });
  expect(readAuthOptions({ DEBUG_EMAILS })).toMatchObject({ debuggers });
  expect(mayDebug(debuggers, { email: "dev@example.com", emailVerified: true })).toBe(true);
  expect(mayDebug(debuggers, { email: "dev@example.com", emailVerified: false })).toBe(false);
  expect(mayDebug(debuggers, { email: "other@example.com", emailVerified: true })).toBe(false);
});

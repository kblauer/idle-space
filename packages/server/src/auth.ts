import type { IncomingHttpHeaders } from "node:http";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { memoryAdapter } from "better-auth/adapters/memory";
import { fromNodeHeaders } from "better-auth/node";
import { anonymous } from "better-auth/plugins";
import type { Database } from "./db/database";
import { authAccounts, authSessions, authUsers, authVerifications } from "./db/schema";

export interface AuthOptions {
  /** Where players open the game. Google sends them back to it. */
  baseURL: string;
  secret: string;
  google?: { clientId: string; clientSecret: string };
  /** Lets anyone play without an account. For development and tests only. */
  guests: boolean;
  /** Who may use the debug window: verified email addresses in lower case. */
  debuggers: "everyone" | readonly string[];
  /** Further addresses the game is opened from. */
  trustedOrigins?: string[];
  /** Accounts are kept in memory without it. */
  db?: Database;
}

export interface User {
  id: string;
  debug: boolean;
}

export function mayDebug(
  debuggers: AuthOptions["debuggers"],
  { email, emailVerified }: { email: string; emailVerified: boolean },
): boolean {
  return debuggers === "everyone" || (emailVerified && debuggers.includes(email.toLowerCase()));
}

export type Auth = ReturnType<typeof createAuth>;

export function createAuth({ baseURL, secret, google, guests, debuggers, trustedOrigins, db }: AuthOptions) {
  const auth = betterAuth({
    baseURL,
    secret,
    trustedOrigins,
    database: db
      ? drizzleAdapter(db, {
          provider: "pg",
          schema: { user: authUsers, session: authSessions, account: authAccounts, verification: authVerifications },
        })
      : memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    socialProviders: google && { google: { ...google, prompt: "select_account" } },
    plugins: guests ? [anonymous()] : [],
    session: { expiresIn: 60 * 60 * 24 * 30 },
    account: { encryptOAuthTokens: true },
    // Tests sign in many guests from one address.
    rateLimit: guests ? { enabled: false } : undefined,
    // Set by Railway's proxy. Clients can forge the usual X-Forwarded-For.
    advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip"] } },
    telemetry: { enabled: false },
  } satisfies BetterAuthOptions);

  return {
    handler: auth.handler,
    methods: { google: !!google, guest: guests },
    /** The user that a request's session cookie belongs to. */
    async userOf(headers: Headers | IncomingHttpHeaders): Promise<User | null> {
      const session = await auth.api.getSession({
        headers: headers instanceof Headers ? headers : fromNodeHeaders(headers),
      });
      if (!session) return null;
      return { id: session.user.id, debug: mayDebug(debuggers, session.user) };
    },
  };
}

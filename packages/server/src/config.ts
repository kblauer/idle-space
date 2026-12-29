import type { AuthOptions } from "./auth";

type Env = Record<string, string | undefined>;

/** Reads the sign-in settings. Throws when production lacks one, so that the deploy is rejected. */
export function readAuthOptions(env: Env): Omit<AuthOptions, "db"> {
  const production = env.NODE_ENV === "production";
  const guests = env.GUEST_LOGIN ? env.GUEST_LOGIN === "true" : !production;
  if (guests && env.RAILWAY_ENVIRONMENT_ID) throw new Error("GUEST_LOGIN must not be used on the live site");

  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  const google = clientId && clientSecret ? { clientId, clientSecret } : undefined;
  if (!google && !guests) throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production");

  const listed = (env.DEBUG_EMAILS ?? "").toLowerCase().split(",").flatMap((email) => email.trim() || []);
  // Guests have no email address, and are never let in on the live site.
  const debuggers = guests && listed.length === 0 ? "everyone" : listed;

  if (!production) {
    return {
      // The address of the Vite server, which passes /api on to this one.
      baseURL: env.BASE_URL ?? "http://localhost:5173",
      trustedOrigins: ["http://*:5173"],
      secret: env.AUTH_SECRET ?? "only-for-development-on-this-machine",
      google,
      guests,
      debuggers,
    };
  }
  const baseURL = env.BASE_URL ?? (env.RAILWAY_PUBLIC_DOMAIN && `https://${env.RAILWAY_PUBLIC_DOMAIN}`);
  if (!baseURL) throw new Error("BASE_URL is required in production");
  if (!env.AUTH_SECRET) throw new Error("AUTH_SECRET is required in production");
  return { baseURL, secret: env.AUTH_SECRET, google, guests, debuggers };
}

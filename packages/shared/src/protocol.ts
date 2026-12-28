import type { Assets } from "./mining";
import type { Vec3 } from "./vec";

/** One room holds every pilot in the galaxy. Clients show the ships in their own system. */
export const GALAXY_ROOM = "galaxy";

export const MSG = {
  /** Client -> server. Payload: place id. For another system, the id of its star. */
  setCourse: "setCourse",
  /** Client -> server. Payload: id of the ship to fly to. */
  approach: "approach",
  /** Client -> server. Payload: `HelmOrder`. Takes over from the autopilot. */
  helm: "helm",
  /** Client -> server. Payload: rock id. Flies there first if it is out of range. */
  mine: "mine",
  /** Client -> server. Payload: `Cargo`, what to sell to the station the ship is docked at. */
  sell: "sell",
  /** Client -> server. Cancels the trip and brakes, or stops mining. Ignored once a drive is engaged. */
  stop: "stop",
  /** Client -> server. Leaves the station and waits outside its entrance. */
  undock: "undock",
  /** Client -> server request. Replies with the server time in epoch ms. */
  time: "time",
  /** Client -> server request. Payload: the new username. Replies with a `NameResult`. */
  rename: "rename",
  /** Server -> client. First message after joining: `Welcome`. */
  welcome: "welcome",
  /** Server -> client. Payload: the pilot's own `Assets`, whenever they change. */
  assets: "assets",
} as const;

/** What the pilot asks for. The server derives the resulting movement. */
export interface HelmOrder {
  heading: Vec3;
  /** 0 to 1. */
  throttle: number;
}

/** Returns a safe order, or undefined for anything malformed. */
export function parseHelmOrder(value: unknown): HelmOrder | undefined {
  const { heading, throttle } = (value ?? {}) as { heading?: Partial<Vec3> | null; throttle?: unknown };
  const { x, y, z } = heading ?? {};
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z) || !isFiniteNumber(throttle)) return undefined;
  const size = Math.hypot(x, y, z);
  if (!(size > 1e-6 && size < 1e6)) return undefined;
  return {
    heading: { x: x / size, y: y / size, z: z / size },
    throttle: Math.min(1, Math.max(0, throttle)),
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Sent when the same pilot connects from another tab or device. The client must not retry. */
export const CLOSE_REPLACED = 4100;

export interface Welcome {
  playerId: string;
  assets: Assets;
}

export type NameResult = "ok" | "invalid" | "taken" | "failed";

/** Reply of `GET /api/account`. */
export interface Account {
  signedIn: boolean;
  /** Null until the pilot has chosen a username. */
  name: string | null;
  /** The ways to sign in that this server offers. */
  google: boolean;
  guest: boolean;
}

export const NAME_MAX = 16;
export const NAME_RULES = "3 to 16 letters, digits, spaces, dashes or underscores";

/** Returns the trimmed username, or undefined if it is not allowed. */
export function parseName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.trim();
  // Single separators only, so that names which look the same are the same.
  return name.length >= 3 && name.length <= NAME_MAX && /^[a-z0-9]+([ _-][a-z0-9]+)*$/i.test(name) ? name : undefined;
}

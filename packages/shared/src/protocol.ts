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
  /** Client -> server. Cancels the trip and brakes. Ignored once a drive is engaged. */
  stop: "stop",
  /** Client -> server. Leaves the station and waits outside its entrance. */
  undock: "undock",
  /** Client -> server request. Replies with the server time in epoch ms. */
  time: "time",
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

export interface JoinOptions {
  /** Secret that identifies the pilot. Never shared with other clients. */
  token: string;
}

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

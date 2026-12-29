import { type Blueprint, type Layout, parseLayout, type Part } from "./factory";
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
  /** Client -> server. Payload: `FireOrder`. Flies to the asteroid first if it is out of range. */
  fireMiner: "fireMiner",
  /** Client -> server. Payload: id of a miner that supplies the station the ship is docked at. Puts it into the storage. */
  recallMiner: "recallMiner",
  /** Client -> server. Payload: `Cargo`, what to sell to the station the ship is docked at. */
  sell: "sell",
  /** Client -> server. Payload: `Cargo`, what to sell from the storage of the station the ship is docked at. */
  sellStored: "sellStored",
  /** Client -> server. Payload: `Cargo`, what to move from the hold into the station's storage. */
  store: "store",
  /** Client -> server. Payload: `Cargo`, what to move from the station's storage into the hold. */
  load: "load",
  /** Client -> server. Buys a factory at the station the ship is docked at. */
  buyFactory: "buyFactory",
  /** Client -> server. Payload: `DesignOrder` for a factory at the station the ship is docked at. */
  design: "design",
  /** Client -> server. Payload: `SwitchOrder` for a factory at the station the ship is docked at. */
  switchFactory: "switchFactory",
  /** Client -> server. Payload: all `FittedModule`s that the ship should have. New ones come from the storage. */
  refit: "refit",
  /** Client -> server. Payload: `ShipId`. Trades the ship in for another one at the station it is docked at. */
  tradeShip: "tradeShip",
  /** Client -> server. Payload: id of a contract that the station offers where the ship is docked. */
  acceptContract: "acceptContract",
  /** Client -> server. Payload: id of a finished contract. Pays the reward at the station it is paid at. */
  turnInContract: "turnInContract",
  /** Client -> server. Payload: id of a contract to give up. */
  abandonContract: "abandonContract",
  /** Client -> server. Payload: id of a contract with enemies. Flies there and fights them. */
  engage: "engage",
  /** Client -> server. Payload: `BattleOrder` for the battle that the ship is in. */
  battle: "battle",
  /** Client -> server. Payload: `DebugOrder`. Ignored unless the pilot may debug. */
  debug: "debug",
  /** Client -> server. Cancels the trip and brakes, or stops mining. Ignored once a drive is engaged. */
  stop: "stop",
  /** Client -> server. Leaves the station and waits outside its entrance. */
  undock: "undock",
  /** Client -> server request. Replies with the server time in epoch ms. */
  time: "time",
  /** Client -> server request. Payload: the new username. Replies with a `NameResult`. */
  rename: "rename",
  /** Client -> server request. Replies with a `BlueprintList`. */
  blueprints: "blueprints",
  /** Client -> server request. Payload: a `Blueprint` without id. Replies with a `BlueprintResult`. */
  saveBlueprint: "saveBlueprint",
  /** Client -> server request. Payload: its id. Replies with whether it is gone. */
  deleteBlueprint: "deleteBlueprint",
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

/** Replaces everything in a factory. */
export interface DesignOrder {
  /** Its place in the list of the pilot's factories at the station. */
  factory: number;
  layout: Layout;
}

/** Returns an order for a layout that can be built, or undefined. */
export function parseDesignOrder(value: unknown): { factory: number; layout: Part[] } | undefined {
  const { factory, layout } = (value ?? {}) as Record<string, unknown>;
  const parts = parseLayout(layout);
  return parts && Number.isInteger(factory) ? { factory: factory as number, layout: parts } : undefined;
}

/** Switches a factory on or off. */
export interface SwitchOrder {
  /** Its place in the list of the pilot's factories at the station. */
  factory: number;
  on: boolean;
}

export function parseSwitchOrder(value: unknown): SwitchOrder | undefined {
  const { factory, on } = (value ?? {}) as Record<string, unknown>;
  return Number.isInteger(factory) && typeof on === "boolean" ? { factory: factory as number, on } : undefined;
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

export interface BlueprintList {
  /** Oldest first. Null when they could not be loaded. */
  blueprints: Blueprint[] | null;
}

export type BlueprintResult = { result: "ok"; blueprint: Blueprint } | { result: "full" | "failed" };

export type NameResult = "ok" | "invalid" | "taken" | "failed";

/** Reply of `GET /api/account`. */
export interface Account {
  signedIn: boolean;
  /** Null until the pilot has chosen a username. */
  name: string | null;
  /** The ways to sign in that this server offers. */
  google: boolean;
  guest: boolean;
  /** Whether the user may use the debug window. The server checks every order again. */
  debug: boolean;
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

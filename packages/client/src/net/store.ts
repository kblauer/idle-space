import { type Account, type Assets, type Battle, type FittedModule, type Flight, type MiningJob, NO_ASSETS, type ShipId } from "@idle/shared";
import { create } from "zustand";

export interface Ship {
  id: string;
  name: string;
  flight: Flight;
  mining: MiningJob | null;
  model: ShipId;
  /** Its weapons and mining lasers. */
  mounts: FittedModule[];
  /** On the way there, during the fight, and until the ship leaves. */
  battle: Battle | null;
  /** Everything but the name, as received. */
  source: string;
}

/** `signedOut` and `unnamed` wait for the player. */
export type Status = "connecting" | "signedOut" | "unnamed" | "online" | "replaced";

interface GameState {
  status: Status;
  account: Account | null;
  playerId: string | null;
  /** The pilot's own. */
  assets: Assets;
  ships: Record<string, Ship>;
}

export const useGame = create<GameState>()(() => ({
  status: "connecting",
  account: null,
  playerId: null,
  assets: NO_ASSETS,
  ships: {},
}));

let clockOffset = 0;

export function setClockOffset(offset: number): void {
  clockOffset = offset;
}

/** Best estimate of the server's Date.now(). Device clocks can be minutes off. */
export function serverNow(): number {
  return Date.now() + clockOffset;
}

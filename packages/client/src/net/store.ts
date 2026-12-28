import type { TravelPlan } from "@idle/shared";
import { create } from "zustand";

export interface Ship extends TravelPlan {
  id: string;
  name: string;
}

export type Status = "connecting" | "online" | "replaced";

interface GameState {
  status: Status;
  playerId: string | null;
  ships: Record<string, Ship>;
}

export const useGame = create<GameState>()(() => ({ status: "connecting", playerId: null, ships: {} }));

let clockOffset = 0;

export function setClockOffset(offset: number): void {
  clockOffset = offset;
}

/** Best estimate of the server's Date.now(). Device clocks can be minutes off. */
export function serverNow(): number {
  return Date.now() + clockOffset;
}

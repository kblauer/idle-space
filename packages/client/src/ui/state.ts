import { create } from "zustand";

/** A place in any system (stars stand for whole systems), another pilot's ship, an asteroid, or the site of a contract. */
export interface Selection {
  kind: "place" | "ship" | "rock" | "site";
  id: string;
}

/** One of the pilot's factories. */
export interface FactoryRef {
  stationId: string;
  index: number;
}

/** The asteroid under the mouse, in pixels from the top left corner of the page. */
export interface Hover {
  rockId: string;
  x: number;
  y: number;
}

interface UiState {
  selection: Selection | null;
  hover: Hover | null;
  /** The factory being designed. Covers everything else. */
  factory: FactoryRef | null;
  /** Whether the pilot steers by hand. */
  helm: boolean;
  /** 0 to 1, while at the helm. */
  throttle: number;
}

export const useUi = create<UiState>()(() => ({
  selection: null,
  hover: null,
  factory: null,
  helm: false,
  throttle: 0,
}));

export function select(selection: Selection | null): void {
  useUi.setState({ selection });
}

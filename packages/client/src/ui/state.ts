import { create } from "zustand";

/** A place in any system (stars stand for whole systems), another pilot's ship, or an asteroid. */
export interface Selection {
  kind: "place" | "ship" | "rock";
  id: string;
}

/** What the menu opens. One at a time. */
export type MenuItem = "map" | "cargo" | "sell" | "pilots" | "settings" | "account";

/** The asteroid under the mouse, in pixels from the top left corner of the page. */
export interface Hover {
  rockId: string;
  x: number;
  y: number;
}

interface UiState {
  selection: Selection | null;
  hover: Hover | null;
  open: MenuItem | null;
  /** Whether the pilot steers by hand. */
  helm: boolean;
  /** 0 to 1, while at the helm. */
  throttle: number;
}

export const useUi = create<UiState>()(() => ({
  selection: null,
  hover: null,
  open: null,
  helm: false,
  throttle: 0,
}));

export function select(selection: Selection | null): void {
  useUi.setState({ selection });
}

export function toggleMenu(item: MenuItem): void {
  useUi.setState(({ open }) => ({ open: open === item ? null : item }));
}

export function closeMenu(): void {
  useUi.setState({ open: null });
}

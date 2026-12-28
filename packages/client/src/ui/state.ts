import { create } from "zustand";

/** A place in any system (stars stand for whole systems) or another pilot's ship. */
export interface Selection {
  kind: "place" | "ship";
  id: string;
}

interface UiState {
  selection: Selection | null;
  mapOpen: boolean;
  settingsOpen: boolean;
  /** Whether the pilot steers by hand. */
  helm: boolean;
  /** 0 to 1, while at the helm. */
  throttle: number;
}

export const useUi = create<UiState>()(() => ({
  selection: null,
  mapOpen: false,
  settingsOpen: false,
  helm: false,
  throttle: 0,
}));

export function select(selection: Selection | null): void {
  useUi.setState({ selection });
}

export function setMapOpen(mapOpen: boolean): void {
  useUi.setState({ mapOpen });
}

export function setSettingsOpen(settingsOpen: boolean): void {
  useUi.setState({ settingsOpen });
}

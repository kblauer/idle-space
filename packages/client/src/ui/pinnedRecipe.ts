import { isItemId, type ItemId, ITEMS } from "@idle/shared";
import { create } from "zustand";

interface PinState {
  /** The recipe to keep in view while building. */
  item: ItemId | null;
  /** Whether its window is open in factories. */
  shown: boolean;
}

const STORAGE_KEY = "idle-space.pinnedRecipe";

export const usePinnedRecipe = create<PinState>()(load);

/** Pins a recipe and shows it, or lets go of it with null. */
export function pinRecipe(item: ItemId | null): void {
  save({ item, shown: item !== null });
}

export function showPinnedRecipe(shown: boolean): void {
  save({ ...usePinnedRecipe.getState(), shown });
}

function save(state: PinState): void {
  usePinnedRecipe.setState(state);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage is full or blocked: the change lasts until the page is closed.
  }
}

function load(): PinState {
  try {
    const { item, shown } = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {}) as Record<string, unknown>;
    if (isItemId(item) && ITEMS[item].recipe) return { item, shown: shown !== false };
  } catch {
    // Starts without one.
  }
  return { item: null, shown: false };
}

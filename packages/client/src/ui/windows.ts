import { create } from "zustand";

export const WINDOW_IDS = [
  "map",
  "cargo",
  "sell",
  "station",
  "contracts",
  "ship",
  "pilots",
  "settings",
  "account",
  "debug",
] as const;
export type WindowId = (typeof WINDOW_IDS)[number];

/** In pixels from the top left corner of the page. */
export interface Bounds {
  x: number;
  y: number;
  width: number;
  /** Null as long as it follows from the contents. */
  height: number | null;
}

/** The part of the page that windows can be in: everything next to the menu, or below it on phones. */
interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** On phones, windows open with the full width. */
  narrow: boolean;
}

interface WindowsState {
  /** From the back to the front. */
  open: readonly WindowId[];
  /** Of all windows that were ever open, as the pilot left them. The page may have become smaller since: see `fit`. */
  bounds: Partial<Record<WindowId, Bounds>>;
  area: Area;
}

const STORAGE_KEY = "idle-space.windows";
const MIN_WIDTH = 280;
const MIN_HEIGHT = 160;
const TITLE_HEIGHT = 46;
const GAP = 12;
/** New windows leave this much free at the bottom, for the target and the flight. */
const BOTTOM_PANELS = 200;

/** Null heights follow from the contents. */
const SIZES: Record<WindowId, Pick<Bounds, "width" | "height">> = {
  map: { width: 600, height: 660 },
  cargo: { width: 360, height: null },
  sell: { width: 400, height: null },
  station: { width: 500, height: null },
  contracts: { width: 420, height: 640 },
  ship: { width: 820, height: 700 },
  pilots: { width: 360, height: null },
  settings: { width: 460, height: 620 },
  account: { width: 340, height: null },
  debug: { width: 440, height: 640 },
};

export const useWindows = create<WindowsState>()(() => ({
  ...load(),
  area: { left: 0, top: 0, right: innerWidth, bottom: innerHeight, narrow: false },
}));

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Moves and shrinks a window as far as needed to keep it in reach. */
export function fit({ x, y, width, height }: Bounds, { left, top, right, bottom }: Area): Bounds {
  const fitted = clamp(width, Math.min(MIN_WIDTH, right - left), right - left);
  const shownY = clamp(y, top, Math.max(top, bottom - (height === null ? MIN_HEIGHT : Math.min(height, bottom - top))));
  return {
    x: clamp(x, left, right - fitted),
    y: shownY,
    width: fitted,
    height: height === null ? null : clamp(height, Math.min(MIN_HEIGHT, bottom - top), bottom - top),
  };
}

const reserveOf = ({ top, bottom }: Area) => Math.min(BOTTOM_PANELS, (bottom - top) * 0.3);

/** How high a window can grow when its contents decide. */
export function roomBelow(y: number, area: Area): number {
  return Math.max(MIN_HEIGHT, area.bottom - y - reserveOf(area));
}

/** Next to the other windows if there is room, or else a little further down than the last one. */
function placeNew(id: WindowId, { open, bounds, area }: WindowsState): Bounds {
  const { width, height } = SIZES[id];
  const limited = height && Math.min(height, area.bottom - area.top - GAP - reserveOf(area));
  if (area.narrow) {
    // The titles of the others stay in reach.
    const down = (open.length % 5) * TITLE_HEIGHT;
    const shortened = limited && Math.max(MIN_HEIGHT * 2, limited - down);
    return { x: area.left + 8, y: area.top + down, width: area.right - area.left - 16, height: shortened };
  }
  const others = open.flatMap((other) => (bounds[other] ? [fit(bounds[other], area)] : []));
  const isFree = (x: number) =>
    x + width <= area.right && others.every((other) => other.x + other.width <= x || other.x >= x + width);
  const x = [area.left, ...others.map((other) => other.x + other.width + GAP)].sort((a, b) => a - b).find(isFree);
  return x === undefined
    ? { x: area.left + (open.length % 6) * 32, y: area.top + GAP + (open.length % 6) * TITLE_HEIGHT, width, height: limited }
    : { x, y: area.top + GAP, width, height: limited };
}

let focusNext: WindowId | null = null;

/** Whether the pilot has just opened this window. Restored ones must not take the focus. */
export function takeFocus(id: WindowId): boolean {
  if (focusNext !== id) return false;
  focusNext = null;
  return true;
}

export function openWindow(id: WindowId): void {
  const state = useWindows.getState();
  if (state.open.includes(id)) return raiseWindow(id);
  focusNext = id;
  useWindows.setState({
    open: [...state.open, id],
    bounds: { ...state.bounds, [id]: state.bounds[id] ?? placeNew(id, state) },
  });
  save();
}

export function closeWindow(id: WindowId): void {
  useWindows.setState(({ open }) => ({ open: open.filter((other) => other !== id) }));
  save();
}

export function raiseWindow(id: WindowId): void {
  const { open } = useWindows.getState();
  if (open.at(-1) === id) return;
  useWindows.setState({ open: [...open.filter((other) => other !== id), id] });
  save();
}

/** Closes an open window, unless it is behind another one: then it comes to the front. */
export function toggleWindow(id: WindowId): void {
  const { open } = useWindows.getState();
  if (!open.includes(id)) openWindow(id);
  else if (isCovered(id)) raiseWindow(id);
  else closeWindow(id);
}

function isCovered(id: WindowId): boolean {
  const { open } = useWindows.getState();
  const boxOf = (window: WindowId) => document.querySelector(`[data-window="${window}"]`)?.getBoundingClientRect();
  const own = boxOf(id);
  if (!own) return false;
  return open.slice(open.indexOf(id) + 1).some((other) => {
    const box = boxOf(other);
    return box && box.left < own.right && box.right > own.left && box.top < own.bottom && box.bottom > own.top;
  });
}

/** Call `saveWindows` once the pilot lets go. */
export function setBounds(id: WindowId, next: Bounds): void {
  useWindows.setState(({ bounds, area }) => ({ bounds: { ...bounds, [id]: fit(next, area) } }));
}

/** Puts all windows back to where they first open. */
export function resetWindows(): void {
  const { open, area } = useWindows.getState();
  let state: WindowsState = { open: [], bounds: {}, area };
  for (const id of open) {
    state = { ...state, open: [...state.open, id], bounds: { ...state.bounds, [id]: placeNew(id, state) } };
  }
  useWindows.setState(state);
  save();
}

export const saveWindows = save;

function save(): void {
  const { open, bounds } = useWindows.getState();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ open, bounds }));
  } catch {
    // Storage is full or blocked: the change lasts until the page is closed.
  }
}

function load(): Pick<WindowsState, "open" | "bounds"> {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown> | null;
    const bounds: WindowsState["bounds"] = {};
    for (const id of WINDOW_IDS) {
      const { x, y, width, height } = ((stored?.bounds as Record<string, unknown> | undefined)?.[id] ??
        {}) as Partial<Bounds>;
      if (![x, y, width].every(Number.isFinite) || !(height === null || Number.isFinite(height))) continue;
      bounds[id] = { x: x!, y: y!, width: width!, height: height! };
    }
    const open = Array.isArray(stored?.open) ? (stored.open as unknown[]) : [];
    return { open: [...new Set(open)].filter((id): id is WindowId => !!bounds[id as WindowId]), bounds };
  } catch {
    return { open: [], bounds: {} };
  }
}

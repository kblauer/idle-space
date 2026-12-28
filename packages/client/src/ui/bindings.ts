import { create } from "zustand";

export const ACTIONS = {
  throttleUp: "Throttle up",
  throttleDown: "Throttle down",
  turnLeft: "Turn left",
  turnRight: "Turn right",
  pitchUp: "Nose up",
  pitchDown: "Nose down",
  stop: "Cut throttle",
  map: "Open or close map",
} as const;
export type Action = keyof typeof ACTIONS;
export const ACTION_IDS = Object.keys(ACTIONS) as Action[];

export interface Binding {
  /** The physical key, as in `KeyboardEvent.code`. */
  code: string;
  /** What is printed on it. Depends on the keyboard layout. */
  label: string;
}
/** A main and an alternative key. */
type Slots = readonly [Binding | null, Binding | null];
export type Bindings = Record<Action, Slots>;

const letter = (label: string): Binding => ({ code: `Key${label}`, label });
const DEFAULTS: Bindings = {
  throttleUp: [letter("W"), null],
  throttleDown: [letter("S"), null],
  turnLeft: [letter("A"), { code: "ArrowLeft", label: "←" }],
  turnRight: [letter("D"), { code: "ArrowRight", label: "→" }],
  pitchUp: [{ code: "ArrowUp", label: "↑" }, null],
  pitchDown: [{ code: "ArrowDown", label: "↓" }, null],
  stop: [letter("X"), null],
  map: [letter("M"), null],
};

const STORAGE_KEY = "idle-space.bindings";

export const useBindings = create<Bindings>()(load);

export function actionOfKey(code: string): Action | undefined {
  const bindings = useBindings.getState();
  return ACTION_IDS.find((action) => bindings[action].some((binding) => binding?.code === code));
}

/** Null clears the slot. A key does one thing only, so it is taken from wherever else it was used. */
export function bind(action: Action, slot: 0 | 1, binding: Binding | null): void {
  const next = { ...useBindings.getState() };
  if (binding) {
    const without = (current: Binding | null) => (current?.code === binding.code ? null : current);
    for (const id of ACTION_IDS) next[id] = [without(next[id][0]), without(next[id][1])];
  }
  next[action] = slot === 0 ? [binding, next[action][1]] : [next[action][0], binding];
  save(next);
}

export function resetBindings(): void {
  save(DEFAULTS);
}

/** Keys that the browser or the interface needs. Escape cancels instead. */
const RESERVED = /^(Escape|Tab|Enter|NumpadEnter|Control|Alt|Meta|OS|F\d)/;

/** The binding for a pressed key, or null if it cannot be used. */
export function bindingOf({ code, key, ctrlKey, altKey, metaKey }: KeyboardEvent): Binding | null {
  if (!code || RESERVED.test(code) || ctrlKey || altKey || metaKey) return null;
  return { code, label: labelOf(code, key) };
}

const SYMBOLS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Space: "Space" };

function labelOf(code: string, key: string): string {
  if (SYMBOLS[code]) return SYMBOLS[code];
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  if (key.length === 1) return key.toUpperCase();
  // "ShiftLeft" becomes "Shift Left".
  return code.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function save(bindings: Bindings): void {
  useBindings.setState(bindings);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Storage is full or blocked: the change lasts until the page is closed.
  }
}

function load(): Bindings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Record<Action, unknown>> | null;
    const entries = ACTION_IDS.map((action) => {
      const slots = stored?.[action];
      return [action, Array.isArray(slots) ? [readBinding(slots[0]), readBinding(slots[1])] : DEFAULTS[action]];
    });
    return Object.fromEntries(entries) as Bindings;
  } catch {
    return DEFAULTS;
  }
}

function readBinding(value: unknown): Binding | null {
  const { code, label } = (value ?? {}) as Partial<Binding>;
  return typeof code === "string" && typeof label === "string" ? { code, label } : null;
}

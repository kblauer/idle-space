import { create } from "zustand";

const FLIGHT = {
  throttleUp: "Throttle up",
  throttleDown: "Throttle down",
  turnLeft: "Turn left",
  turnRight: "Turn right",
  pitchUp: "Nose up",
  pitchDown: "Nose down",
  stop: "Cut throttle",
  map: "Open or close map",
  focus: "Next enemy",
  overcharge: "Overcharge",
  brace: "Brace",
  pulse: "Ion pulse",
} as const;

/** Those with the name of a tool choose it. */
const FACTORY = {
  select: "Select",
  area: "Select area",
  belt: "Belt",
  splitter: "Splitter",
  crossing: "Crossing",
  import: "Import port",
  export: "Export port",
  smelter: "Smelter",
  press: "Press",
  assembler: "Assembler",
  shipyard: "Shipyard",
  erase: "Erase",
  pick: "Pick part under the mouse",
  rotate: "Rotate",
  rotateBack: "Rotate back",
  remove: "Remove selected parts",
  removeHovered: "Remove part under the mouse",
  copy: "Copy selected parts",
  paste: "Paste",
  undo: "Undo",
  redo: "Redo",
  build: "Build",
  blueprints: "Open blueprints",
  recipes: "Open recipes",
} as const;

export type FlightAction = keyof typeof FLIGHT;
export type FactoryAction = keyof typeof FACTORY;
export type Action = FlightAction | FactoryAction;
export const ACTIONS: Readonly<Record<Action, string>> = { ...FLIGHT, ...FACTORY };

/** Where keys apply. The same key can do something else in each. */
export const SECTIONS = {
  flight: { title: "Flight", actions: Object.keys(FLIGHT) as FlightAction[] },
  factory: { title: "Factory", actions: Object.keys(FACTORY) as FactoryAction[] },
} as const;
export type Section = keyof typeof SECTIONS;
const ACTION_IDS: readonly Action[] = [...SECTIONS.flight.actions, ...SECTIONS.factory.actions];
export const sectionOf = (action: Action): Section => (Object.hasOwn(FLIGHT, action) ? "flight" : "factory");

export interface Binding {
  /** The physical key, as in `KeyboardEvent.code`. In factories "Ctrl+" and "Shift+" can come before it. */
  code: string;
  /** What is printed on it. Depends on the keyboard layout. */
  label: string;
}
/** Takes the place of a key. Only `removeHovered` can have it, because it needs to know where the mouse is. */
export const RIGHT_CLICK: Binding = { code: "MouseRight", label: "Right click" };
/** A main and an alternative key. */
type Slots = readonly [Binding | null, Binding | null];
export type Bindings = Record<Action, Slots>;

const letter = (label: string): Binding => ({ code: `Key${label}`, label });
const digit = (label: string): Slots => [
  { code: `Digit${label}`, label },
  { code: `Numpad${label}`, label: `Num ${label}` },
];
const chord = (modifiers: string, label: string): Binding => ({
  code: `${modifiers}Key${label}`,
  label: `${modifiers}${label}`,
});
const DEFAULTS: Bindings = {
  throttleUp: [letter("W"), null],
  throttleDown: [letter("S"), null],
  turnLeft: [letter("A"), { code: "ArrowLeft", label: "←" }],
  turnRight: [letter("D"), { code: "ArrowRight", label: "→" }],
  pitchUp: [{ code: "ArrowUp", label: "↑" }, null],
  pitchDown: [{ code: "ArrowDown", label: "↓" }, null],
  stop: [letter("X"), null],
  map: [letter("M"), null],
  focus: [letter("F"), null],
  overcharge: digit("1"),
  brace: digit("2"),
  pulse: digit("3"),

  select: [letter("V"), null],
  area: [letter("S"), null],
  belt: digit("1"),
  splitter: digit("2"),
  crossing: digit("3"),
  import: digit("4"),
  export: digit("5"),
  smelter: digit("6"),
  press: digit("7"),
  assembler: digit("8"),
  shipyard: digit("9"),
  erase: [letter("X"), null],
  pick: [letter("Q"), null],
  rotate: [letter("R"), null],
  rotateBack: [chord("Shift+", "R"), null],
  remove: [
    { code: "Delete", label: "Delete" },
    { code: "Backspace", label: "Backspace" },
  ],
  removeHovered: [RIGHT_CLICK, null],
  copy: [chord("Ctrl+", "C"), null],
  paste: [chord("Ctrl+", "V"), null],
  undo: [chord("Ctrl+", "Z"), null],
  redo: [chord("Ctrl+", "Y"), chord("Ctrl+Shift+", "Z")],
  build: [letter("B"), null],
  blueprints: [letter("P"), null],
  recipes: [letter("C"), null],
};

const STORAGE_KEY = "idle-space.bindings";

export const useBindings = create<Bindings>()(load);

const actionOf = <A extends Action>(actions: readonly A[], code: string): A | undefined => {
  const bindings = useBindings.getState();
  return actions.find((action) => bindings[action].some((binding) => binding?.code === code));
};

export function actionOfKey(code: string): FlightAction | undefined {
  return actionOf(SECTIONS.flight.actions, code);
}

export function isRightClickBound(): boolean {
  return actionOf(SECTIONS.factory.actions, RIGHT_CLICK.code) !== undefined;
}

export function factoryActionOf(event: KeyboardEvent): FactoryAction | undefined {
  return event.altKey ? undefined : actionOf(SECTIONS.factory.actions, modifiersOf(event) + event.code);
}

/** The command key of a Mac counts as Ctrl. */
function modifiersOf({ ctrlKey, metaKey, shiftKey }: KeyboardEvent): string {
  return (ctrlKey || metaKey ? "Ctrl+" : "") + (shiftKey ? "Shift+" : "");
}

/** The other action in the same section that uses a key. */
export function actionWith(binding: Binding, action: Action): Action | undefined {
  const other = actionOf<Action>(SECTIONS[sectionOf(action)].actions, binding.code);
  return other === action ? undefined : other;
}

/** Null clears the slot. A key does one thing only in each section, so it is taken from wherever else it was used. */
export function bind(action: Action, slot: 0 | 1, binding: Binding | null): void {
  const next = { ...useBindings.getState() };
  if (binding) {
    const without = (current: Binding | null) => (current?.code === binding.code ? null : current);
    for (const id of SECTIONS[sectionOf(action)].actions) next[id] = [without(next[id][0]), without(next[id][1])];
  }
  next[action] = slot === 0 ? [binding, next[action][1]] : [next[action][0], binding];
  save(next);
}

export function resetBindings(): void {
  save(DEFAULTS);
}

/** Keys that the browser or the interface needs. Escape cancels instead. */
const RESERVED = /^(Escape|Tab|Enter|NumpadEnter|Control|Alt|Meta|OS|F\d)/;

/** Whether a pressed key only changes the next one in a section. */
export function isModifier({ code }: KeyboardEvent, section: Section): boolean {
  return section === "factory" && /^(Shift|Control|Meta|OS)/.test(code);
}

/** The binding for a pressed key, or null if it cannot be used. */
export function bindingOf(event: KeyboardEvent, section: Section): Binding | null {
  const { code, key, ctrlKey, altKey, metaKey } = event;
  if (!code || RESERVED.test(code) || altKey) return null;
  if (section === "factory") {
    const modifiers = modifiersOf(event);
    return { code: modifiers + code, label: modifiers + labelOf(code, key) };
  }
  return ctrlKey || metaKey ? null : { code, label: labelOf(code, key) };
}

const SYMBOLS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Space: "Space" };

function labelOf(code: string, key: string): string {
  if (SYMBOLS[code]) return SYMBOLS[code];
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  // With Shift, `key` is another character.
  if (code.startsWith("Digit")) return code.slice(5);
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

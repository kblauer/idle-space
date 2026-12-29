import {
  BELT_RATE,
  type Cargo,
  type Direction,
  type FactoryFlow,
  findPlace,
  flowWith,
  holdingsOf,
  isMachine,
  ITEM_IDS,
  type ItemId,
  ITEMS,
  type Layout,
  layoutPrice,
  MACHINE_IDS,
  MACHINES,
  type MachineId,
  type Part,
  type PartKind,
  productsOf,
  solveFlow,
  type Square,
  type Station,
  storageAt,
  turned,
} from "@idle/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { FactoryBoard } from "./FactoryBoard";
import { PartIcon } from "./FactoryParts";
import {
  covers,
  directionOf,
  draftOf,
  dropDraft,
  isSameLayout,
  leadBelt,
  movedPart,
  partAround,
  partAt,
  placePart,
  removeAt,
  replacePart,
  setDraft,
  squaresBetween,
  useDraft,
  withDraft,
} from "./factoryEdit";
import { formatCredits, formatRate } from "./format";
import { ItemName } from "./ItemName";
import { RecipesWindow, RecipeText } from "./RecipesWindow";
import { useUi } from "./state";

type Tool = PartKind | "select" | "erase";

const CONVEYOR_NAMES = {
  belt: "Belt",
  splitter: "Splitter",
  crossing: "Crossing",
  import: "Import port",
  export: "Export port",
} as const;
const nameOf = (kind: PartKind) => (isMachine(kind) ? MACHINES[kind].name : CONVEYOR_NAMES[kind]);

/** Shown on the buttons. */
const TOOL_KEYS: Record<Tool, string> = {
  select: "V",
  belt: "1",
  splitter: "2",
  crossing: "3",
  import: "4",
  export: "5",
  smelter: "6",
  press: "7",
  assembler: "8",
  shipyard: "9",
  erase: "X",
};
/** By the place of the key on the keyboard, like all others in the game. */
const TOOL_OF_CODE = new Map(
  (Object.keys(TOOL_KEYS) as Tool[]).flatMap((tool) => {
    const key = TOOL_KEYS[tool];
    return /\d/.test(key) ? [[`Digit${key}`, tool], [`Numpad${key}`, tool]] : [[`Key${key}`, tool]];
  }) as [string, Tool][],
);

const HINTS: Record<Tool, string> = {
  select: "Choose a part to change it, or drag it to another place. With a finger, choose it first.",
  erase: "Draw over parts to remove them.",
  belt: "Draw a line to lead a belt along it. Going straight over another belt makes a crossing.",
  splitter: "Divides a belt to the front and both sides, by what they can use.",
  crossing: "Lets two belts cross.",
  import: "Takes an item from the station storage. Place it at the edge of the floor.",
  export: "Puts everything that arrives into the station storage. Place it at the edge of the floor.",
  smelter: "Turns minerals into metals and silicon. Belts can lead into it from any side.",
  press: "Shapes one material into parts. Belts can lead into it from any side.",
  assembler: "Joins two or three materials. Belts can lead into it from any side.",
  shipyard: "Builds modules for your ship. Belts can lead into it from any side.",
};

const imports: readonly ItemId[] = ITEM_IDS.filter((id) => ITEMS[id].recipe?.machine !== "shipyard");
const itemsFor = (kind: PartKind): readonly ItemId[] =>
  isMachine(kind) ? productsOf(kind) : kind === "import" ? imports : [];

/** A press on the floor, until it is released. */
interface Stroke {
  /** The square where it is. */
  at: Square;
  previous: Direction | null;
  moved: boolean;
  /** A part that moves along. */
  grip: Grip | null;
}

interface Grip {
  /** Where it was. */
  from: Part;
  /** Where it would be dropped. */
  part: Part;
  /** From its top left square to where it is held. */
  offset: Square;
}

interface FactoryViewProps {
  stationId: string;
  index: number;
  docked?: Station;
  now: number;
  online: boolean;
}

/** Where a pilot designs a factory. Changes are a draft until they are built. */
export function FactoryView({ stationId, index, docked, now, online }: FactoryViewProps) {
  const assets = useGame((state) => state.assets);
  const { factories, ...holdings } = holdingsOf(assets, stationId);
  const built = factories[index]?.layout ?? NO_PARTS;
  const draft = useDraft({ stationId, index });
  const layout = draft ?? built;
  const editable = docked?.id === stationId;
  const changed = !!draft && !isSameLayout(draft, built);

  const [tool, setTool] = useState<Tool>("select");
  const [direction, setDirection] = useState<Direction>(0);
  const [selectedAt, setSelectedAt] = useState<Square | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  /** What was last chosen for each kind of part. New ones start with it. */
  const [lastItems, setLastItems] = useState<Partial<Record<PartKind, ItemId>>>({});
  const [showRecipes, setShowRecipes] = useState(false);
  const stroke = useRef<Stroke | null>(null);
  /** What is being dragged, once it has left its place. */
  const [dragged, setDragged] = useState<Grip | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  // Several pointer events can arrive before the next render.
  const current = () => draftOf({ stationId, index }) ?? built;
  const change = (next: Layout) => setDraft({ stationId, index }, next);

  const planned = changed ? withDraft(factories, index, layout) : factories;
  // A draft shows what it could do. What is built shows what it does.
  const flow = changed ? solveFlow(planned, () => false) : flowWith(planned, storageAt({ ...holdings, factories }, now));
  const own: FactoryFlow = flow.factories[index] ?? NO_FLOW;
  // The order of the parts must match the flow, also when the draft only differs in it.
  const shown = planned[index]?.layout ?? NO_PARTS;

  const selected = (selectedAt && partAt(shown, selectedAt)) ?? null;
  const newPart = (kind: PartKind, square: Square) => partAround(kind, square, direction, lastItems[kind] ?? null);
  const planted = hover && editable && tool !== "select" && tool !== "erase" ? newPart(tool, hover) : null;
  const target = dragged?.part ?? planted;
  const others = dragged ? removeAt(shown, dragged.from) : shown;
  const ghost = target && { part: target, possible: placePart(others, target) !== null };

  const drag = (line: Stroke, grip: Grip) => {
    line.grip = grip;
    setDragged(grip);
  };
  const stopDragging = () => {
    stroke.current = null;
    setDragged(null);
  };

  const onStart = (square: Square, touch: boolean) => {
    const part = editable && tool === "select" ? partAt(current(), square) : undefined;
    // A finger may be about to scroll instead.
    const held = part && (!touch || (selected && covers(selected, square)));
    const grip = held ? { from: part, part, offset: { x: square.x - part.x, y: square.y - part.y } } : null;
    stroke.current = { at: square, previous: null, moved: false, grip };
    if (editable && tool === "erase") change(removeAt(current(), square));
  };
  const onMove = (square: Square, pressed: boolean) => {
    if (hover?.x !== square.x || hover.y !== square.y) setHover(square);
    const line = stroke.current;
    if (!pressed || !line) return;
    if (line.grip) {
      if (line.at.x === square.x && line.at.y === square.y) return;
      line.at = square;
      const { part, offset } = line.grip;
      drag(line, { ...line.grip, part: movedPart(part, { x: square.x - offset.x, y: square.y - offset.y }) });
      return;
    }
    if (!editable || (tool !== "belt" && tool !== "erase")) return;
    for (const next of squaresBetween(line.at, square)) {
      if (tool === "erase") change(removeAt(current(), next));
      else {
        if (!partAt(current(), line.at)) change([...current(), partAround("belt", line.at, 0, null)]);
        change(leadBelt(current(), line.at, next, line.previous));
      }
      line.previous = directionOf(line.at, next);
      line.at = next;
      line.moved = true;
    }
  };
  const onEnd = (square: Square | null) => {
    const line = stroke.current;
    stopDragging();
    if (!square || !line) return;
    if (tool === "select" || !editable) {
      const { from, part } = line.grip ?? {};
      if (!from || !part || from === part) return setSelectedAt(square);
      const next = isSamePart(from, part) ? null : placePart(removeAt(current(), from), part);
      if (next) change(next);
      return setSelectedAt(next ? part : from);
    }
    if (line.moved || tool === "erase") return;
    const part = newPart(tool, square);
    const next = placePart(current(), part);
    if (!next) return;
    change(next);
    if (itemsFor(tool).length === 0) return;
    // The next step is to choose what it does.
    setSelectedAt(part);
    setTool("select");
  };

  const rotate = (by: 1 | -1 = 1) => {
    const line = stroke.current;
    if (line?.grip) drag(line, { ...line.grip, part: turnedPart(line.grip.part, by) });
    else if (tool === "select" && selected) change(replacePart(shown, selected, turnedPart(selected, by)));
    else setDirection(turned(direction, by));
  };
  const remove = () => {
    if (selected) change(shown.filter((part) => part !== selected));
  };

  const cost = layoutPrice(layout) - layoutPrice(built);
  const affordable = assets.credits >= cost;
  const canBuild = changed && editable && online && affordable;
  const build = () => orders.design({ factory: index, layout });

  const chooseTool = (next: Tool) => {
    stopDragging();
    setTool(next);
  };
  /** Continues with a part like the one under the mouse. */
  const copy = () => {
    const part = hover && partAt(shown, hover);
    if (!part) return chooseTool("select");
    chooseTool(part.kind);
    setDirection(part.direction);
    if (part.item) setLastItems({ ...lastItems, [part.kind]: part.item });
  };

  /** Returns whether the key did something. */
  const press = ({ code, shiftKey, repeat }: KeyboardEvent): boolean => {
    if (code === "Escape") {
      // Without anything to cancel, it closes the factory.
      if (!dragged && tool === "select") return false;
      chooseTool("select");
      return true;
    }
    if (repeat) return false;
    if (code === "KeyC") {
      setShowRecipes(true);
      return true;
    }
    if (!editable) return false;
    const next = TOOL_OF_CODE.get(code);
    if (next) chooseTool(next);
    else if (code === "KeyR") rotate(shiftKey ? -1 : 1);
    else if (code === "KeyQ") copy();
    else if (code === "KeyB" && canBuild) build();
    else if ((code === "Delete" || code === "Backspace") && !dragged) remove();
    else return false;
    return true;
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLSelectElement) return;
    if (document.querySelector("dialog:modal") || !press(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
  useEffect(() => {
    // The focus can be anywhere, for example after its button has gone. Comes before the keys of the game.
    const listener = (event: KeyboardEvent) => onKey(event);
    addEventListener("keydown", listener, { capture: true });
    return () => removeEventListener("keydown", listener, { capture: true });
  }, []);

  return (
    <div
      ref={dialog}
      className="map factory"
      role="dialog"
      aria-label="Factory"
      tabIndex={-1}
    >
      <header>
        <strong>
          Factory {index + 1} <span className="muted">{findPlace(stationId)?.name}</span>
        </strong>
        <div className="header-buttons">
          <button type="button" onClick={() => setShowRecipes(true)}>
            Recipes <Key name="C" />
          </button>
          <button type="button" aria-label="Close factory" onClick={() => useUi.setState({ factory: null })}>
            ✕
          </button>
        </div>
      </header>
      {editable && (
        <div className="tools" role="toolbar" aria-label="Parts">
          <ToolButton id="select" label="Select" tool={tool} onChoose={chooseTool} />
          {(Object.keys(CONVEYOR_NAMES) as (keyof typeof CONVEYOR_NAMES)[]).map((id) => (
            <ToolButton key={id} id={id} label={CONVEYOR_NAMES[id]} tool={tool} onChoose={chooseTool} />
          ))}
          {MACHINE_IDS.map((id) => (
            <ToolButton key={id} id={id} label={MACHINES[id].name} price={MACHINES[id].price} tool={tool} onChoose={chooseTool} />
          ))}
          <ToolButton id="erase" label="Erase" tool={tool} onChoose={chooseTool} />
          <button type="button" className="rotate" onClick={() => rotate()}>
            Rotate {tool !== "select" && ["→", "↓", "←", "↑"][direction]} <Key name="R" />
          </button>
        </div>
      )}
      <div className="floor-area">
        <FactoryBoard
          layout={shown}
          flow={own}
          selected={selected}
          moving={dragged?.from ?? null}
          ghost={ghost}
          showEdge={editable && (target?.kind === "import" || target?.kind === "export" || tool === "import" || tool === "export")}
          drawing={editable && tool !== "select"}
          movable={editable && tool === "select"}
          onStart={onStart}
          onMove={onMove}
          onEnd={onEnd}
          onLeave={() => setHover(null)}
        />
      </div>
      <div className="factory-bottom">
        <section className="panel" aria-label="Part">
          {selected && (tool === "select" || !editable) ? (
            <Inspector
              part={selected}
              flow={own}
              position={shown.indexOf(selected)}
              editable={editable}
              onChoose={(item) => {
                change(replacePart(shown, selected, { ...selected, item }));
                if (item) setLastItems({ ...lastItems, [selected.kind]: item });
              }}
              onRotate={() => rotate()}
              onRemove={remove}
            />
          ) : (
            <>
              <p className="muted">{editable ? HINTS[tool] : "Dock here to change this factory."}</p>
              {editable && (
                <p className="muted key-hints">
                  <Key name="Q" /> copies the part under the mouse, <Key name="Shift R" /> rotates back, <Key name="Del" />{" "}
                  removes the chosen part, <Key name="Esc" /> cancels.
                </p>
              )}
            </>
          )}
        </section>
        <section className="panel" aria-label="Production">
          <Production layout={shown} flow={own} changed={changed} />
          {changed && (
            <div className="actions">
              <button type="button" onClick={() => dropDraft({ stationId, index })}>
                Discard
              </button>
              <button
                type="button"
                className="primary"
                disabled={!canBuild}
                onClick={build}
              >
                {affordable ? "Build" : "Too expensive:"}
                {cost > 0 && ` for ${formatCredits(cost)}`}
                {cost < 0 && ` and get ${formatCredits(-cost)}`} <Key name="B" />
              </button>
            </div>
          )}
        </section>
      </div>
      {showRecipes && (
        <RecipesWindow
          first={selected && isMachine(selected.kind) ? selected.item : null}
          onClose={() => setShowRecipes(false)}
        />
      )}
    </div>
  );
}

const NO_PARTS: Layout = [];
const NO_FLOW: FactoryFlow = { parts: [], machines: new Map() };
const turnedPart = (part: Part, by: 1 | -1): Part => ({ ...part, direction: turned(part.direction, by) });
const isSamePart = (a: Part, b: Part) => a.x === b.x && a.y === b.y && a.direction === b.direction;

/** Hidden without a mouse, where there is usually no keyboard either. */
function Key({ name }: { name: string }) {
  return (
    <kbd className="key" aria-hidden="true">
      {name}
    </kbd>
  );
}

interface ToolButtonProps {
  id: Tool;
  label: string;
  price?: number;
  tool: Tool;
  onChoose(tool: Tool): void;
}

function ToolButton({ id, label, price, tool, onChoose }: ToolButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={tool === id}
      aria-keyshortcuts={TOOL_KEYS[id]}
      onClick={() => onChoose(id)}
    >
      {id !== "select" && id !== "erase" && <PartIcon kind={id} />}
      {label}
      {price !== undefined && <span className="muted"> {formatCredits(price)}</span>}
      <Key name={TOOL_KEYS[id]} />
    </button>
  );
}

interface InspectorProps {
  part: Part;
  flow: FactoryFlow;
  /** Its index in the layout. */
  position: number;
  editable: boolean;
  onChoose(item: ItemId | null): void;
  onRotate(): void;
  onRemove(): void;
}

function Inspector({ part, flow, position, editable, onChoose, onRotate, onRemove }: InspectorProps) {
  const { kind, item } = part;
  const items = itemsFor(kind);
  const recipe = isMachine(kind) && item ? ITEMS[item].recipe : undefined;
  const label = isMachine(kind) ? "Makes" : "Takes from storage";
  return (
    <>
      <div className="inspector">
        <strong>{nameOf(kind)}</strong>
        {items.length > 0 && (
          <label>
            {label}{" "}
            <select
              aria-label={label}
              value={item ?? ""}
              disabled={!editable}
              onChange={({ target }) => onChoose((target.value || null) as ItemId | null)}
            >
              <option value="">Choose…</option>
              {items.map((id) => (
                <option key={id} value={id}>
                  {ITEMS[id].name}
                </option>
              ))}
            </select>
          </label>
        )}
        {editable && (
          <>
            {kind !== "crossing" && kind !== "export" && (
              <button type="button" onClick={onRotate}>
                Turn
              </button>
            )}
            <button type="button" onClick={onRemove}>
              Remove
            </button>
          </>
        )}
      </div>
      {recipe && <RecipeText product={item!} />}
      <p className="muted" role="status">
        {isMachine(kind) ? describeMachine(kind, item, flow, position) : describeLoad(flow.parts[position] ?? {})}
      </p>
    </>
  );
}

function describeMachine(kind: MachineId, item: ItemId | null, flow: FactoryFlow, position: number): string {
  const state = flow.machines.get(position);
  if (!item || !state) return `Choose what this ${MACHINES[kind].name.toLowerCase()} makes.`;
  const { activity, limit } = state;
  if (limit === null) return "Works at full speed.";
  const reason = limit === "output" ? "its output is not taken away" : `it needs more ${ITEMS[limit].name.toLowerCase()}`;
  const speed = activity > 0 ? `Works at ${Math.round(activity * 100)}%` : "Stands still";
  return `${speed}, because ${reason}.`;
}

function describeLoad(carried: Cargo): string {
  const items = ITEM_IDS.filter((id) => carried[id]);
  if (items.length === 0) return "Nothing passes through here.";
  const load = items.map((id) => `${ITEMS[id].name} ${formatRate(carried[id]!)}`).join(", ");
  return `${load} (at most ${formatRate(BELT_RATE)})`;
}

/** What the ports take and give. */
function Production({ layout, flow, changed }: { layout: Layout; flow: FactoryFlow; changed: boolean }) {
  const total = (kind: PartKind) => {
    const sum: Cargo = {};
    layout.forEach((part, i) => {
      if (part.kind !== kind) return;
      for (const id of ITEM_IDS) if (flow.parts[i]?.[id]) sum[id] = (sum[id] ?? 0) + flow.parts[i][id]!;
    });
    return sum;
  };
  const taken = total("import");
  const given = total("export");
  const list = (rates: Cargo) =>
    ITEM_IDS.filter((id) => rates[id]).map((id) => (
      <span key={id}>
        <ItemName id={id} /> {formatRate(rates[id]!)}
      </span>
    ));
  const idle = Object.keys(taken).length === 0 && Object.keys(given).length === 0;
  return (
    <div className="production">
      <span className="muted">{changed ? "With a full storage" : "Now"}</span>
      {idle ? <span>Nothing is produced.</span> : [...list(taken), <span key="arrow">→</span>, ...list(given)]}
    </div>
  );
}

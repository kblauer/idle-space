import {
  BELT_RATE,
  type Cargo,
  type Direction,
  type FactoryFlow,
  findPlace,
  flowWith,
  holdingsOf,
  inputsOf,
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
  type Recipe,
  solveFlow,
  type Square,
  type Station,
  storageAt,
  turned,
} from "@idle/shared";
import { useEffect, useRef, useState } from "react";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { FactoryBoard } from "./FactoryBoard";
import {
  directionOf,
  draftOf,
  dropDraft,
  isSameLayout,
  leadBelt,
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

const HINTS: Record<Tool, string> = {
  select: "Choose a part to change it.",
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
  const stroke = useRef<{ at: Square; previous: Direction | null; moved: boolean } | null>(null);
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
  const ghost = planted && { part: planted, possible: placePart(shown, planted) !== null };

  const onStart = (square: Square) => {
    if (!editable) return;
    stroke.current = { at: square, previous: null, moved: false };
    if (tool === "erase") change(removeAt(current(), square));
  };
  const onMove = (square: Square, pressed: boolean) => {
    if (hover?.x !== square.x || hover.y !== square.y) setHover(square);
    const line = stroke.current;
    if (!pressed || !line || (tool !== "belt" && tool !== "erase")) return;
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
    stroke.current = null;
    if (tool === "select" || !editable) {
      if (square) setSelectedAt(square);
      return;
    }
    if (!square || !line || line.moved || tool === "erase") return;
    const part = newPart(tool, square);
    const next = placePart(current(), part);
    if (!next) return;
    change(next);
    if (itemsFor(tool).length === 0) return;
    // The next step is to choose what it does.
    setSelectedAt(part);
    setTool("select");
  };

  const rotate = () => {
    if (tool === "select" && selected) change(replacePart(shown, selected, turnedPart(selected)));
    else setDirection(turned(direction, 1));
  };
  const remove = () => {
    if (selected) change(shown.filter((part) => part !== selected));
  };

  const cost = layoutPrice(layout) - layoutPrice(built);
  const affordable = assets.credits >= cost;

  return (
    <div
      ref={dialog}
      className="map factory"
      role="dialog"
      aria-label="Factory"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (!editable || event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey) return;
        if (event.code === "KeyR") rotate();
        else if (event.code === "Delete" || event.code === "Backspace") remove();
      }}
    >
      <header>
        <strong>
          Factory {index + 1} <span className="muted">{findPlace(stationId)?.name}</span>
        </strong>
        <button type="button" aria-label="Close factory" onClick={() => useUi.setState({ factory: null })}>
          ✕
        </button>
      </header>
      {editable && (
        <div className="tools" role="toolbar" aria-label="Parts">
          <ToolButton id="select" label="Select" tool={tool} onChoose={setTool} />
          {(Object.keys(CONVEYOR_NAMES) as (keyof typeof CONVEYOR_NAMES)[]).map((id) => (
            <ToolButton key={id} id={id} label={CONVEYOR_NAMES[id]} tool={tool} onChoose={setTool} />
          ))}
          {MACHINE_IDS.map((id) => (
            <ToolButton key={id} id={id} label={MACHINES[id].name} price={MACHINES[id].price} tool={tool} onChoose={setTool} />
          ))}
          <ToolButton id="erase" label="Erase" tool={tool} onChoose={setTool} />
          <button type="button" onClick={rotate}>
            Rotate {tool !== "select" && ["→", "↓", "←", "↑"][direction]}
          </button>
        </div>
      )}
      <div className="floor-area">
        <FactoryBoard
          layout={shown}
          flow={own}
          selected={selected}
          ghost={ghost}
          showEdge={editable && (tool === "import" || tool === "export")}
          drawing={editable && tool !== "select"}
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
              onRotate={rotate}
              onRemove={remove}
            />
          ) : (
            <p className="muted">{editable ? HINTS[tool] : "Dock here to change this factory."}</p>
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
                disabled={!editable || !online || !affordable}
                onClick={() => orders.design({ factory: index, layout })}
              >
                {affordable ? "Build" : "Too expensive:"}
                {cost > 0 && ` for ${formatCredits(cost)}`}
                {cost < 0 && ` and get ${formatCredits(-cost)}`}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const NO_PARTS: Layout = [];
const NO_FLOW: FactoryFlow = { parts: [], machines: new Map() };
const turnedPart = (part: Part): Part => ({ ...part, direction: turned(part.direction, 1) });

interface ToolButtonProps {
  id: Tool;
  label: string;
  price?: number;
  tool: Tool;
  onChoose(tool: Tool): void;
}

function ToolButton({ id, label, price, tool, onChoose }: ToolButtonProps) {
  return (
    <button type="button" aria-label={label} aria-pressed={tool === id} onClick={() => onChoose(id)}>
      {label}
      {price !== undefined && <span className="muted"> {formatCredits(price)}</span>}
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
      {recipe && <RecipeText recipe={recipe} product={item!} />}
      <p className="muted" role="status">
        {isMachine(kind) ? describeMachine(kind, item, flow, position) : describeLoad(flow.parts[position] ?? {})}
      </p>
    </>
  );
}

/** At full speed. */
function RecipeText({ recipe, product }: { recipe: Recipe; product: ItemId }) {
  const perMinute = 60 / recipe.seconds;
  return (
    <p className="recipe">
      {inputsOf(recipe).map(([id, units]) => (
        <span key={id}>
          {units} <ItemName id={id} /> <span className="muted">{formatRate(units * perMinute)}</span>
        </span>
      ))}
      <span>
        → {recipe.output} <ItemName id={product} />{" "}
        <span className="muted">
          {formatRate(recipe.output * perMinute)}, {recipe.seconds} s each cycle
        </span>
      </span>
    </p>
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

import {
  chooseRecipes,
  type Direction,
  type FactoryFlow,
  findPlace,
  flowWith,
  holdingsOf,
  isMachine,
  type ItemId,
  ITEMS,
  type Layout,
  layoutPrice,
  MACHINES,
  minerIncome,
  type PartKind,
  solveFlow,
  type Square,
  type Station,
  storageAt,
  turned,
} from "@idle/shared";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { play } from "../audio";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { ACTIONS, type FactoryAction, factoryActionOf, isRightClickBound, useBindings } from "./bindings";
import { BlueprintsWindow } from "./BlueprintsWindow";
import { FactoryBoard, type Press } from "./FactoryBoard";
import {
  atCorner,
  type Box,
  boxAround,
  boxBetween,
  directionOf,
  draftOf,
  isSameLayout,
  leadBelt,
  movedParts,
  partAround,
  partAt,
  partsAt,
  partsIn,
  placePart,
  placeParts,
  redo,
  removeAt,
  removeParts,
  replacePart,
  setDraft,
  squaresBetween,
  turnedParts,
  undo,
  useClipboard,
  useDraft,
  withDraft,
  withoutStrayPorts,
} from "./factoryEdit";
import { Inspector, Production, SelectionPanel } from "./FactoryPanels";
import { PartIcon } from "./FactoryParts";
import { choosesPart, HINTS, isPartTool, itemsFor, nameOf, PART_KINDS, type Tool } from "./factoryTools";
import { formatCredits } from "./format";
import { Button, CloseButton } from "./kit/Button";
import { Actions, Panel, TitleBar } from "./kit/display";
import { pinRecipe, showPinnedRecipe, usePinnedRecipe } from "./pinnedRecipe";
import { RecipeChart, RecipesWindow, RecipeText } from "./RecipesWindow";
import { useUi } from "./state";

/** A press on the floor, until it is released. */
interface Stroke {
  start: Square;
  /** The square where it is. */
  at: Square;
  previous: Direction | null;
  moved: boolean;
  /** The layout before its first change. All its changes are undone together. */
  before: Layout | null;
  erases: boolean;
  /** Whether it selects an area. */
  area: boolean;
  /** Whether it adds to what is selected. */
  add: boolean;
  /** Parts that move along. */
  grip: Grip | null;
}

interface Grip {
  /** Where they were. */
  from: Layout;
  /** Where they would be dropped. */
  parts: Layout;
  /** From the top left corner of the box around them to where they are held. */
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
  const factory = { stationId, index };
  const assets = useGame((state) => state.assets);
  const { factories, ...holdings } = holdingsOf(assets, stationId);
  const built = factories[index]?.layout ?? NO_PARTS;
  const { layout: draft, past, future } = useDraft(factory);
  const layout = draft ?? built;
  const editable = docked?.id === stationId;
  const changed = !!draft && !isSameLayout(draft, built);

  const [tool, setTool] = useState<Tool>("select");
  const [direction, setDirection] = useState<Direction>(0);
  /** A square of each selected part. */
  const [selection, setSelection] = useState<readonly Square[]>([]);
  const [hover, setHover] = useState<Square | null>(null);
  /** What was last chosen for each kind of part. New ones start with it. */
  const [lastItems, setLastItems] = useState<Partial<Record<PartKind, ItemId>>>({});
  const [open, setOpen] = useState<"recipes" | "blueprints" | null>(null);
  const stroke = useRef<Stroke | null>(null);
  /** What is being dragged, once it has left its place. */
  const [dragged, setDragged] = useState<Grip | null>(null);
  const [area, setArea] = useState<Box | null>(null);
  /** What the stamp tool places. */
  const [stamp, setStamp] = useState<Layout>(NO_PARTS);
  const clipboard = useClipboard((state) => state.parts);
  const pin = usePinnedRecipe();
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  // Several pointer events can arrive before the next render.
  const current = () => draftOf(factory).layout ?? built;
  const change = (next: Layout) => {
    const before = current();
    if (next === before) return;
    play(next.length > before.length ? "place" : next.length < before.length ? "remove" : "change");
    const line = stroke.current;
    // During a stroke, belts can lead into machines that they only pass.
    if (!line) setDraft(factory, chooseRecipes(next, before), before);
    else {
      setDraft(factory, next, line.before ? undefined : before);
      line.before ??= before;
    }
  };

  const planned = changed ? withDraft(factories, index, layout) : factories;
  // A draft shows what it could do. What is built shows what it does.
  const income = minerIncome(holdings.miners ?? [], now);
  const flow = changed
    ? solveFlow(planned, () => false)
    : flowWith(planned, storageAt({ ...holdings, factories }, now), income);
  const own: FactoryFlow = flow.factories[index] ?? NO_FLOW;
  // The order of the parts must match the flow, also when the draft only differs in it.
  const shown = planned[index]?.layout ?? NO_PARTS;

  const selected = partsAt(shown, selection);
  const single = selected.length === 1 ? selected[0]! : null;
  const newPart = (kind: PartKind, square: Square) => partAround(kind, square, direction, lastItems[kind] ?? null);
  /** The stamp around a square, without what cannot be there. */
  const stamped = (square: Square) => {
    const { width, height } = boxAround(stamp);
    const corner = { x: square.x - Math.floor((width - 1) / 2), y: square.y - Math.floor((height - 1) / 2) };
    return withoutStrayPorts(movedParts(stamp, corner));
  };

  let target: Layout = NO_PARTS;
  const hovered = hover && partAt(shown, hover);
  if (dragged) target = dragged.parts;
  else if (hover && editable && isPartTool(tool)) {
    if (!hovered || !choosesPart(tool, hovered.kind)) target = [newPart(tool, hover)];
  }
  else if (hover && editable && tool === "stamp") target = stamped(hover);
  const others = dragged ? removeParts(shown, dragged.from) : shown;
  const ghost = target.length > 0 ? { parts: target, possible: placeParts(others, target) !== null } : null;
  const hasPort = target.some(({ kind }) => kind === "import" || kind === "export");

  const drag = (line: Stroke, grip: Grip) => {
    line.grip = grip;
    setDragged(grip);
  };
  const endStroke = () => {
    const before = stroke.current?.before;
    stroke.current = null;
    if (before) {
      const next = chooseRecipes(current(), before);
      if (next !== current()) setDraft(factory, next);
    }
    setDragged(null);
    setArea(null);
  };

  const onStart = (square: Square, { touch, add, right }: Press) => {
    // Puts down the part that was about to be placed.
    if (right && (isPartTool(tool) || tool === "stamp")) return chooseTool("select");
    if (right && !(editable && isRightClickBound())) return;
    const erases = editable && (right || tool === "erase");
    const part = partAt(current(), square);
    const chosen = selected.some((other) => other === part);
    // A finger may be about to scroll instead.
    const held = part && editable && !erases && tool === "select" && !add && (chosen || !touch);
    const from = !held ? NO_PARTS : chosen ? selected : [part];
    const corner = held ? boxAround(from) : square;
    stroke.current = {
      start: square,
      at: square,
      previous: null,
      moved: false,
      before: null,
      erases,
      area: !erases && (tool === "area" || (tool === "select" && !touch && !held)),
      add,
      grip: held ? { from, parts: from, offset: { x: square.x - corner.x, y: square.y - corner.y } } : null,
    };
    if (erases) change(removeAt(current(), square));
  };
  const onMove = (square: Square, pressed: boolean) => {
    if (hover?.x !== square.x || hover.y !== square.y) setHover(square);
    const line = stroke.current;
    if (!pressed || !line || (line.at.x === square.x && line.at.y === square.y)) return;
    if (line.area) {
      line.at = square;
      line.moved = true;
      setArea(boxBetween(line.start, square));
    } else if (line.grip) {
      line.at = square;
      const { parts, offset } = line.grip;
      drag(line, { ...line.grip, parts: movedParts(parts, { x: square.x - offset.x, y: square.y - offset.y }) });
    } else if (line.erases || (editable && tool === "belt")) {
      for (const next of squaresBetween(line.at, square)) {
        if (line.erases) change(removeAt(current(), next));
        else {
          if (!partAt(current(), line.at)) change([...current(), partAround("belt", line.at, 0, null)]);
          change(leadBelt(current(), line.at, next, line.previous));
        }
        line.previous = directionOf(line.at, next);
        line.at = next;
        line.moved = true;
      }
    }
  };
  const onEnd = (square: Square | null) => {
    const line = stroke.current;
    endStroke();
    if (!square || !line || line.erases) return;
    if (line.area && (line.moved || tool === "area")) {
      const found = partsIn(current(), boxBetween(line.start, square));
      setSelection(line.add ? [...selected, ...found] : found);
      setTool("select");
    } else if (line.grip && line.grip.parts !== line.grip.from) {
      const { from, parts } = line.grip;
      const next = isSameLayout(from, parts) ? null : placeParts(removeParts(current(), from), parts);
      if (next) change(next);
      setSelection(next ? parts : from);
    } else if (tool === "select" || !editable) {
      const part = partAt(current(), square);
      if (!line.add) setSelection(part ? [part] : []);
      else if (part) {
        const rest = selected.filter((other) => other !== part);
        setSelection(rest.length < selected.length ? rest : [...rest, part]);
      }
    } else if (tool === "stamp") {
      const next = placeParts(current(), stamped(square));
      if (next) change(next);
    } else if (isPartTool(tool) && !line.moved) {
      const there = partAt(current(), square);
      if (there && choosesPart(tool, there.kind)) {
        setSelection([there]);
        setTool("select");
        return;
      }
      const part = newPart(tool, square);
      const next = placePart(current(), part);
      if (!next) return;
      change(next);
      if (itemsFor(tool).length === 0) return;
      // The next step is to choose what it does.
      setSelection([part]);
      setTool("select");
    }
  };

  const chooseTool = (next: Tool) => {
    endStroke();
    setTool(next);
  };
  const place = (parts: Layout) => {
    setStamp(parts);
    chooseTool("stamp");
  };

  const cost = layoutPrice(layout) - layoutPrice(built);
  const affordable = assets.credits >= cost;
  const canBuild = changed && editable && online && affordable;

  const copy = () => {
    if (selected.length === 0) return;
    const parts = atCorner(selected);
    useClipboard.setState({ parts });
    if (editable) place(parts);
  };
  const rotate = (by: 1 | -1) => {
    const line = stroke.current;
    if (line?.grip) {
      const { from, parts, offset } = line.grip;
      const { x, y, width, height } = boxAround(parts);
      // The pointer keeps holding the same part, as far as there is room.
      const held = by === 1 ? { x: height - 1 - offset.y, y: offset.x } : { x: offset.y, y: width - 1 - offset.x };
      const corner = { x: x + offset.x - held.x, y: y + offset.y - held.y };
      drag(line, { from, parts: movedParts(turnedParts(parts, by), corner), offset: held });
    } else if (tool === "stamp") setStamp(atCorner(turnedParts(stamp, by)));
    else if (tool === "select" && selected.length > 0) {
      const around = turnedParts(selected, by);
      const parts = single ? around : movedParts(around, boxAround(selected));
      const next = placeParts(removeParts(current(), selected), parts);
      if (!next) return;
      change(next);
      setSelection(parts);
    } else setDirection(turned(direction, by));
  };
  const remove = () => {
    if (dragged || selected.length === 0) return;
    change(removeParts(current(), selected));
    setSelection([]);
  };
  const removeHovered = () => {
    if (!dragged && hover) change(removeAt(current(), hover));
  };
  /** Continues with a part like the one under the mouse. */
  const pick = () => {
    const part = hover && partAt(shown, hover);
    if (!part) return chooseTool("select");
    chooseTool(part.kind);
    setDirection(part.direction);
    if (part.item) setLastItems({ ...lastItems, [part.kind]: part.item });
  };
  const step = (go: typeof undo) => {
    endStroke();
    play("change");
    go(factory, current());
  };
  const paste = () => clipboard && place(clipboard);
  const build = () => {
    if (!canBuild) return;
    play("build");
    orders.design({ factory: index, layout });
  };

  const run = (action: FactoryAction) => {
    switch (action) {
      case "recipes":
      case "blueprints":
        endStroke();
        return setOpen(action);
      case "copy":
        return copy();
    }
    if (!editable) return;
    switch (action) {
      case "rotate":
        return rotate(1);
      case "rotateBack":
        return rotate(-1);
      case "remove":
        return remove();
      case "removeHovered":
        return removeHovered();
      case "pick":
        return pick();
      case "undo":
        return step(undo);
      case "redo":
        return step(redo);
      case "paste":
        return paste();
      case "build":
        return build();
      default:
        return chooseTool(action);
    }
  };
  /** Returns whether there was something to cancel. */
  const cancel = (): boolean => {
    if (dragged || area || tool !== "select") chooseTool("select");
    else if (selected.length > 0) setSelection([]);
    else return false;
    return true;
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.target instanceof HTMLSelectElement || document.querySelector("dialog:modal")) return;
    const action = factoryActionOf(event);
    // Without anything to cancel, Escape closes the factory.
    if (!action && !(event.code === "Escape" && cancel())) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (action && (!event.repeat || action === "undo" || action === "redo")) run(action);
  });
  useEffect(() => {
    // The focus can be anywhere, for example after its button has gone. Comes before the keys of the game.
    const listener = (event: KeyboardEvent) => onKey(event);
    addEventListener("keydown", listener, { capture: true });
    return () => removeEventListener("keydown", listener, { capture: true });
  }, []);

  return (
    <div ref={dialog} className="screen" role="dialog" aria-label="Factory" tabIndex={-1}>
      <TitleBar
        title={`Factory ${index + 1}`}
        aside={`${findPlace(stationId)?.name ?? ""}${factories[index]?.off ? " · Switched off" : ""}`}
      >
        <div className="header-buttons">
          <Button onClick={() => setOpen("blueprints")}>
            Blueprints <Key action="blueprints" />
          </Button>
          <Button onClick={() => setOpen("recipes")}>
            Recipes <Key action="recipes" />
          </Button>
          {pin.item && (
            <Button pressed={pin.shown} onClick={() => showPinnedRecipe(!pin.shown)}>
              Pinned recipe
            </Button>
          )}
          <CloseButton label="Close factory" onClick={() => useUi.setState({ factory: null })} />
        </div>
      </TitleBar>
      {editable && (
        <div className="tools" role="toolbar" aria-label="Parts">
          <ToolButton id="select" tool={tool} onChoose={chooseTool}>
            Select
          </ToolButton>
          <ToolButton id="area" tool={tool} onChoose={chooseTool}>
            Select area
          </ToolButton>
          <Button disabled={past.length === 0} onClick={() => step(undo)}>
            Undo <Key action="undo" />
          </Button>
          <Button disabled={future.length === 0} onClick={() => step(redo)}>
            Redo <Key action="redo" />
          </Button>
          {PART_KINDS.map((id) => (
            <ToolButton key={id} id={id} tool={tool} onChoose={chooseTool}>
              <PartIcon kind={id} />
              {nameOf(id)}
              {isMachine(id) && <span className="muted">{formatCredits(MACHINES[id].price)}</span>}
            </ToolButton>
          ))}
          <ToolButton id="erase" tool={tool} onChoose={chooseTool}>
            Erase
          </ToolButton>
          <Button className="rotate" onClick={() => rotate(1)}>
            Rotate {isPartTool(tool) && ["→", "↓", "←", "↑"][direction]} <Key action="rotate" />
          </Button>
          <Button disabled={!clipboard} pressed={tool === "stamp"} onClick={paste}>
            Paste <Key action="paste" />
          </Button>
        </div>
      )}
      <div className="floor-frame">
        {pin.item && pin.shown && (
          <section className="pinned-recipe" aria-label="Pinned recipe">
            <TitleBar title="Pinned" aside={ITEMS[pin.item].name}>
              <Button variant="quiet" onClick={() => pinRecipe(null)}>
                Unpin
              </Button>
              <CloseButton label="Hide pinned recipe" onClick={() => showPinnedRecipe(false)} />
            </TitleBar>
            <RecipeText product={pin.item} />
            <RecipeChart product={pin.item} onChoose={pinRecipe} />
          </section>
        )}
      <div className="floor-area">
        <FactoryBoard
          layout={shown}
          flow={own}
          selected={selected}
          moving={dragged?.from ?? NO_PARTS}
          area={area}
          ghost={ghost}
          showEdge={editable && (hasPort || tool === "import" || tool === "export")}
          drawing={editable && tool !== "select"}
          movable={editable && tool === "select"}
          onStart={onStart}
          onMove={onMove}
          onEnd={onEnd}
          onLeave={() => setHover(null)}
        />
      </div>
      </div>
      <div className="factory-bottom">
        <Panel label="Part">
          {selected.length > 1 && tool === "select" ? (
            <SelectionPanel
              parts={selected}
              editable={editable}
              onRotate={() => rotate(1)}
              onCopy={copy}
              onSave={() => setOpen("blueprints")}
              onRemove={remove}
            />
          ) : single && tool === "select" ? (
            <Inspector
              part={single}
              flow={own}
              position={shown.indexOf(single)}
              editable={editable}
              onChoose={(item) => {
                change(replacePart(shown, single, { ...single, item }));
                if (item) setLastItems({ ...lastItems, [single.kind]: item });
              }}
              onRotate={() => rotate(1)}
              onCopy={copy}
              onRemove={remove}
            />
          ) : (
            <>
              <p className="muted">{editable ? HINTS[tool] : "Dock here to change this factory."}</p>
              {editable && (
                <p className="muted key-hints">
                  Drag over free squares to select several parts, and copy them with <Key action="copy" />.{" "}
                  <Key action="pick" /> picks the part under the mouse, <Key action="removeHovered" /> removes it, <Key action="rotateBack" /> rotates back,{" "}
                  <kbd className="key">Esc</kbd> cancels.
                </p>
              )}
            </>
          )}
        </Panel>
        <Panel label="Production">
          <Production layout={shown} flow={own} changed={changed} />
          {changed && (
            <Actions>
              <Button onClick={() => setDraft(factory, undefined, layout)}>
                Discard
              </Button>
              <Button variant="primary" disabled={!canBuild} onClick={build}>
                {affordable ? "Build" : "Too expensive:"}
                {cost > 0 && ` for ${formatCredits(cost)}`}
                {cost < 0 && ` and get ${formatCredits(-cost)}`} <Key action="build" />
              </Button>
            </Actions>
          )}
        </Panel>
      </div>
      {open === "recipes" && (
        <RecipesWindow first={single && isMachine(single.kind) ? single.item : null} onClose={() => setOpen(null)} />
      )}
      {open === "blueprints" && (
        <BlueprintsWindow
          parts={selected.length > 0 ? selected : shown}
          whole={selected.length === 0}
          editable={editable}
          onPlace={(parts) => {
            setOpen(null);
            place(atCorner(parts));
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

const NO_PARTS: Layout = [];
const NO_FLOW: FactoryFlow = { parts: [], machines: new Map(), arrivals: [] };

/** The key for an action. Hidden without a mouse, where there is usually no keyboard either. */
function Key({ action }: { action: FactoryAction }) {
  const binding = useBindings((bindings) => bindings[action][0] ?? bindings[action][1]);
  return (
    binding && (
      <kbd className="key" aria-hidden="true">
        {binding.label}
      </kbd>
    )
  );
}

interface ToolButtonProps {
  id: Exclude<Tool, "stamp">;
  tool: Tool;
  onChoose(tool: Tool): void;
  children: ReactNode;
}

function ToolButton({ id, tool, onChoose, children }: ToolButtonProps) {
  return (
    <Button aria-label={ACTIONS[id]} pressed={tool === id} onClick={() => onChoose(id)}>
      {children}
      <Key action={id} />
    </Button>
  );
}

import {
  BELT_RATE,
  type Cargo,
  type FactoryFlow,
  isMachine,
  ITEM_IDS,
  type ItemId,
  ITEMS,
  type Layout,
  layoutPrice,
  MACHINES,
  type MachineId,
  type Part,
  type PartKind,
} from "@idle/shared";
import { itemsFor, nameOf } from "./factoryTools";
import { formatCredits, formatRate } from "./format";
import { ItemName } from "./ItemName";
import { RecipeText } from "./RecipesWindow";

interface SelectionPanelProps {
  parts: Layout;
  editable: boolean;
  onRotate(): void;
  onCopy(): void;
  onSave(): void;
  onRemove(): void;
}

/** Several selected parts. */
export function SelectionPanel({ parts, editable, onRotate, onCopy, onSave, onRemove }: SelectionPanelProps) {
  const price = layoutPrice(parts);
  return (
    <>
      <div className="inspector">
        <strong>{parts.length} parts</strong>
        {editable && (
          <button type="button" onClick={onRotate}>
            Turn
          </button>
        )}
        <button type="button" onClick={onCopy}>
          Copy
        </button>
        <button type="button" onClick={onSave}>
          Save as blueprint
        </button>
        {editable && (
          <button type="button" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      <p className="muted">
        {editable && "Drag one of them to move all. "}
        {price > 0 && `The machines cost ${formatCredits(price)}.`}
      </p>
    </>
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
  onCopy(): void;
  onRemove(): void;
}

/** One selected part. */
export function Inspector({ part, flow, position, editable, onChoose, onRotate, onCopy, onRemove }: InspectorProps) {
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
            <button type="button" onClick={onCopy}>
              Copy
            </button>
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
export function Production({ layout, flow, changed }: { layout: Layout; flow: FactoryFlow; changed: boolean }) {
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

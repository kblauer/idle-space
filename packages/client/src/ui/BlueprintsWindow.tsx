import { type Blueprint, BLUEPRINT_LIMIT, BLUEPRINT_NAME_MAX, type Layout, layoutPrice } from "@idle/shared";
import { type FormEvent, memo, useEffect, useRef, useState } from "react";
import { deleteBlueprint, loadBlueprints, saveBlueprint } from "../net/connection";
import { StillParts } from "./FactoryBoard";
import { atCorner, boxAround } from "./factoryEdit";
import { formatCredits } from "./format";

const FAILED = "That did not work. Please try again.";

interface BlueprintsWindowProps {
  /** What can be saved. */
  parts: Layout;
  /** Whether `parts` is everything in the factory, because nothing is selected. */
  whole: boolean;
  editable: boolean;
  onPlace(parts: Layout): void;
  onClose(): void;
}

/** The pilot's saved blueprints. They can be used in every factory. */
export function BlueprintsWindow({ parts, whole, editable, onPlace, onClose }: BlueprintsWindowProps) {
  const [blueprints, setBlueprints] = useState<readonly Blueprint[] | null>(null);
  const [message, setMessage] = useState("Loading…");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  /** The one to delete when that is confirmed. */
  const [doomed, setDoomed] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    let open = true;
    void loadBlueprints().then((loaded) => {
      if (!open) return;
      setBlueprints(loaded);
      setMessage(loaded ? "" : "Your blueprints could not be loaded. Please open this window again.");
    });
    return () => {
      open = false;
    };
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const reply = await saveBlueprint({ name: name.trim(), parts: atCorner(parts) });
    setBusy(false);
    if (reply.result === "ok") {
      setBlueprints((others) => [...(others ?? []), reply.blueprint]);
      setName("");
      setMessage(`“${reply.blueprint.name}” is saved.`);
    } else {
      setMessage(
        reply.result === "full" ? `You have ${BLUEPRINT_LIMIT} blueprints. Delete one to save another.` : FAILED,
      );
    }
  };

  const remove = async (id: string) => {
    if (doomed !== id) return setDoomed(id);
    setBusy(true);
    const gone = await deleteBlueprint(id);
    setBusy(false);
    setDoomed(null);
    if (gone) setBlueprints((others) => others?.filter((blueprint) => blueprint.id !== id) ?? null);
    setMessage(gone ? "" : FAILED);
  };

  return (
    <dialog
      ref={dialog}
      className="recipes blueprints"
      aria-label="Blueprints"
      onClose={onClose}
      // Keys must not change the factory behind it.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <strong>Blueprints</strong>
        <button type="button" aria-label="Close blueprints" onClick={onClose}>
          ✕
        </button>
      </header>
      {parts.length > 0 ? (
        <form className="blueprint-form" onSubmit={(event) => void save(event)}>
          <Drawing parts={parts} />
          <label>
            {whole ? "Save the whole factory" : `Save ${parts.length} selected ${parts.length === 1 ? "part" : "parts"}`}
            <input
              value={name}
              maxLength={BLUEPRINT_NAME_MAX}
              placeholder="Name"
              autoComplete="off"
              onChange={({ target }) => setName(target.value)}
            />
          </label>
          <button type="submit" className="primary" disabled={busy || !blueprints || !name.trim()}>
            Save
          </button>
        </form>
      ) : (
        <p className="muted">There is nothing in this factory to save yet.</p>
      )}
      <p className="muted" role="status">
        {message || (blueprints?.length === 0 && "You have no blueprints yet.")}
      </p>
      <ul className="blueprint-list">
        {blueprints?.map(({ id, name, parts }) => {
          const price = layoutPrice(parts);
          return (
            <li key={id} aria-label={name}>
              <Drawing parts={parts} />
              <strong>{name}</strong>
              <span className="muted">
                {parts.length} {parts.length === 1 ? "part" : "parts"}
                {price > 0 && ` · ${formatCredits(price)}`}
              </span>
              <div className="actions">
                <button type="button" className="primary" disabled={!editable} onClick={() => onPlace(parts)}>
                  Place
                </button>
                <button type="button" disabled={busy} onClick={() => void remove(id)}>
                  {doomed === id ? "Really delete?" : "Delete"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}

const Drawing = memo(function Drawing({ parts }: { parts: Layout }) {
  const { x, y, width, height } = boxAround(parts);
  return (
    <svg
      viewBox={`${x - 0.2} ${y - 0.2} ${width + 0.4} ${height + 0.4}`}
      className="blueprint-drawing"
      aria-hidden="true"
    >
      <StillParts parts={parts} />
    </svg>
  );
});

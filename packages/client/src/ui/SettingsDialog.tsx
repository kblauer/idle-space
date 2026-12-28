import { useEffect, useRef, useState } from "react";
import { type Action, ACTION_IDS, ACTIONS, bind, bindingOf, resetBindings, useBindings } from "./bindings";
import { setSettingsOpen } from "./state";

export function SettingsDialog() {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  return (
    <div className="overlay">
      <div ref={dialog} className="panel settings" role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1}>
        <header>
          <strong>Settings</strong>
          <button type="button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>
            ✕
          </button>
        </header>
        <Controls />
      </div>
    </div>
  );
}

interface Slot {
  action: Action;
  slot: 0 | 1;
}

function Controls() {
  const bindings = useBindings();
  const [listening, setListening] = useState<Slot | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!listening) return;
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const down = (event: KeyboardEvent) => {
      // Neither the game nor the focused button may react to this key.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === "Escape") {
        setListening(null);
        return;
      }
      const binding = bindingOf(event);
      if (!binding) {
        setMessage("That key cannot be used. Press another one, or Escape to cancel.");
        return;
      }
      const { action, slot } = listening;
      const current = useBindings.getState();
      const taken = ACTION_IDS.find((id) => id !== action && current[id].some((other) => other?.code === binding.code));
      bind(action, slot, binding);
      setMessage(taken ? `${binding.label} was taken from “${ACTIONS[taken]}”.` : "");
      setListening(null);
    };
    addEventListener("keydown", down, options);
    // A click anywhere else cancels. The clicked button still gets its click.
    addEventListener("pointerdown", () => setListening(null), options);
    return () => controller.abort();
  }, [listening]);

  return (
    <section aria-labelledby="controls-title">
      <h2 id="controls-title">Controls</h2>
      <p className="muted">
        Choose a key to change it, then press the new one. Drag to look around, and scroll or pinch to zoom.
      </p>
      <div className="bindings">
        {ACTION_IDS.map((action) => (
          <div key={action} className="binding" role="group" aria-label={ACTIONS[action]}>
            <span>{ACTIONS[action]}</span>
            {([0, 1] as const).map((slot) => {
              const active = listening?.action === action && listening.slot === slot;
              const binding = bindings[action][slot];
              const name = `${slot === 0 ? "Main" : "Alternative"} key for ${ACTIONS[action]}`;
              return (
                <span key={slot} className="binding-slot">
                  <button
                    type="button"
                    aria-label={`${name}: ${active ? "press a key" : (binding?.label ?? "none")}`}
                    aria-pressed={active}
                    onClick={() => {
                      setMessage("");
                      setListening({ action, slot });
                    }}
                  >
                    {active ? "Press a key" : (binding?.label ?? "–")}
                  </button>
                  {binding && !active && (
                    <button
                      type="button"
                      className="binding-clear"
                      aria-label={`Clear ${name}`}
                      onClick={() => bind(action, slot, null)}
                    >
                      ✕
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="muted" role="status">
        {message}
      </p>
      <button
        type="button"
        onClick={() => {
          resetBindings();
          setMessage("Default controls restored.");
        }}
      >
        Restore defaults
      </button>
    </section>
  );
}

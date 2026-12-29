import { useEffect, useState } from "react";
import { play } from "../audio";
import { type Channel, setVolume, useVolume } from "../audio/volume";
import {
  type Action,
  ACTIONS,
  actionWith,
  bind,
  bindingOf,
  isModifier,
  resetBindings,
  RIGHT_CLICK,
  type Section,
  sectionOf,
  SECTIONS,
  useBindings,
} from "./bindings";
import { Button } from "./kit/Button";
import { Section as WindowSection } from "./kit/display";
import { Window } from "./kit/Window";
import { resetWindows } from "./windows";

export function SettingsDialog() {
  return (
    <Window id="settings" title="Settings">
      <Sound />
      <WindowSection title="Windows">
        <p className="muted">Drag a window by its title, and resize it at its lower right corner.</p>
        <Button onClick={resetWindows}>Reset window layout</Button>
      </WindowSection>
      <Controls />
    </Window>
  );
}

const CHANNELS: Record<Channel, string> = { music: "Music", effects: "Effects" };

function Sound() {
  const volume = useVolume();
  return (
    <WindowSection title="Sound">
      {(Object.keys(CHANNELS) as Channel[]).map((channel) => (
        <label key={channel} className="volume">
          <span>{CHANNELS[channel]}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume[channel]}
            aria-label={`${CHANNELS[channel]} volume`}
            onChange={(event) => {
              setVolume(channel, event.target.valueAsNumber);
              if (channel === "effects") play("change");
            }}
          />
          <span>{Math.round(volume[channel] * 100)}%</span>
        </label>
      ))}
    </WindowSection>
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
      const { action, slot } = listening;
      const section = sectionOf(action);
      if (isModifier(event, section)) return;
      const binding = bindingOf(event, section);
      if (!binding) {
        setMessage("That key cannot be used. Press another one, or Escape to cancel.");
        return;
      }
      const taken = actionWith(binding, action);
      bind(action, slot, binding);
      setMessage(taken ? `${binding.label} was taken from “${ACTIONS[taken]}”.` : "");
      setListening(null);
    };
    addEventListener("keydown", down, options);
    // A click anywhere else cancels. The clicked button still gets its click.
    const press = (event: PointerEvent) => {
      if (event.button === 2 && listening.action === "removeHovered") bind(listening.action, listening.slot, RIGHT_CLICK);
      setListening(null);
    };
    addEventListener("pointerdown", press, options);
    return () => controller.abort();
  }, [listening]);

  return (
    <WindowSection title="Controls">
      <p className="muted">
        Choose a key to change it, then press the new one. Keys for factories can be combined with Ctrl and Shift. In
        flight, drag to look around, and scroll or pinch to zoom.
      </p>
      {(Object.keys(SECTIONS) as Section[]).map((section) => (
        <section
          key={section}
          aria-label={SECTIONS[section].title}
          onContextMenu={(event) => event.preventDefault()}
        >
          <h3>{SECTIONS[section].title}</h3>
          <div className="bindings">
            {SECTIONS[section].actions.map((action) => (
              <div key={action} className="binding" role="group" aria-label={ACTIONS[action]}>
                <span>{ACTIONS[action]}</span>
                {([0, 1] as const).map((slot) => {
                  const active = listening?.action === action && listening.slot === slot;
                  const binding = bindings[action][slot];
                  const name = `${slot === 0 ? "Main" : "Alternative"} key for ${ACTIONS[action]}`;
                  return (
                    <span key={slot} className="binding-slot">
                      <Button
                        aria-label={`${name}: ${active ? "press a key" : (binding?.label ?? "none")}`}
                        pressed={active}
                        onClick={() => {
                          setMessage("");
                          setListening({ action, slot });
                        }}
                      >
                        {active ? "Press a key" : (binding?.label ?? "–")}
                      </Button>
                      {binding && !active && (
                        <Button
                          variant="quiet"
                          className="binding-clear"
                          aria-label={`Clear ${name}`}
                          onClick={() => bind(action, slot, null)}
                        >
                          ✕
                        </Button>
                      )}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="muted settings-message" role="status">
        {message}
      </p>
      <Button
        onClick={() => {
          resetBindings();
          setMessage("Default controls restored.");
        }}
      >
        Restore defaults
      </Button>
    </WindowSection>
  );
}

import { type PointerEvent, useEffect, useRef } from "react";
import { type Action, type Bindings, useBindings } from "./bindings";
import { steer, stick } from "./helm";
import { useUi } from "./state";

/** How far the knob moves, in pixels. */
const TRAVEL = 44;

function hintOf(bindings: Bindings): string {
  const keys = (...actions: Action[]) =>
    actions.flatMap((action) => bindings[action].flatMap((binding) => binding?.label ?? [])).join(" ");
  const hints = [
    [keys("throttleUp", "throttleDown"), "throttle"],
    [keys("turnLeft", "turnRight", "pitchUp", "pitchDown"), "steer"],
    [keys("stop"), "stop"],
  ];
  return hints
    .filter(([labels]) => labels)
    .map((hint) => hint.join(" "))
    .join(" · ");
}

/** Stick and throttle. The keyboard works at the same time. */
export function HelmControls() {
  const throttle = useUi((state) => state.throttle);
  const bindings = useBindings();
  const knob = useRef<HTMLDivElement>(null);
  useEffect(steer, []);

  const deflect = (x: number, y: number) => {
    Object.assign(stick, { x, y });
    if (knob.current) knob.current.style.transform = `translate(${x * TRAVEL}px, ${-y * TRAVEL}px)`;
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left - box.width / 2) / TRAVEL;
    const y = (box.top + box.height / 2 - event.clientY) / TRAVEL;
    const size = Math.max(1, Math.hypot(x, y));
    deflect(x / size, y / size);
  };

  return (
    <div className="helm" role="group" aria-label="Helm">
      <div
        className="stick"
        data-testid="stick"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event);
        }}
        onPointerMove={move}
        onPointerUp={() => deflect(0, 0)}
        onPointerCancel={() => deflect(0, 0)}
      >
        <div ref={knob} className="knob" />
      </div>
      <p className="muted helm-keys">{hintOf(bindings)}</p>
      <label className="throttle">
        <span>{Math.round(throttle * 100)}%</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={throttle}
          aria-label="Throttle"
          onChange={(event) => useUi.setState({ throttle: event.target.valueAsNumber })}
        />
      </label>
    </div>
  );
}

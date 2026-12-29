import { dockedAt, type HelmOrder, isDriveEngaged, isFighting, length, statsOf, type Vec3 } from "@idle/shared";
import { orders } from "../net/connection";
import { serverNow, type Ship, useGame } from "../net/store";
import { frame } from "../scene/frame";
import { focusNext } from "./BattlePanel";
import { type Action, actionOfKey } from "./bindings";
import { useUi } from "./state";
import { closeWindow, toggleWindow, useWindows } from "./windows";

/** Radians per second at full deflection. */
const TURN_RATE = 0.9;
const MAX_PITCH = 1.35;
const THROTTLE_RATE = 0.6;
/** Well below the server's message limit. */
const SEND_INTERVAL_MS = 100;

const STEERING: Partial<Record<Action, { turn?: number; pitch?: number; throttle?: number }>> = {
  throttleUp: { throttle: 1 },
  throttleDown: { throttle: -1 },
  turnLeft: { turn: -1 },
  turnRight: { turn: 1 },
  pitchUp: { pitch: 1 },
  pitchDown: { pitch: -1 },
};
/** Codes of the steering keys that are held down. */
const pressed = new Set<string>();
/** Deflection of the on-screen stick, -1 to 1. Positive is right and up. */
export const stick = { x: 0, y: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function canSteer(ship: Ship, now: number): boolean {
  return !dockedAt(ship.flight, now) && !isDriveEngaged(ship.flight, now) && !isFighting(ship.battle, now);
}

export function takeHelm(): void {
  const { ships, playerId, status, assets } = useGame.getState();
  const ship = playerId ? ships[playerId] : undefined;
  if (useUi.getState().helm || !ship || status !== "online" || !canSteer(ship, serverNow())) return;
  const throttle = Math.min(1, length(frame.own.velocity) / statsOf(assets).speed);
  useUi.setState({ helm: true, throttle, selection: null });
}

export function leaveHelm(): void {
  useUi.setState({ helm: false });
}

/** Steers until the returned function is called. */
export function steer(): () => void {
  const { x, y, z } = frame.own.heading;
  let yaw = Math.atan2(x, z);
  let pitch = Math.asin(clamp(y, -1, 1));
  let last = performance.now();
  let sentAt = -Infinity;
  let sent = "";
  let request = requestAnimationFrame(tick);

  function tick(now: number) {
    // After a pause, as in a background tab, do not jump.
    const seconds = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    let turn = stick.x;
    let lift = stick.y;
    let throttle = useUi.getState().throttle;
    for (const code of pressed) {
      const action = actionOfKey(code);
      const effect = action && STEERING[action];
      turn += effect?.turn ?? 0;
      lift += effect?.pitch ?? 0;
      throttle += (effect?.throttle ?? 0) * THROTTLE_RATE * seconds;
    }
    throttle = clamp(throttle, 0, 1);
    if (throttle !== useUi.getState().throttle) useUi.setState({ throttle });
    // The angle grows counterclockwise, so a right turn reduces it.
    yaw -= clamp(turn, -1, 1) * TURN_RATE * seconds;
    pitch = clamp(pitch + clamp(lift, -1, 1) * TURN_RATE * seconds, -MAX_PITCH, MAX_PITCH);

    const heading: Vec3 = {
      x: Math.sin(yaw) * Math.cos(pitch),
      y: Math.sin(pitch),
      z: Math.cos(yaw) * Math.cos(pitch),
    };
    frame.helmHeading = heading;
    if (now - sentAt >= SEND_INTERVAL_MS) {
      const order: HelmOrder = { heading, throttle };
      const text = JSON.stringify(order);
      if (text !== sent) {
        orders.helm(order);
        sent = text;
        sentAt = now;
      }
    }
    request = requestAnimationFrame(tick);
  }

  return () => {
    cancelAnimationFrame(request);
    frame.helmHeading = null;
    stick.x = stick.y = 0;
  };
}

/** Listens for the keyboard until the returned function is called. Any steering key takes the helm. */
export function listenToKeys(): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const down = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // The browser closes it with Escape. It may not have the focus, so it cannot keep the keys to itself.
    if (document.querySelector("dialog:modal")) return;
    const { helm, factory } = useUi.getState();
    if (event.code === "Escape") {
      const front = useWindows.getState().open.at(-1);
      if (factory) useUi.setState({ factory: null });
      else if (front) closeWindow(front);
      else useUi.setState({ selection: null });
      return;
    }
    const action = actionOfKey(event.code);
    if (!action || factory) return;
    // The throttle slider handles arrow keys itself, and other fields need all keys.
    if (event.target instanceof HTMLSelectElement) return;
    if (event.target instanceof HTMLInputElement && (event.target.type !== "range" || event.code.startsWith("Arrow"))) {
      return;
    }
    event.preventDefault();
    if (action === "map") {
      if (!event.repeat) toggleWindow("map");
    } else if (action === "focus") {
      if (!event.repeat) focusNext();
    } else if (action === "overcharge" || action === "brace" || action === "pulse") {
      if (!event.repeat) orders.battle({ kind: action });
    } else if (action === "stop") {
      if (helm) useUi.setState({ throttle: 0 });
    } else {
      pressed.add(event.code);
      takeHelm();
    }
  };
  const up = (event: KeyboardEvent) => {
    pressed.delete(event.code);
    // Space would also click the focused button, if it is used for flying.
    const inWindow = event.target instanceof Element && event.target.closest('[role="dialog"]');
    if (event.code === "Space" && !inWindow && actionOfKey("Space")) event.preventDefault();
  };
  addEventListener("keydown", down, { signal });
  addEventListener("keyup", up, { signal });
  addEventListener("blur", () => pressed.clear(), { signal });
  return () => {
    controller.abort();
    pressed.clear();
  };
}

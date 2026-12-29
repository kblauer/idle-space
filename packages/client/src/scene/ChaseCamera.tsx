import { length } from "@idle/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { MathUtils, type PerspectiveCamera } from "three";
import { useGame } from "../net/store";
import { frame, headingOf } from "./frame";
import { DESIGNS } from "./ships/shipModel";

// For the smallest ship. The camera stays further away from larger ones.
const MIN_DISTANCE = 45;
const MAX_DISTANCE = 9_000;
const FOV = 55;
/** A moving ship is viewed from behind again this long after the last drag. */
const RECENTER_AFTER_MS = 3_000;

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Follows behind the player's ship. Drag to look around, scroll or pinch to zoom. */
export function ChaseCamera() {
  const canvas = useThree((state) => state.gl.domElement);
  const view = useRef({
    /** Follow the ship's heading. */
    yaw: 0,
    pitch: 0,
    /** Added by dragging. */
    turn: 0,
    tilt: 0,
    distance: 105,
    zoom: 105,
    draggedAt: -Infinity,
    placed: false,
  });

  useEffect(() => {
    const state = view.current;
    const pointers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const zoomBy = (factor: number) => {
      state.zoom = MathUtils.clamp(state.zoom * factor, MIN_DISTANCE, MAX_DISTANCE);
    };
    const down = (event: PointerEvent) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const before = spread();
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      state.draggedAt = performance.now();
      if (pointers.size > 1) {
        const after = spread();
        if (before > 0 && after > 0) zoomBy(before / after);
        return;
      }
      state.turn = wrapAngle(state.turn - (event.clientX - last.x) * 0.006);
      state.tilt = MathUtils.clamp(state.tilt - (event.clientY - last.y) * 0.005, -1.4, 1.4);
    };
    const up = (event: PointerEvent) => void pointers.delete(event.pointerId);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomBy(Math.exp(MathUtils.clamp(event.deltaY, -200, 200) * 0.0015));
    };
    const controller = new AbortController();
    const { signal } = controller;
    canvas.addEventListener("pointerdown", down, { signal });
    canvas.addEventListener("pointermove", move, { signal });
    canvas.addEventListener("pointerup", up, { signal });
    canvas.addEventListener("pointercancel", up, { signal });
    canvas.addEventListener("wheel", wheel, { signal, passive: false });
    return () => controller.abort();
  }, [canvas]);

  useFrame((root, delta) => {
    const state = view.current;
    const camera = root.camera as PerspectiveCamera;
    const { x, y, z } = headingOf(frame.own);
    const follow = state.placed ? 1 - Math.exp(-delta * 2.2) : 1;
    state.placed = true;
    // Straight up or down has no direction to follow.
    if (Math.hypot(x, z) > 1e-3) state.yaw += wrapAngle(Math.atan2(x, z) - state.yaw) * follow;
    state.pitch += (Math.asin(MathUtils.clamp(y, -1, 1)) - state.pitch) * follow;

    const { arrived, velocity, leg } = frame.own;
    const moving = !arrived && (length(velocity) > 5 || leg.mode.startsWith("spool"));
    if (moving && performance.now() - state.draggedAt > RECENTER_AFTER_MS) {
      state.turn = MathUtils.damp(state.turn, 0, 2, delta);
      state.tilt = MathUtils.damp(state.tilt, 0, 2, delta);
    }
    state.distance = MathUtils.damp(state.distance, state.zoom * DESIGNS[useGame.getState().assets.ship].view, 8, delta);

    const yaw = state.yaw + state.turn;
    const pitch = MathUtils.clamp(state.pitch + state.tilt - 0.22, -1.5, 1.5);
    const flat = Math.cos(pitch) * state.distance;
    const rise = state.distance * 0.12;
    camera.position.set(-Math.sin(yaw) * flat, rise - Math.sin(pitch) * state.distance, -Math.cos(yaw) * flat);
    camera.lookAt(0, rise, 0);

    camera.fov = FOV + 8 * frame.ftl + 28 * frame.warp;
    camera.updateProjectionMatrix();
    // Markers are placed before the renderer would do this.
    camera.updateMatrixWorld();
  }, -1);

  return null;
}

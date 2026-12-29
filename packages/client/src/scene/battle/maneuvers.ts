import { APPROACH_MS, type Battle, battleAt, type Enemy, type EnemyId, sampleFlight, type Vec3 } from "@idle/shared";
import { Vector3 } from "three";
import type { Ship } from "../../net/store";
import { frame } from "../frame";
import { DESIGNS } from "../ships/shipModel";

/**
 * Where enemies are does not matter for a battle, so only clients work it out. It depends on nothing but the time, too:
 * they stay ahead of the ship, within the view of its camera, and move about there.
 */
interface Habit {
  /** To the smallest ship, in metres. The camera is further away from larger ones, and so are the enemies. */
  distance: number;
  /** How far it moves to all sides. */
  roam: number;
  /** Radians per second. */
  pace: number;
}

const HABITS: Readonly<Record<EnemyId, Habit>> = {
  gnat: { distance: 170, roam: 65, pace: 0.9 },
  talon: { distance: 230, roam: 75, pace: 0.65 },
  mantis: { distance: 330, roam: 45, pace: 0.3 },
  reaper: { distance: 520, roam: 35, pace: 0.16 },
  leviathan: { distance: 900, roam: 25, pace: 0.08 },
};

/** They arrive from this far away, and leave for there when they have won. */
const HORIZON = 9_000;
/** What was destroyed is still there until the last shot reaches it. */
export const SHOT_MS = 260;

const offset = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Where an enemy is, seen from a ship that flies towards +z. */
function offsetOf({ id, type, spawnAt }: Enemy, battle: Battle, view: number, now: number, target: Vector3): Vector3 {
  const { distance, roam, pace } = HABITS[type];
  const seconds = (now - battle.startAt) / 1_000;
  // Golden angles spread any number of enemies evenly.
  const turn = id * 2.39996;
  const spread = 0.12 + 0.36 * (((id * 0.618) % 1) ** 0.5);
  const away = distance * (0.85 + 0.3 * ((id * 0.755) % 1)) * (0.55 + 0.45 * view);
  const [a, b] = [seconds * pace + id * 1.7, seconds * pace * 0.73 + id * 2.9];
  target.set(
    Math.cos(turn) * spread * away * 1.15 + Math.sin(a) * roam,
    Math.sin(turn) * spread * away * 0.55 + Math.sin(b) * roam * 0.4 + away * 0.06,
    away + Math.cos(a * 0.8) * roam,
  );
  // They come fast and brake hard.
  const arrival = Math.min(1, Math.max(0, (now - spawnAt) / APPROACH_MS));
  target.z += HORIZON * (1 - arrival) ** 5;
  const { result, overAt } = battleAt(battle, frame.now);
  if (result === "lost") target.z += 40 * Math.max(0, (now - overAt) / 1_000) ** 4;
  return target;
}

/** Relative to the ship. */
export function enemyOffset(enemy: Enemy, ship: Ship, battle: Battle, now: number, target: Vector3): Vector3 {
  const { heading } = sampleFlight(ship.flight, now);
  return offsetOf(enemy, battle, DESIGNS[ship.model].view, now, target).applyAxisAngle(UP, Math.atan2(heading.x, heading.z));
}

/** In the system. */
export function enemyPosition(enemy: Enemy, ship: Ship, battle: Battle): Vec3 {
  const { position } = sampleFlight(ship.flight, frame.now);
  const { x, y, z } = enemyOffset(enemy, ship, battle, frame.now, offset);
  return { x: position.x + x, y: position.y + y, z: position.z + z };
}

/** Whether an enemy can be seen. */
export function isShown({ spawnAt, destroyedAt }: Enemy, battle: Battle, now: number): boolean {
  if (now < spawnAt || (destroyedAt !== null && now > destroyedAt + SHOT_MS)) return false;
  const { result, overAt } = battleAt(battle, now);
  return result !== "lost" || now < overAt + 4_000;
}

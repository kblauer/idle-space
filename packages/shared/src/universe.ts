import type { Vec3 } from "./travel";

export interface Destination {
  id: string;
  name: string;
  kind: "planet" | "station" | "asteroids";
  position: Vec3;
  radius: number;
  color: string;
}

export const DESTINATIONS: readonly Destination[] = [
  { id: "haven", name: "Haven Station", kind: "station", position: { x: 0, y: 0, z: 60 }, radius: 4, color: "#9fb4c7" },
  { id: "cinder", name: "Cinder", kind: "planet", position: { x: 70, y: 4, z: -20 }, radius: 8, color: "#d9643a" },
  { id: "verdance", name: "Verdance", kind: "planet", position: { x: -80, y: -6, z: 30 }, radius: 11, color: "#4fae6a" },
  { id: "drift", name: "The Drift", kind: "asteroids", position: { x: -40, y: 10, z: -95 }, radius: 9, color: "#8a7f72" },
  { id: "frostfall", name: "Frostfall", kind: "planet", position: { x: 110, y: -10, z: -110 }, radius: 10, color: "#8fd0e8" },
];

export const START_DESTINATION_ID = "haven";

export function findDestination(id: unknown): Destination | undefined {
  return DESTINATIONS.find((destination) => destination.id === id);
}

/**
 * Where a given ship parks. Derived from the ship id so that ships spread out
 * around a destination instead of overlapping.
 */
export function parkingSpot(destination: Destination, shipId: string): Vec3 {
  let hash = 0;
  for (const char of shipId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const angle = ((hash % 360) / 180) * Math.PI;
  const distance = destination.radius + 5 + (Math.floor(hash / 360) % 5);
  return {
    x: destination.position.x + Math.cos(angle) * distance,
    y: destination.position.y + 1,
    z: destination.position.z + Math.sin(angle) * distance,
  };
}

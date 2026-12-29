import { type MineralId, pickMineral } from "./minerals";
import { createRandom, hash } from "./random";
import { type AsteroidField, findPlace, findSystem } from "./universe";
import { add, distance, type Vec3 } from "./vec";

export interface Rock {
  /** The id of its field and its number there. */
  id: string;
  systemId: string;
  mineral: MineralId;
  position: Vec3;
  /** Mean radius. The surface is uneven, see `rockReach`. */
  size: number;
}

export const ROCKS_PER_FIELD = 260;
/** Arriving ships gather at the field's resting place, which stays free. */
const REST_CLEARANCE = 900;

const rocksByField = new Map<string, readonly Rock[]>();

/** No part of the rock is further from its centre than this. */
export function rockReach(rock: Rock): number {
  return rock.size * 1.55;
}

/** The same rocks on the server and on every client. */
export function rocksOf(field: AsteroidField): readonly Rock[] {
  let rocks = rocksByField.get(field.id);
  if (!rocks) {
    rocks = createRocks(field);
    rocksByField.set(field.id, rocks);
  }
  return rocks;
}

export function findRock(id: unknown): Rock | undefined {
  if (typeof id !== "string") return undefined;
  const [fieldId, index] = id.split(":");
  const field = findPlace(fieldId);
  if (field?.kind !== "asteroids") return undefined;
  const rock = rocksOf(field)[Number(index)];
  return rock?.id === id ? rock : undefined;
}

/** All rocks in a system, the closest first. */
export function rocksByDistance(systemId: string, from: Vec3): Rock[] {
  const fields = findSystem(systemId)?.places.filter((place) => place.kind === "asteroids") ?? [];
  return fields
    .flatMap(rocksOf)
    .map((rock) => ({ rock, away: distance(rock.position, from) }))
    .sort((a, b) => a.away - b.away)
    .map(({ rock }) => rock);
}

function createRocks(field: AsteroidField): Rock[] {
  const random = createRandom(hash(field.id));
  const rocks: Rock[] = [];
  while (rocks.length < ROCKS_PER_FIELD) {
    const angle = random() * 2 * Math.PI;
    const away = field.radius * Math.sqrt(random());
    const rock: Rock = {
      id: `${field.id}:${rocks.length}`,
      systemId: field.systemId,
      mineral: pickMineral(random()),
      // Many small ones and a few that are over a kilometre wide.
      size: 60 + 775 * random() ** 5,
      position: add(field.position, {
        x: Math.cos(angle) * away,
        y: (random() - 0.5) * field.radius * 0.35,
        z: Math.sin(angle) * away,
      }),
    };
    const reach = rockReach(rock);
    if (distance(rock.position, field.rest) < reach + REST_CLEARANCE) continue;
    if (rocks.some((other) => distance(other.position, rock.position) < reach + rockReach(other))) continue;
    rocks.push(rock);
  }
  return rocks;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * A trip as a pure function of time. The server only syncs the plan; every
 * client derives the position from it, so ships in flight cost no bandwidth
 * and keep travelling while their pilot is offline.
 */
export interface TravelPlan {
  destinationId: string;
  from: Vec3;
  to: Vec3;
  /** Server epoch ms. */
  departAt: number;
  /** Server epoch ms. */
  arriveAt: number;
}

/** Average speed in world units per second. */
export const STARTER_SHIP_SPEED = 6;
const MIN_TRIP_MS = 1_000;

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

export function tripDurationMs(from: Vec3, to: Vec3, speed: number): number {
  return Math.max(MIN_TRIP_MS, Math.round((distance(from, to) / speed) * 1000));
}

export function planTrip(from: Vec3, to: Vec3, destinationId: string, speed: number, now: number): TravelPlan {
  return { destinationId, from, to, departAt: now, arriveAt: now + tripDurationMs(from, to, speed) };
}

/** A plan for a ship that is already parked. */
export function parkedAt(position: Vec3, destinationId: string, now: number): TravelPlan {
  return { destinationId, from: position, to: position, departAt: now, arriveAt: now };
}

/** Linear progress of the trip in [0, 1]. */
export function progressAt(plan: TravelPlan, now: number): number {
  if (now >= plan.arriveAt) return 1;
  if (now <= plan.departAt) return 0;
  return (now - plan.departAt) / (plan.arriveAt - plan.departAt);
}

export function positionAt(plan: TravelPlan, now: number): Vec3 {
  const t = progressAt(plan, now);
  const eased = t * t * (3 - 2 * t);
  return {
    x: plan.from.x + (plan.to.x - plan.from.x) * eased,
    y: plan.from.y + (plan.to.y - plan.from.y) * eased,
    z: plan.from.z + (plan.to.z - plan.from.z) * eased,
  };
}

export function hasArrived(plan: TravelPlan, now: number): boolean {
  return now >= plan.arriveAt;
}

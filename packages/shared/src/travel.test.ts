import { describe, expect, it } from "vitest";
import { DESTINATIONS, hasArrived, parkedAt, parkingSpot, planTrip, positionAt, progressAt } from "./index";

const origin = { x: 0, y: 0, z: 0 };
const target = { x: 60, y: 0, z: 0 };

describe("travel", () => {
  const plan = planTrip(origin, target, "cinder", 6, 1_000);

  it("takes distance / speed", () => {
    expect(plan.arriveAt - plan.departAt).toBe(10_000);
  });

  it("starts at the origin, passes the midpoint and stops at the target", () => {
    expect(positionAt(plan, 0)).toEqual(origin);
    expect(positionAt(plan, 1_000)).toEqual(origin);
    expect(positionAt(plan, 6_000).x).toBeCloseTo(30);
    expect(positionAt(plan, 11_000)).toEqual(target);
    expect(positionAt(plan, 9_999_999)).toEqual(target);
  });

  it("redirects mid-flight without a jump", () => {
    const now = 4_000;
    const here = positionAt(plan, now);
    const redirected = planTrip(here, { x: 0, y: 0, z: 50 }, "haven", 6, now);
    expect(positionAt(redirected, now)).toEqual(here);
  });

  it("treats a parked ship as arrived", () => {
    const parked = parkedAt(target, "cinder", 5);
    expect(hasArrived(parked, 5)).toBe(true);
    expect(progressAt(parked, 5)).toBe(1);
    expect(positionAt(parked, 5)).toEqual(target);
  });
});

describe("parkingSpot", () => {
  it("is stable per ship and outside the destination", () => {
    for (const destination of DESTINATIONS) {
      const spot = parkingSpot(destination, "ship-a");
      expect(parkingSpot(destination, "ship-a")).toEqual(spot);
      const flat = Math.hypot(spot.x - destination.position.x, spot.z - destination.position.z);
      expect(flat).toBeGreaterThan(destination.radius);
    }
  });
});

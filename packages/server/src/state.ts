import { schema, t, type SchemaType } from "@colyseus/schema";

export const PointState = schema({ x: t.float32(), y: t.float32(), z: t.float32() }, "PointState");

/** Mirrors `TravelPlan` from @idle/shared, plus the pilot's name. */
export const ShipState = schema(
  {
    name: t.string(),
    destinationId: t.string(),
    from: PointState,
    to: PointState,
    departAt: t.float64(),
    arriveAt: t.float64(),
  },
  "ShipState",
);
export type ShipState = SchemaType<typeof ShipState>;

export const SystemState = schema({ ships: t.map(ShipState) }, "SystemState");
export type SystemState = SchemaType<typeof SystemState>;

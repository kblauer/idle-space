import { schema, t, type SchemaType } from "@colyseus/schema";

export const ShipState = schema(
  {
    name: t.string(),
    /** A `Flight` from @idle/shared as JSON. It only changes as a whole, and needs float64 positions. */
    flight: t.string(),
  },
  "ShipState",
);
export type ShipState = SchemaType<typeof ShipState>;

export const GalaxyState = schema({ ships: t.map(ShipState) }, "GalaxyState");
export type GalaxyState = SchemaType<typeof GalaxyState>;

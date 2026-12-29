import { schema, t, type SchemaType } from "@colyseus/schema";

export const ShipState = schema(
  {
    name: t.string(),
    /** A `Flight` from @idle/shared as JSON. It only changes as a whole, and needs float64 positions. */
    flight: t.string(),
    /** A `MiningJob` or null as JSON. What is in the hold stays private. */
    mining: t.string(),
    /** A `ShipId`. */
    model: t.string(),
    /** The `mountedModules` as JSON. The rest of the fitting stays private too. */
    mounts: t.string(),
    /** The `Battle` or null as JSON. */
    battle: t.string(),
  },
  "ShipState",
);
export type ShipState = SchemaType<typeof ShipState>;

export const GalaxyState = schema({ ships: t.map(ShipState) }, "GalaxyState");
export type GalaxyState = SchemaType<typeof GalaxyState>;

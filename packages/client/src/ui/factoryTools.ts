import {
  CONVEYOR_IDS,
  type ConveyorId,
  isMachine,
  ITEM_IDS,
  type ItemId,
  ITEMS,
  MACHINE_IDS,
  MACHINES,
  type PartKind,
  productsOf,
} from "@idle/shared";

/** What the pointer does on the factory floor. `stamp` places copies of several parts. */
export type Tool = PartKind | "select" | "area" | "erase" | "stamp";

export const PART_KINDS: readonly PartKind[] = [...CONVEYOR_IDS, ...MACHINE_IDS];

/** Whether a tool places single parts. */
export const isPartTool = (tool: Tool): tool is PartKind => (PART_KINDS as readonly Tool[]).includes(tool);

const CONVEYOR_NAMES: Readonly<Record<ConveyorId, string>> = {
  belt: "Belt",
  splitter: "Splitter",
  crossing: "Crossing",
  import: "Import port",
  export: "Export port",
};
export const nameOf = (kind: PartKind): string => (isMachine(kind) ? MACHINES[kind].name : CONVEYOR_NAMES[kind]);

export const HINTS: Readonly<Record<Tool, string>> = {
  select: "Choose a part to change it, or drag it to another place. With a finger, choose it first.",
  area: "Draw a box around parts to select them.",
  stamp: "Choose where to place the copy. Ports that would not be at the edge are left out.",
  erase: "Draw over parts to remove them.",
  belt: "Draw a line to lead a belt along it. Going straight over another belt makes a crossing.",
  splitter: "Divides a belt to the front and both sides, by what they can use.",
  crossing: "Lets two belts cross.",
  import: "Takes an item from the station storage. Place it at the edge of the floor.",
  export: "Puts everything that arrives into the station storage. Place it at the edge of the floor.",
  smelter: "Turns minerals into metals and silicon. Belts can lead into it from any side.",
  press: "Shapes one material into parts. Belts can lead into it from any side.",
  assembler: "Joins two or three materials. Belts can lead into it from any side.",
  shipyard: "Builds modules for your ship. Belts can lead into it from any side.",
};

const imports: readonly ItemId[] = ITEM_IDS.filter((id) => ITEMS[id].recipe?.machine !== "shipyard");

/** What a part can be set to. */
export const itemsFor = (kind: PartKind): readonly ItemId[] =>
  isMachine(kind) ? productsOf(kind) : kind === "import" ? imports : [];

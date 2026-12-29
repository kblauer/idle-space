import { type ItemId, ITEMS } from "@idle/shared";
import { ItemGlyph } from "./ItemGlyph";

export function ItemIcon({ id }: { id: ItemId }) {
  return (
    <svg viewBox="-0.55 -0.55 1.1 1.1" className="item-icon" aria-hidden="true">
      <ItemGlyph id={id} />
    </svg>
  );
}

export function ItemName({ id }: { id: ItemId }) {
  return (
    <span className="item">
      <ItemIcon id={id} />
      {ITEMS[id].name}
    </span>
  );
}

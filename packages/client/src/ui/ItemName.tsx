import { isModuleId, type ItemId, ITEMS } from "@idle/shared";

export function ItemIcon({ id }: { id: ItemId }) {
  const { color, tier } = ITEMS[id];
  const shape = tier === 0 ? "icon-asteroids" : isModuleId(id) ? "icon-module" : "icon-component";
  return <i className={`icon ${shape}`} style={{ color }} />;
}

export function ItemName({ id }: { id: ItemId }) {
  return (
    <span className="item">
      <ItemIcon id={id} />
      {ITEMS[id].name}
    </span>
  );
}

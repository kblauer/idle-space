import type { ThreeEvent } from "@react-three/fiber";
import { type Selection, select } from "../ui/state";

/** Click handlers for something in the scene. Ignores the end of a camera drag. */
export function selectable(selection: Selection) {
  return {
    onClick: (event: ThreeEvent<MouseEvent>) => {
      if (event.delta > 5) return;
      event.stopPropagation();
      select(selection);
    },
  };
}

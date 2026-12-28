import { distance, findRock, MINERALS } from "@idle/shared";
import { frame } from "../scene/frame";
import { formatDistance } from "./format";
import { useUi } from "./state";

/** Names the asteroid under the mouse. */
export function RockHint() {
  const hover = useUi((state) => state.hover);
  const rock = findRock(hover?.rockId);
  if (!hover || !rock) return null;
  const { name, color } = MINERALS[rock.mineral];
  return (
    <div className="rock-hint" role="tooltip" style={{ left: hover.x, top: hover.y }}>
      <i className="icon icon-asteroids" style={{ color }} />
      {name}
      <span className="muted">{formatDistance(distance(rock.position, frame.own.position))}</span>
    </div>
  );
}

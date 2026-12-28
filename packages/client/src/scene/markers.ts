import { distance, type Vec3 } from "@idle/shared";
import { type Camera, Vector3 } from "three";
import { formatDistance } from "../ui/format";
import { frame } from "./frame";

/** An HTML element that follows something in the scene. */
export interface Marker {
  element: HTMLElement;
  /** Receives the distance as text. */
  range: HTMLElement;
  /** Null hides the marker. */
  position: () => Vec3 | null;
  radius: number;
  /** Lower ones win when markers overlap. */
  priority: number;
}

export const markers = new Set<Marker>();

/** Objects that look larger than this, in radii per distance, need no marker. */
const MAX_APPARENT_SIZE = 0.12;
const point = new Vector3();

export function updateMarkers(camera: Camera, width: number, height: number): void {
  const taken: { x: number; y: number }[] = [];
  const overlaps = (x: number, y: number, dx: number, dy: number) =>
    taken.some((other) => Math.abs(other.x - x) < dx && Math.abs(other.y - y) < dy);

  for (const marker of [...markers].sort((a, b) => a.priority - b.priority)) {
    const { element, range, radius } = marker;
    const place = frame.warp > 0 ? null : marker.position();
    const origin = frame.own.position;
    const away = place ? distance(place, origin) : 0;
    let shown = false;
    if (place && radius / away < MAX_APPARENT_SIZE) {
      point.set(place.x - origin.x, place.y - origin.y, place.z - origin.z).applyMatrix4(camera.matrixWorldInverse);
      const inFront = point.z < 0;
      point.applyMatrix4(camera.projectionMatrix);
      const x = ((point.x + 1) / 2) * width;
      const y = ((1 - point.y) / 2) * height;
      shown = inFront && x > 0 && x < width && y > 0 && y < height && !overlaps(x, y, 16, 16);
      if (shown) {
        element.classList.toggle("marker-crowded", overlaps(x, y, 95, 34));
        element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        taken.push({ x, y });
        const text = formatDistance(away);
        if (range.textContent !== text) range.textContent = text;
      }
    }
    const visibility = shown ? "visible" : "hidden";
    if (element.style.visibility !== visibility) element.style.visibility = visibility;
  }
}

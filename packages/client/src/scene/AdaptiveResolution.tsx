import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { SOFTWARE_RENDERING } from "./device";

const SLOW_FRAME_S = 0.045;
const WINDOW = 12;
/** So that a few hiccups, or a return from another tab, do not count. */
const SLOW_FRAMES = 9;
const MIN_RESOLUTION = 0.3;

/** Device pixels per CSS pixel to start with. */
export const START_RESOLUTION = SOFTWARE_RENDERING ? MIN_RESOLUTION : Math.min(2, Math.max(1, devicePixelRatio));

interface Props {
  resolution: number;
  onChange: (resolution: number) => void;
}

/** Draws fewer pixels on devices that cannot keep up. The interface stays sharp. */
export function AdaptiveResolution({ resolution, onChange }: Props) {
  const frames = useRef({ total: 0, slow: 0 });

  useFrame((_, delta) => {
    const count = frames.current;
    count.total++;
    if (delta > SLOW_FRAME_S) count.slow++;
    if (count.total < WINDOW) return;
    if (count.slow >= SLOW_FRAMES && resolution > MIN_RESOLUTION) {
      onChange(Math.max(MIN_RESOLUTION, resolution * 0.65));
    }
    count.total = count.slow = 0;
  });
  return null;
}

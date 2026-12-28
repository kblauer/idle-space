import { Html } from "@react-three/drei";
import { createRef, type ReactNode, type RefObject } from "react";

const layer = createRef<HTMLDivElement>();

/**
 * Holds all labels; must be rendered next to the canvas. Without a fixed
 * parent, drei moves every label once the canvas connects its events, which
 * makes React log errors.
 */
export function LabelLayer() {
  return <div ref={layer} className="label-layer" />;
}

interface LabelProps {
  height: number;
  className?: string;
  children: ReactNode;
}

/** Text that floats above an object in the scene. */
export function Label({ height, className = "", children }: LabelProps) {
  return (
    <Html
      portal={layer as RefObject<HTMLElement>}
      position={[0, height, 0]}
      center
      zIndexRange={[5, 0]}
      className={`label ${className}`}
    >
      {children}
    </Html>
  );
}

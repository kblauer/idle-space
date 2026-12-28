import type { Vec3 } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { type ReactNode, useRef } from "react";
import type { Group } from "three";
import { frame } from "./frame";

/** Places its children at a position in the system. See `frame` for why this is not a plain group. */
export function At({ position, children }: { position: Vec3; children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    const origin = frame.own.position;
    group.current?.position.set(position.x - origin.x, position.y - origin.y, position.z - origin.z);
  }, -1);
  return <group ref={group}>{children}</group>;
}

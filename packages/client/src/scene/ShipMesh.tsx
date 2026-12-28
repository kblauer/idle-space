import { useFrame } from "@react-three/fiber";
import { hasArrived, positionAt } from "@idle/shared";
import { useRef } from "react";
import type { Group, Mesh } from "three";
import { serverNow, type Ship } from "../net/store";
import { Label } from "./Label";

export function ShipMesh({ ship, own }: { ship: Ship; own: boolean }) {
  const group = useRef<Group>(null);
  const flame = useRef<Mesh>(null);

  useFrame(() => {
    if (!group.current || !flame.current) return;
    const now = serverNow();
    const { x, y, z } = positionAt(ship, now);
    group.current.position.set(x, y, z);
    const flying = !hasArrived(ship, now);
    flame.current.visible = flying;
    if (flying) group.current.lookAt(ship.to.x, ship.to.y, ship.to.z);
  });

  return (
    <group ref={group}>
      {/* Hull: a four-sided cone with its nose towards +z, the direction lookAt() faces. */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.8, 3, 4]} />
        <meshStandardMaterial color={own ? "#ffb454" : "#7fb2ff"} flatShading />
      </mesh>
      <mesh position={[0, 0, -0.9]}>
        <boxGeometry args={[3, 0.15, 0.9]} />
        <meshStandardMaterial color="#5b6577" flatShading />
      </mesh>
      <mesh ref={flame} position={[0, 0, -2.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.4, 1.4, 5]} />
        <meshBasicMaterial color="#6fe3ff" />
      </mesh>
      {!own && <Label height={2}>{ship.name}</Label>}
    </group>
  );
}

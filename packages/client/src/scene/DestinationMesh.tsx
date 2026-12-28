import type { Destination } from "@idle/shared";
import { Label } from "./Label";

export function DestinationMesh({ destination }: { destination: Destination }) {
  const { x, y, z } = destination.position;
  return (
    <group position={[x, y, z]}>
      <Shape destination={destination} />
      <Label height={destination.radius + 3} className="label-destination">
        {destination.name}
      </Label>
    </group>
  );
}

function Shape({ destination: { kind, radius, color } }: { destination: Destination }) {
  const material = <meshStandardMaterial color={color} flatShading />;
  switch (kind) {
    case "planet":
      return (
        <mesh>
          <icosahedronGeometry args={[radius, 1]} />
          {material}
        </mesh>
      );
    case "station":
      return (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[radius, 0.7, 4, 8]} />
            {material}
          </mesh>
          <mesh>
            <cylinderGeometry args={[1, 1, 5, 6]} />
            {material}
          </mesh>
          <mesh>
            <boxGeometry args={[radius * 2, 0.4, 0.4]} />
            {material}
          </mesh>
        </group>
      );
    case "asteroids":
      return (
        <group>
          {Array.from({ length: 12 }, (_, i) => {
            const angle = i * 2.4;
            const spread = radius * Math.sqrt((i + 1) / 12);
            return (
              <mesh
                key={i}
                position={[Math.cos(angle) * spread, Math.sin(i * 1.7) * 2, Math.sin(angle) * spread]}
                rotation={[i, i * 2, 0]}
              >
                <dodecahedronGeometry args={[0.8 + (i % 4) * 0.45, 0]} />
                {material}
              </mesh>
            );
          })}
        </group>
      );
  }
}

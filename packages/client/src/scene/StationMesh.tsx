import { BAY, distance, type Station } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, DoubleSide, type Group } from "three";
import { At } from "./At";
import { seedOf } from "./bake";
import { frame } from "./frame";
import { createPanelTexture, createWindowTexture } from "./geometry";
import { selectable } from "./select";
import { buildStation } from "./stationModel";

const PANELS = createPanelTexture(3);
const WINDOWS = createWindowTexture(8);
/** From here a station is less than two pixels wide. */
const MAX_DISTANCE = 3_000_000;

export function StationMesh({ station }: { station: Station }) {
  const group = useRef<Group>(null);
  const { hull, lights } = useMemo(() => buildStation(seedOf(station.id)), [station]);
  useEffect(
    () => () => {
      hull.dispose();
      lights.dispose();
    },
    [hull, lights],
  );
  useFrame(() => {
    if (group.current) group.current.visible = distance(station.position, frame.own.position) < MAX_DISTANCE;
  });

  return (
    <At position={station.position}>
      {/* Lights the bay. Outside the group, because hiding a light recompiles all materials. */}
      <pointLight position={[0, 40, 150]} color="#dbe9ff" intensity={2.2} distance={1_200} decay={0.4} />
      <group ref={group} rotation={[0, station.facing, 0]} {...selectable({ kind: "place", id: station.id })}>
        <mesh geometry={hull}>
          <meshStandardMaterial
            vertexColors
            map={PANELS}
            emissiveMap={WINDOWS}
            emissive="#ffffff"
            emissiveIntensity={1.4}
            metalness={0.25}
            roughness={0.65}
          />
        </mesh>
        <mesh geometry={lights}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
        {/* The field that keeps the air in. Ships pass through. */}
        <mesh position={[0, 0, BAY.front]}>
          <planeGeometry args={[BAY.halfWidth * 2, BAY.halfHeight * 2]} />
          <meshBasicMaterial
            color="#1f7fae"
            transparent
            opacity={0.16}
            blending={AdditiveBlending}
            side={DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    </At>
  );
}

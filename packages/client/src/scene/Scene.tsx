import { OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { DESTINATIONS, parkedAt, positionAt, type TravelPlan } from "@idle/shared";
import { type ComponentRef, useRef } from "react";
import { Vector3 } from "three";
import { serverNow, useGame } from "../net/store";
import { DestinationMesh } from "./DestinationMesh";
import { LabelLayer } from "./Label";
import { ShipMesh } from "./ShipMesh";

const HOME: TravelPlan = parkedAt(DESTINATIONS[0]!.position, DESTINATIONS[0]!.id, 0);

export function Scene() {
  const ships = useGame((state) => state.ships);
  const playerId = useGame((state) => state.playerId);

  return (
    <>
      <LabelLayer />
      <Canvas dpr={[1, 2]} camera={{ position: [14, 10, 24], fov: 55, far: 1500 }}>
        <color attach="background" args={["#05070f"]} />
        {/* Fill light, so that sides facing away from the sun stay readable. */}
        <ambientLight intensity={1.6} />
        <pointLight position={[0, 0, 0]} intensity={3} decay={0} color="#fff1d6" />
        <Stars radius={400} depth={80} count={1500} factor={8} saturation={0} fade speed={0} />
        <mesh>
          <icosahedronGeometry args={[14, 1]} />
          <meshBasicMaterial color="#ffd27a" />
        </mesh>
        {DESTINATIONS.map((destination) => (
          <DestinationMesh key={destination.id} destination={destination} />
        ))}
        {Object.values(ships).map((ship) => (
          <ShipMesh key={ship.id} ship={ship} own={ship.id === playerId} />
        ))}
        <FollowCamera plan={(playerId && ships[playerId]) || HOME} />
      </Canvas>
    </>
  );
}

/** Orbits around the player's ship and moves along with it. */
function FollowCamera({ plan }: { plan: TravelPlan }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((state) => state.camera);
  const delta = useRef(new Vector3());

  useFrame(() => {
    if (!controls.current) return;
    const { x, y, z } = positionAt(plan, serverNow());
    delta.current.set(x, y, z).sub(controls.current.target);
    controls.current.target.add(delta.current);
    camera.position.add(delta.current);
  });

  return <OrbitControls ref={controls} enablePan={false} minDistance={8} maxDistance={220} />;
}

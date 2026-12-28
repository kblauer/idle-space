import { length, sampleFlight } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { AdditiveBlending, type Group, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Ship } from "../net/store";
import { frame, headingOf } from "./frame";
import { createPanelTexture } from "./geometry";
import { selectable } from "./select";
import { createPlume, ENGINE_NOZZLES, shipGeometry } from "./shipModel";

const PANELS = createPanelTexture(11);
const PLUME = createPlume();
/** Ships are not drawn from further away. */
const MAX_DISTANCE = 60_000;

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
const ORIGIN = new Vector3();
// Reused by all ships in every frame.
const matrix = new Matrix4();
const target = new Quaternion();
const roll = new Quaternion();
const heading = new Vector3();
const right = new Vector3();

export function ShipMesh({ ship, own }: { ship: Ship; own: boolean }) {
  const group = useRef<Group>(null);
  const plumes = useRef<Group>(null);
  const placed = useRef(false);
  const thrust = useRef(0);

  useFrame((_, delta) => {
    if (!group.current || !plumes.current) return;
    const sample = own ? frame.own : sampleFlight(ship.flight, frame.now);
    const { x, y, z } = sample.position;
    const origin = frame.own.position;
    group.current.position.set(x - origin.x, y - origin.y, z - origin.z);
    group.current.visible = sample.systemId === frame.own.systemId && group.current.position.length() < MAX_DISTANCE;

    // Turn smoothly and lean into the turn.
    const facing = headingOf(sample);
    heading.set(facing.x, facing.y, facing.z);
    right.set(-1, 0, 0).applyQuaternion(group.current.quaternion);
    const lean = placed.current ? MathUtils.clamp(heading.dot(right) * 0.9, -0.7, 0.7) : 0;
    target.setFromRotationMatrix(matrix.lookAt(heading, ORIGIN, UP)).multiply(roll.setFromAxisAngle(FORWARD, lean));
    group.current.quaternion.slerp(target, placed.current ? 1 - Math.exp(-delta * 2.6) : 1);
    placed.current = true;

    const spooling = !sample.arrived && sample.leg.mode.startsWith("spool");
    const speed = Math.min(1.6, length(sample.velocity) / 250);
    const wanted = sample.arrived ? 0 : spooling ? 0.3 + sample.progress : speed;
    thrust.current = MathUtils.damp(thrust.current, wanted, 4, delta);
    plumes.current.visible = thrust.current > 0.02;
    const flicker = 1 + 0.06 * Math.sin(frame.now / 23);
    plumes.current.children.forEach((plume) => plume.scale.set(1, 1, thrust.current * flicker));
  });

  return (
    <group ref={group} {...(own ? {} : selectable({ kind: "ship", id: ship.id }))}>
      <mesh geometry={shipGeometry(own ? "#e08a2e" : "#3f7fd0")}>
        <meshStandardMaterial vertexColors map={PANELS} metalness={0.35} roughness={0.5} />
      </mesh>
      <group ref={plumes}>
        {ENGINE_NOZZLES.map((nozzle, i) => (
          <group key={i} position={[...nozzle]}>
            <mesh geometry={PLUME}>
              <meshBasicMaterial vertexColors transparent blending={AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh geometry={PLUME} scale={[0.55, 0.55, 0.6]}>
              <meshBasicMaterial vertexColors transparent blending={AdditiveBlending} depthWrite={false} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

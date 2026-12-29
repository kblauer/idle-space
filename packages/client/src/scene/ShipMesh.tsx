import { type FittedModule, length, sampleFlight, type ShipId } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { type Group, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Ship } from "../net/store";
import { frame, headingOf } from "./frame";
import { Plumes } from "./Plumes";
import { selectable } from "./select";
import { buildMounts, DESIGNS, shipModel } from "./ships/shipModel";
import { materialsOf } from "./surfaces";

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
  const placed = useRef(false);
  const thrust = useRef(0);
  const { nozzles, agility } = DESIGNS[ship.model];
  const { body, lights } = shipModel(ship.model, own ? "#e08a2e" : "#3f7fd0");
  const mountsJson = JSON.stringify(ship.mounts);

  useFrame((_, delta) => {
    if (!group.current) return;
    const sample = own ? frame.own : sampleFlight(ship.flight, frame.now);
    const { x, y, z } = sample.position;
    const origin = frame.own.position;
    group.current.position.set(x - origin.x, y - origin.y, z - origin.z);
    group.current.visible = sample.systemId === frame.own.systemId && group.current.position.length() < MAX_DISTANCE && !frame.stowed.has(ship.id);

    // Turn smoothly and lean into the turn.
    const facing = headingOf(sample);
    heading.set(facing.x, facing.y, facing.z);
    right.set(-1, 0, 0).applyQuaternion(group.current.quaternion);
    const lean = placed.current ? MathUtils.clamp(heading.dot(right) * 0.9, -0.7, 0.7) : 0;
    target.setFromRotationMatrix(matrix.lookAt(heading, ORIGIN, UP)).multiply(roll.setFromAxisAngle(FORWARD, lean));
    group.current.quaternion.slerp(target, placed.current ? 1 - Math.exp(-delta * 2.6 * agility) : 1);
    placed.current = true;

    const spooling = !sample.arrived && sample.leg.mode.startsWith("spool");
    const speed = Math.min(1.6, length(sample.velocity) / 250);
    const wanted = sample.arrived ? 0 : spooling ? 0.3 + sample.progress : speed;
    thrust.current = MathUtils.damp(thrust.current, wanted, 4, delta);
  });

  return (
    <group ref={group} {...(own ? {} : selectable({ kind: "ship", id: ship.id }))}>
      <mesh geometry={body.geometry} material={materialsOf(body.finishes)} />
      <mesh geometry={lights.geometry}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
      <Mounts ship={ship.model} json={mountsJson} />
      <Plumes nozzles={nozzles} thrust={thrust} />
    </group>
  );
}

/** The weapons and mining lasers that are installed. Takes JSON, which only changes along with them. */
function Mounts({ ship, json }: { ship: ShipId; json: string }) {
  const model = useMemo(() => buildMounts(ship, JSON.parse(json) as FittedModule[]), [ship, json]);
  useEffect(
    () => () => {
      model?.body.geometry.dispose();
      model?.lights.geometry.dispose();
    },
    [model],
  );
  if (!model) return null;
  return (
    <>
      <mesh geometry={model.body.geometry} material={materialsOf(model.body.finishes)} />
      <mesh geometry={model.lights.geometry}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
    </>
  );
}

import { findRock, isMining, MINERALS, type MiningJob, sampleFlight } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { AdditiveBlending, CylinderGeometry, type Mesh, Vector3 } from "three";
import type { Ship } from "../net/store";
import { frame } from "./frame";

/** One metre long, from the origin towards +z. */
const BEAM = new CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
/** Beams are not drawn from further away, like ships. */
const MAX_DISTANCE = 60_000;
const end = new Vector3();

/** From a ship to the centre of the rock, which hides the last part. */
export function MiningBeam({ ship, job }: { ship: Ship; job: MiningJob }) {
  const beam = useRef<Mesh>(null);
  const rock = findRock(job.rockId);

  useFrame(() => {
    if (!beam.current || !rock) return;
    const { systemId, position } = sampleFlight(ship.flight, frame.now);
    const origin = frame.own.position;
    beam.current.position.set(position.x - origin.x, position.y - origin.y, position.z - origin.z);
    beam.current.visible =
      isMining(job, frame.now) && systemId === frame.own.systemId && beam.current.position.length() < MAX_DISTANCE;
    if (!beam.current.visible) return;
    end.set(rock.position.x - origin.x, rock.position.y - origin.y, rock.position.z - origin.z);
    beam.current.lookAt(end);
    const width = 1.4 + 0.5 * Math.sin(frame.now / 90);
    beam.current.scale.set(width, width, beam.current.position.distanceTo(end));
  });

  if (!rock) return null;
  return (
    <mesh ref={beam} geometry={BEAM} visible={false}>
      <meshBasicMaterial
        color={MINERALS[rock.mineral].color}
        transparent
        opacity={0.75}
        blending={AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

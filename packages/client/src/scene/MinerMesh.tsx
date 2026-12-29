import { AUTO_MINERS, type DeployedMiner, findRock, MINERALS, minerPosition } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { AdditiveBlending, CylinderGeometry, type Group, type Mesh, Vector3 } from "three";
import { frame } from "./frame";
import { buildBlocks, type Model } from "./geometry";
import { materialsOf } from "./surfaces";

/** One metre long, from the origin towards +z. */
const BEAM = new CylinderGeometry(0.6, 0.6, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
const MAX_DISTANCE = 60_000;
const end = new Vector3();
const bodies = new Map<string, Model>();

/** 12 m long, with its drill towards +z. */
function bodyOf(accent: string): Model {
  let body = bodies.get(accent);
  if (!body) {
    body = buildBlocks(
      [
        { size: [4, 4, 6], at: [0, 0, -2], color: "#8b95a5" },
        { size: [4.4, 1.2, 2], at: [0, 0, -2], color: accent, surface: "paint" },
        { size: [2.6, 2.6, 5], at: [0, 0, 3.5], color: "#3c4452", surface: "machinery", taper: [0.2, 0.2], grain: 0.5 },
        { size: [9, 0.4, 3], at: [0, 0, -3], color: "#ffffff", surface: "solar", grain: 0.5 },
      ],
      9,
    );
    bodies.set(accent, body);
  }
  return body;
}

/** One of the pilot's own miners, on its way or at work. */
export function MinerMesh({ deployed }: { deployed: DeployedMiner }) {
  const group = useRef<Group>(null);
  const beam = useRef<Mesh>(null);
  const rock = findRock(deployed.rockId);

  useFrame(() => {
    if (!group.current || !beam.current || !rock) return;
    const position = rock.systemId === frame.own.systemId ? minerPosition(deployed, frame.now) : null;
    group.current.visible = !!position;
    if (!position) return;
    const origin = frame.own.position;
    group.current.position.set(position.x - origin.x, position.y - origin.y, position.z - origin.z);
    group.current.visible = group.current.position.length() < MAX_DISTANCE;
    end.set(rock.position.x - origin.x, rock.position.y - origin.y, rock.position.z - origin.z);
    group.current.lookAt(end);
    beam.current.visible = frame.now >= deployed.startAt;
    const width = 1 + 0.3 * Math.sin(frame.now / 120);
    beam.current.scale.set(width, width, group.current.position.distanceTo(end));
  });

  if (!rock) return null;
  const { geometry, finishes } = bodyOf(AUTO_MINERS[deployed.miner].color);
  return (
    <group ref={group} visible={false}>
      <mesh geometry={geometry} material={materialsOf(finishes)} />
      <mesh ref={beam} geometry={BEAM}>
        <meshBasicMaterial
          color={MINERALS[rock.mineral].color}
          transparent
          opacity={0.6}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

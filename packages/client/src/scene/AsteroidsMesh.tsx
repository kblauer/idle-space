import { type AsteroidField, createRandom, distance, IMPULSE_RANGE, MINERALS, rocksOf, sub } from "@idle/shared";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Color, IcosahedronGeometry, type InstancedMesh, Object3D } from "three";
import { useUi } from "../ui/state";
import { At } from "./At";
import { seedOf } from "./bake";
import { frame } from "./frame";
import { selectable } from "./select";

const ROCK = createRock();

/** Its mean radius is 1. `rockReach` in @idle/shared limits how far the bumps may go. */
function createRock() {
  const geometry = new IcosahedronGeometry(1, 3);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const large = 0.22 * Math.sin(x * 3.1 + y * 2.3) * Math.cos(z * 2.7 - x);
    const small = 0.09 * Math.sin(y * 9 + z * 7) * Math.cos(x * 8);
    const bump = 1 + large + small;
    position.setXYZ(i, x * bump, y * bump * 0.75, z * bump * 1.2);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function AsteroidsMesh({ field }: { field: AsteroidField }) {
  const mesh = useRef<InstancedMesh>(null);
  const rocks = rocksOf(field);

  useLayoutEffect(() => {
    const target = mesh.current!;
    const dummy = new Object3D();
    const random = createRandom(seedOf(field.id));
    rocks.forEach(({ size, position, mineral }, i) => {
      const { x, y, z } = sub(position, field.position);
      dummy.position.set(x, y, z);
      dummy.rotation.set(random() * 6, random() * 6, random() * 6);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
      target.setColorAt(i, new Color(MINERALS[mineral].color).multiplyScalar(0.6 + random() * 0.4));
    });
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    target.computeBoundingSphere();
  }, [rocks, field]);

  const leave = () => useUi.setState({ hover: null });
  // It would stay on the screen after a jump to another system.
  useEffect(() => leave, []);
  // From afar the whole field is a dot.
  const rockAt = ({ instanceId = -1 }: { instanceId?: number }) =>
    distance(field.position, frame.own.position) < IMPULSE_RANGE ? rocks[instanceId] : undefined;

  return (
    <At position={field.position}>
      <instancedMesh
        ref={mesh}
        args={[ROCK, undefined, rocks.length]}
        onClick={(event: ThreeEvent<MouseEvent>) => {
          const rock = rockAt(event);
          selectable(rock ? { kind: "rock", id: rock.id } : { kind: "place", id: field.id }).onClick(event);
        }}
        onPointerMove={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          const rock = rockAt(event);
          // Fingers cannot hover, and with a pressed button the camera turns.
          const hovering = rock && event.pointerType !== "touch" && event.buttons === 0;
          useUi.setState({ hover: hovering ? { rockId: rock.id, x: event.clientX, y: event.clientY } : null });
        }}
        onPointerOut={leave}
      >
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
    </At>
  );
}

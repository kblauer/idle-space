import type { AsteroidField } from "@idle/shared";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, IcosahedronGeometry, type InstancedMesh, Object3D } from "three";
import { At } from "./At";
import { seedOf } from "./bake";
import { createRandom } from "./geometry";
import { selectable } from "./select";

const COUNT = 260;
const ROCK = createRock();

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
  const rocks = useMemo(() => {
    const random = createRandom(seedOf(field.id));
    return Array.from({ length: COUNT }, () => {
      const angle = random() * 2 * Math.PI;
      const away = field.radius * Math.sqrt(random());
      return {
        // Many small ones and a few that are over a kilometre wide.
        size: 35 + 800 * random() ** 5,
        position: [Math.cos(angle) * away, (random() - 0.5) * field.radius * 0.35, Math.sin(angle) * away] as const,
        rotation: [random() * 6, random() * 6, random() * 6] as const,
        shade: 0.6 + random() * 0.6,
      };
    });
  }, [field]);

  useLayoutEffect(() => {
    const target = mesh.current!;
    const dummy = new Object3D();
    rocks.forEach(({ size, position, rotation, shade }, i) => {
      dummy.position.set(...position);
      dummy.rotation.set(...rotation);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
      target.setColorAt(i, new Color(field.color).multiplyScalar(shade));
    });
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    target.computeBoundingSphere();
  }, [rocks, field]);

  return (
    <At position={field.position}>
      <instancedMesh ref={mesh} args={[ROCK, undefined, COUNT]} {...selectable({ kind: "place", id: field.id })}>
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
    </At>
  );
}

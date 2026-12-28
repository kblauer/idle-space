import { length } from "@idle/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Group,
  type ShaderMaterial,
  Texture,
  Vector3,
} from "three";
import { bakeSphereMap, seedOf } from "./bake";
import { frame } from "./frame";
import { createRandom } from "./geometry";
import { NEBULA_FRAGMENT, NEBULA_SHADER, SPHERE_VERTEX } from "./planetShaders";

/** Behind everything else, but within the camera's far plane. */
const SKY_RADIUS = 4e14;

const LAYERS = [
  { size: 1.3, geometry: createStars(3_500, 1) },
  { size: 2.4, geometry: createStars(420, 2) },
];

function createStars(count: number, seed: number): BufferGeometry {
  const random = createRandom(seed);
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const angle = random() * 2 * Math.PI;
    const flat = Math.sqrt(1 - y * y);
    positions.push(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
    const { r, g, b } = new Color().setHSL(random() < 0.5 ? 0.6 : 0.1, 0.5, 0.75).multiplyScalar(0.15 + random() ** 3);
    colors.push(r, g, b);
  }
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("color", new Float32BufferAttribute(colors, 3));
}

export function Sky({ systemId, tint }: { systemId: string; tint: string }) {
  const gl = useThree((state) => state.gl);
  const material = useRef<ShaderMaterial>(null);
  const group = useRef<Group>(null);
  const seed = seedOf(systemId);
  const args = useMemo(
    () => ({
      vertexShader: SPHERE_VERTEX,
      fragmentShader: NEBULA_FRAGMENT,
      uniforms: { map: { value: new Texture() } },
      side: BackSide,
      depthWrite: false,
    }),
    [],
  );

  useEffect(() => {
    const map = bakeSphereMap(gl, NEBULA_SHADER, tint, seed);
    material.current!.uniforms.map!.value = map.texture;
    return () => map.dispose();
  }, [gl, tint, seed]);
  useFrame(({ camera }) => void group.current?.position.copy(camera.position));

  return (
    <group ref={group} rotation={[seed, seed * 2, 0]} scale={SKY_RADIUS}>
      <mesh scale={1.1} renderOrder={-2}>
        <sphereGeometry args={[1, 48, 24]} />
        <shaderMaterial ref={material} args={[args]} />
      </mesh>
      {LAYERS.map(({ size, geometry }) => (
        <points key={size} geometry={geometry} renderOrder={-1} frustumCulled={false}>
          <pointsMaterial size={size} sizeAttenuation={false} vertexColors toneMapped={false} depthWrite={false} />
        </points>
      ))}
    </group>
  );
}

const DUST_BOX = 700;
const DUST = createDust();

function createDust(): BufferGeometry {
  const random = createRandom(5);
  const positions = Array.from({ length: 450 * 3 }, () => random() * DUST_BOX);
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3));
}

const wrap = (value: number) => ((value % DUST_BOX) + DUST_BOX) % DUST_BOX;

/** Specks that drift past. Without them there is no sense of speed in empty space. */
export function Dust() {
  const material = useRef<ShaderMaterial>(null);
  const args = useMemo(
    () => ({
      uniforms: { offset: { value: new Vector3() }, opacity: { value: 0 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec3 offset;
        varying float fade;
        void main() {
          // The same specks repeat in every box, so they never run out.
          vec3 p = mod(position - offset, ${DUST_BOX}.0) - ${DUST_BOX / 2}.0;
          fade = smoothstep(${DUST_BOX / 2}.0, ${DUST_BOX / 5}.0, length(p));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(220.0 / gl_Position.w, 1.0, 3.5);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float opacity;
        varying float fade;
        void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(0.65, 0.75, 0.9, fade * opacity);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
    [],
  );

  useFrame(() => {
    if (!material.current) return;
    const { offset, opacity } = material.current.uniforms;
    const { position, velocity } = frame.own;
    (offset!.value as Vector3).set(wrap(position.x), wrap(position.y), wrap(position.z));
    // Too fast to follow while a drive is engaged. The drive effect takes over.
    const speed = length(velocity);
    opacity!.value = speed < 1_000 ? Math.min(0.7, speed / 120) : 0;
  });

  return (
    <points geometry={DUST} frustumCulled={false}>
      <shaderMaterial ref={material} args={[args]} />
    </points>
  );
}

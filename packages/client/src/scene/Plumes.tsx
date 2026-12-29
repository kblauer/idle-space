import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BufferGeometry, CircleGeometry, DoubleSide, Float32BufferAttribute, type Group, ShaderMaterial } from "three";
import { frame } from "./frame";
import type { Nozzle } from "./ships/design";

const SIDES = 8;
/** At full thrust, relative to the width of the nozzle. */
const LENGTH = 4.2;
/** For a nozzle that is one metre wide. Leaves its rim dark. */
const RADIUS = 0.43;

/** One metre long, towards -z. Begins with the outline of the nozzle, and gets round and narrow behind it. */
function createFlame(radius: number, bulge: number): BufferGeometry {
  const [rings, segments] = [28, SIDES * 4];
  const [position, normal, index]: [number[], number[], number[]] = [[], [], []];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    const width = radius * (1 + bulge * Math.sin(Math.PI * Math.min(1, t * 2.5))) * (1 - t ** 1.6) ** 0.8;
    const round = Math.min(1, t * 4);
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * 2 * Math.PI;
      // The flat sides of the nozzle are where its width says, as in `buildBlocks`.
      const side = (2 * Math.PI) / SIDES;
      const flat = 1 / Math.cos(angle - Math.round(angle / side) * side);
      const reach = width * (flat + (1 - flat) * round);
      position.push(Math.cos(angle) * reach, Math.sin(angle) * reach, -t);
      normal.push(Math.cos(angle), Math.sin(angle), 0);
      if (ring === rings || i === segments) continue;
      const a = ring * (segments + 1) + i;
      const b = a + segments + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  return geometry.setIndex(index);
}

const FLAME = createFlame(RADIUS, 0.1);
const CORE = createFlame(RADIUS * 0.55, 0);
const GLOW = new CircleGeometry(RADIUS / Math.cos(Math.PI / SIDES), SIDES, Math.PI / SIDES).rotateY(Math.PI);

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocal;
varying vec3 vNormalView;
varying vec3 vAxis;
varying vec3 vToCamera;
void main() {
  vLocal = position;
  vNormalView = normalMatrix * normal;
  vAxis = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vToCamera = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}
`;

const FLAME_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float time;
uniform float thrust;
uniform float core;
varying vec3 vLocal;
varying vec3 vNormalView;
varying vec3 vAxis;
varying vec3 vToCamera;

float hash3(vec3 p) {
  p = fract(p * 0.3183 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

void main() {
  #include <logdepthbuf_fragment>
  float t = -vLocal.z;
  // Bright in the middle and soft at the edges, from wherever it is seen.
  vec3 across = vToCamera - vAxis * dot(vToCamera, vAxis);
  float facing = abs(dot(normalize(vNormalView), normalize(across + 1e-5)));
  float body = pow(facing, mix(2.2, 1.4, core));
  float fade = pow(1.0 - t, mix(1.8, 1.3, core));
  // Streaks that rush away from the engine.
  vec2 around = normalize(vLocal.xy + 1e-5);
  float streaks = noise(vec3(around * 3.0, t * 5.0 + 40.0 - mod(time * 9.0, 40.0)));
  float light = body * fade * mix(0.55 + 0.75 * streaks, 1.0, core * 0.6);
  // Shock diamonds.
  float diamonds = pow(0.5 + 0.5 * cos(t * 31.4), 4.0) * smoothstep(0.35, 1.0, thrust) * (1.0 - t);
  light *= 1.0 + core * 2.2 * diamonds;
  vec3 cool = mix(vec3(0.05, 0.26, 0.95), vec3(0.12, 0.1, 0.7), t);
  vec3 hot = mix(vec3(0.42, 0.72, 1.05), vec3(0.08, 0.35, 1.0), smoothstep(0.0, 0.7, t));
  gl_FragColor = vec4(mix(cool, hot, core) * light * min(1.0, 0.35 + thrust), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The hot inside of a nozzle. */
const GLOW_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float thrust;
varying vec3 vLocal;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vLocal.xy) / ${RADIUS.toFixed(3)};
  vec3 color = mix(vec3(0.9, 1.15, 1.4), vec3(0.03, 0.2, 0.8), smoothstep(0.0, 0.9, r));
  gl_FragColor = vec4(color * min(1.0, thrust * 1.6), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function createMaterials() {
  const uniforms = { time: { value: 0 }, thrust: { value: 0 } };
  const create = (fragmentShader: string, core: number) =>
    new ShaderMaterial({
      // The objects of `uniforms` stay shared by all three.
      uniforms: { ...uniforms, core: { value: core } },
      vertexShader: VERTEX,
      fragmentShader,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
  return { uniforms, flame: create(FLAME_FRAGMENT, 0), core: create(FLAME_FRAGMENT, 1), glow: create(GLOW_FRAGMENT, 0) };
}

type Uniforms = ReturnType<typeof createMaterials>["uniforms"];

function animate({ thrust, time }: Uniforms, power: number): void {
  thrust.value = power;
  // Small enough to be exact on the GPU.
  time.value = (frame.now / 1_000) % 1_000;
}

/** What comes out of the engines of a ship. `thrust` is 0 when they are off, and about 1 at full power. */
export function Plumes({ nozzles, thrust }: { nozzles: readonly Nozzle[]; thrust: RefObject<number> }) {
  const group = useRef<Group>(null);
  const { uniforms, flame, core, glow } = useMemo(() => createMaterials(), []);
  useEffect(() => () => [flame, core, glow].forEach((material) => material.dispose()), [flame, core, glow]);

  useFrame(() => {
    if (!group.current) return;
    const power = thrust.current;
    group.current.visible = power > 0.02;
    animate(uniforms, power);
    const flicker = 1 + 0.03 * Math.sin(frame.now / 23) + 0.02 * Math.sin(frame.now / 61);
    // Each nozzle has its flame first, and then its glow.
    for (const nozzle of group.current.children) nozzle.children[0]!.scale.z = LENGTH * power * flicker;
  });

  return (
    <group ref={group}>
      {nozzles.map(({ at, width }) => (
        <group key={at[0]} position={[...at]} scale={width}>
          <group>
            <mesh geometry={FLAME} material={flame} />
            <mesh geometry={CORE} material={core} scale={[1, 1, 0.62]} />
          </group>
          <mesh geometry={GLOW} material={glow} position={[0, 0, -0.01]} />
        </group>
      ))}
    </group>
  );
}

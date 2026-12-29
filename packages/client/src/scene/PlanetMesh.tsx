import { distance, normalize, type Planet, type PlanetType, scale } from "@idle/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AdditiveBlending, BackSide, Color, type Group, type ShaderMaterial, SphereGeometry, Texture, Vector3 } from "three";
import { At } from "./At";
import { bakeSphereMap, prepareBake, seedOf } from "./bake";
import { frame } from "./frame";
import { ATMOSPHERE_FRAGMENT, CLOUD_SHADER, PLANET_FRAGMENT, SPHERE_VERTEX, surfaceShader } from "./planetShaders";
import { prepare } from "./prepare";
import { selectable } from "./select";

const SPHERE = new SphereGeometry(1, 192, 96);
/** Planets that look smaller than this, in radii per distance, are only a marker. */
const MIN_VISIBLE = 0.0008;

interface Look {
  atmosphere: string;
  /** Outer edge of the glow in planet radii. */
  reach: number;
  relief: number;
  water?: number;
  glow?: number;
  cloudiness?: number;
}
const LOOKS: Record<PlanetType, Look> = {
  terran: { atmosphere: "#4f94ff", reach: 1.16, relief: 5, water: 1, cloudiness: 0.9 },
  lava: { atmosphere: "#a63a1c", reach: 1.12, relief: 2.5, glow: 1 },
  ice: { atmosphere: "#7cc4ee", reach: 1.14, relief: 6 },
  desert: { atmosphere: "#c98a55", reach: 1.12, relief: 6 },
  gas: { atmosphere: "#c9a27c", reach: 1.1, relief: 0 },
  barren: { atmosphere: "#5a6270", reach: 1.05, relief: 7 },
};

export function PlanetMesh({ planet, sunColor }: { planet: Planet; sunColor: string }) {
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const shown = visible && ready;
  useFrame(() => {
    const size = planet.radius / distance(planet.position, frame.own.position);
    // Textures are kept until the planet is clearly out of sight.
    const next = size > (visible ? MIN_VISIBLE / 2 : MIN_VISIBLE);
    if (next !== visible) setVisible(next);
  });

  const { gl, camera, scene } = useThree();
  const group = useRef<Group>(null);
  const ground = useRef<ShaderMaterial>(null);
  const air = useRef<ShaderMaterial>(null);
  const look = LOOKS[planet.type];

  const { groundArgs, airArgs } = useMemo(() => {
    const { x, y, z } = normalize(scale(planet.position, -1));
    const shared = {
      sunDirection: { value: new Vector3(x, y, z) },
      sunColor: { value: new Color(sunColor) },
      atmosphere: { value: new Color(look.atmosphere) },
    };
    return {
      groundArgs: {
        vertexShader: SPHERE_VERTEX,
        fragmentShader: PLANET_FRAGMENT,
        uniforms: {
          ...shared,
          surface: { value: new Texture() },
          clouds: { value: new Texture() },
          relief: { value: look.relief },
          water: { value: look.water ?? 0 },
          glow: { value: look.glow ?? 0 },
          cloudiness: { value: look.cloudiness ?? 0 },
          cloudShift: { value: 0 },
        },
      },
      airArgs: {
        vertexShader: SPHERE_VERTEX,
        fragmentShader: ATMOSPHERE_FRAGMENT,
        uniforms: { ...shared, center: { value: new Vector3() }, reach: { value: look.reach } },
        side: BackSide,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      },
    };
  }, [planet, sunColor, look]);

  // Starts on arrival in the system, long before most planets come into view.
  useEffect(() => {
    let mounted = true;
    void Promise.all([
      prepareBake(gl, surfaceShader(planet.type)),
      look.cloudiness && prepareBake(gl, CLOUD_SHADER),
      prepare(gl, group.current!, camera, scene),
    ]).then(() => mounted && setReady(true));
    return () => {
      mounted = false;
    };
  }, [gl, camera, scene, planet, look]);

  // Before the first frame that shows the planet.
  useLayoutEffect(() => {
    if (!shown) return;
    const seed = seedOf(planet.id);
    const surface = bakeSphereMap(gl, surfaceShader(planet.type), planet.color, seed);
    const clouds = look.cloudiness ? bakeSphereMap(gl, CLOUD_SHADER, planet.color, seed) : null;
    const uniforms = ground.current!.uniforms;
    uniforms.surface!.value = surface.texture;
    if (clouds) uniforms.clouds!.value = clouds.texture;
    return () => {
      surface.dispose();
      clouds?.dispose();
    };
  }, [gl, planet, look, shown]);

  useFrame(({ camera }) => {
    if (!shown || !ground.current || !air.current) return;
    ground.current.uniforms.cloudShift!.value = (frame.now / 6e6) % 1;
    const { x, y, z } = planet.position;
    const own = frame.own.position;
    (air.current.uniforms.center!.value as Vector3)
      .set(x - own.x, y - own.y, z - own.z)
      .sub(camera.position)
      .divideScalar(planet.radius);
  });

  return (
    <At position={planet.position}>
      <group ref={group} visible={shown}>
        <mesh geometry={SPHERE} scale={planet.radius} {...(shown ? selectable({ kind: "place", id: planet.id }) : {})}>
          <shaderMaterial ref={ground} args={[groundArgs]} />
        </mesh>
        <mesh geometry={SPHERE} scale={planet.radius * look.reach}>
          <shaderMaterial ref={air} args={[airArgs]} />
        </mesh>
      </group>
    </At>
  );
}

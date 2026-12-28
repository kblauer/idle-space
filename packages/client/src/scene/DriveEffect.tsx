import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { type Mesh, type ShaderMaterial } from "three";
import { FULLSCREEN } from "./bake";
import { frame } from "./frame";
import { FULLSCREEN_VERTEX } from "./planetShaders";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

const FRAGMENT = /* glsl */ `
uniform float aspect;
uniform float time;
uniform float ftl;
uniform float warp;
uniform float flash;
varying vec2 vUv;

float hash(float n) { return fract(sin(n) * 43758.5453); }

/** Lines that fly from the centre to the edge. */
float streaks(float angle, float r, float count, float speed, float seed) {
  float slot = angle * count;
  float id = floor(slot) + seed * 71.0;
  float across = abs(fract(slot) - 0.5) * 2.0;
  float along = fract(hash(id) + log(r + 0.02) * 0.55 - time * speed * (0.6 + 0.8 * hash(id + 3.1)));
  float tail = smoothstep(0.0, 0.75, along) * smoothstep(1.0, 0.9, along);
  return tail * smoothstep(0.9, 0.0, across) * step(0.45, hash(id + 9.7));
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(aspect, 1.0);
  float r = length(p) / length(vec2(aspect, 1.0));
  float angle = atan(p.y, p.x) / 6.283185307 + 0.5;

  // FTL: a few pale streaks near the border only.
  float border = smoothstep(0.55, 1.05, r);
  float light = streaks(angle, r, 90.0, 1.1, 1.0) + 0.6 * streaks(angle, r, 170.0, 1.6, 2.0);
  vec3 color = vec3(0.5, 0.75, 1.0) * (light * 0.4 + 0.08) * border * ftl;

  // Warp: a tunnel that covers all but the centre.
  float tunnel = smoothstep(0.06, 0.55, r);
  float rays = streaks(angle, r, 70.0, 2.2, 4.0) + streaks(angle, r, 140.0, 3.1, 5.0);
  rays += 0.7 * streaks(angle, r, 260.0, 4.0, 6.0);
  float depth = 0.25 / (r + 0.05) + time * 3.0;
  float swirl = 0.5 + 0.5 * sin(angle * 6.283185307 * 5.0 + depth * 2.0 + sin(depth * 3.0));
  vec3 wall = mix(vec3(0.1, 0.16, 0.7), vec3(0.5, 0.2, 0.95), swirl) * (0.3 + 0.35 * swirl);
  color += (wall + mix(vec3(0.5, 0.7, 1.0), vec3(1.0), rays) * rays * 0.8) * tunnel * warp;
  color += vec3(0.55, 0.7, 1.0) * exp(-r * 9.0) * warp * 0.8;

  gl_FragColor = vec4(mix(color, vec3(0.86, 0.92, 1.0), flash), clamp(max(warp * 0.75 * tunnel, flash), 0.0, 1.0));
  #include <colorspace_fragment>
}`;

/** Streaks over the whole picture while the FTL or warp drive is engaged. */
export function DriveEffect() {
  const mesh = useRef<Mesh>(null);
  const material = useRef<ShaderMaterial>(null);
  const args = useMemo(
    () => ({
      uniforms: {
        aspect: { value: 1 },
        time: { value: 0 },
        ftl: { value: 0 },
        warp: { value: 0 },
        flash: { value: 0 },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
    [],
  );

  useFrame(({ size, clock }) => {
    if (!mesh.current || !material.current) return;
    mesh.current.visible = frame.ftl + frame.warp + frame.flash > 0;
    const { aspect, time, ftl, warp, flash } = material.current.uniforms;
    aspect!.value = size.width / size.height;
    time!.value = clock.elapsedTime * (calm.matches ? 0.15 : 1);
    ftl!.value = frame.ftl;
    warp!.value = frame.warp;
    flash!.value = frame.flash * (calm.matches ? 0.5 : 1);
  });

  return (
    <mesh ref={mesh} geometry={FULLSCREEN} frustumCulled={false} renderOrder={1000}>
      <shaderMaterial ref={material} args={[args]} />
    </mesh>
  );
}

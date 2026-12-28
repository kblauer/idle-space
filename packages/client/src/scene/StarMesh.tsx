import { length, type Star } from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { AdditiveBlending, CanvasTexture, Color, type ShaderMaterial, type Sprite } from "three";
import { At } from "./At";
import { frame } from "./frame";
import { SPHERE_VERTEX, STAR_FRAGMENT } from "./planetShaders";
import { selectable } from "./select";

const GLOW = createGlow((r) => (0.9 * (1 - r) ** 2) / (1 + 45 * r * r));
const CORONA = createGlow((r) => Math.min(1, 0.95 * Math.max(0, (1 - r) / 0.6) ** 3));

/** A round texture. `alpha` maps the distance from the centre, 0 to 1, to the brightness. */
function createGlow(alpha: (r: number) => number): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (let i = 0; i <= 20; i++) {
    const r = i / 20;
    gradient.addColorStop(r, `rgb(255 255 255 / ${alpha(r)})`);
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
}

export function StarMesh({ star }: { star: Star }) {
  const glow = useRef<Sprite>(null);
  const material = useRef<ShaderMaterial>(null);
  const args = useMemo(
    () => ({
      vertexShader: SPHERE_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: { color: { value: new Color(star.color) }, time: { value: 0 }, seed: { value: 0 } },
    }),
    [star],
  );

  useFrame(() => {
    // From far away the glow keeps its apparent size, as in a camera or an eye.
    glow.current?.scale.setScalar(Math.max(star.radius * 11, length(frame.own.position) * 0.55));
    if (material.current) material.current.uniforms.time!.value = (frame.now / 1000) % 1000;
  });

  return (
    <At position={star.position}>
      <mesh scale={star.radius} {...selectable({ kind: "place", id: star.id })}>
        <sphereGeometry args={[1, 96, 48]} />
        <shaderMaterial ref={material} args={[args]} />
      </mesh>
      <sprite ref={glow}>
        <spriteMaterial map={GLOW} color={star.color} blending={AdditiveBlending} depthWrite={false} transparent />
      </sprite>
      {/* The corona starts at the edge of the disc, where the glow above has already faded. */}
      <sprite scale={star.radius * 5}>
        <spriteMaterial map={CORONA} color={star.color} blending={AdditiveBlending} depthWrite={false} transparent />
      </sprite>
    </At>
  );
}

import {
  BufferGeometry,
  Camera,
  Color,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { SOFTWARE_RENDERING } from "./device";
import { FULLSCREEN_VERTEX } from "./planetShaders";

/** Phones get smaller textures, and without a GPU large ones would freeze the page while they are drawn. */
const WIDTH = SOFTWARE_RENDERING ? 256 : matchMedia("(pointer: coarse)").matches ? 1024 : 2048;

/** One triangle that covers the whole view. */
export const FULLSCREEN = new BufferGeometry().setAttribute(
  "position",
  new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
);

/** Runs an expensive shader once and keeps the result as a map of the sphere. Dispose of it after use. */
export function bakeSphereMap(gl: WebGLRenderer, fragmentShader: string, tint: string, seed: number): WebGLRenderTarget {
  const target = new WebGLRenderTarget(WIDTH, WIDTH / 2, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    wrapS: RepeatWrapping,
    anisotropy: 8,
  });
  const material = new ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader,
    uniforms: { tint: { value: new Color(tint) }, seed: { value: seed } },
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(FULLSCREEN, material);
  mesh.frustumCulled = false;
  const previous = gl.getRenderTarget();
  gl.setRenderTarget(target);
  gl.render(mesh, new Camera());
  gl.setRenderTarget(previous);
  material.dispose();
  return target;
}

/** Small enough to keep noise precise with 32-bit numbers. */
export function seedOf(id: string): number {
  let seed = 0;
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) % 97;
  return seed;
}

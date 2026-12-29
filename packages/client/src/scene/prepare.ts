import { type Camera, type Material, Mesh, type Object3D, type Scene, Texture, type WebGLRenderer } from "three";

/** Per frame. One texture can take longer, but is never split. */
const UPLOAD_BUDGET_MS = 3;

/** One object at a time, so that they share the budget. */
let uploads = Promise.resolve();

/**
 * Compiles the materials of an object in the background, then uploads their textures over several frames. Drawing it
 * earlier would freeze the game until all of that is done. `scene` has the lights it will be drawn with.
 */
export async function prepare(gl: WebGLRenderer, object: Object3D, camera: Camera, scene: Scene): Promise<void> {
  await gl.compileAsync(object, camera, scene);
  uploads = uploads.then(() => upload(gl, texturesOf(object)));
  await uploads;
}

function texturesOf(object: Object3D): Set<Texture> {
  const textures = new Set<Texture>();
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    for (const material of [child.material].flat() as Material[]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  return textures;
}

async function upload(gl: WebGLRenderer, textures: Iterable<Texture>): Promise<void> {
  let start = performance.now();
  for (const texture of textures) {
    if (performance.now() - start > UPLOAD_BUDGET_MS) {
      await new Promise(requestAnimationFrame);
      start = performance.now();
    }
    // Does nothing when it is already there.
    gl.initTexture(texture);
  }
}

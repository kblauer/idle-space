import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";

const matrix = new Matrix4();
const rotation = new Quaternion();
const direction = new Vector3();
const middle = new Vector3();
const size = new Vector3();
const color = new Color();
const FORWARD = new Vector3(0, 0, 1);

/** White in the middle, and nothing at the edge. A ring is brightest just before it. */
function createGlow(ring: boolean): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  const stops = ring
    ? [[0, 0], [0.7, 0.02], [0.88, 0.8], [0.93, 0.5], [1, 0]]
    : [[0, 1], [0.12, 0.85], [0.35, 0.28], [0.65, 0.06], [1, 0]];
  for (const [at, light] of stops) gradient.addColorStop(at!, `rgb(255 255 255 / ${light})`);
  context.fillStyle = "#000";
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

/** Many glowing shapes in one draw call. They are all placed again in every frame, and those that do not fit are left out. */
class Batch extends InstancedMesh {
  constructor(geometry: PlaneGeometry | CylinderGeometry, map: CanvasTexture | null, limit: number) {
    const material = new MeshBasicMaterial({
      map,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    super(geometry, material, limit);
    this.count = 0;
    this.frustumCulled = false;
    // Creates the colours before the first frame, because the shader depends on them.
    this.setColorAt(0, color.set("#000"));
    this.raycast = () => {};
  }

  private get limit(): number {
    return this.instanceMatrix.count;
  }

  begin(): void {
    this.count = 0;
  }

  protected push(tint: string, light: number): void {
    if (this.count >= this.limit || light <= 0) return;
    this.setMatrixAt(this.count, matrix);
    // Added to what is behind it, so a darker colour is the same as less opacity.
    this.setColorAt(this.count, color.set(tint).multiplyScalar(light));
    this.count++;
  }

  end(): void {
    this.instanceMatrix.needsUpdate = true;
    this.instanceColor!.needsUpdate = true;
  }

  release(): void {
    const material = this.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
    this.geometry.dispose();
    this.dispose();
  }
}

/** Round lights that face the camera. */
export class Glows extends Batch {
  constructor(limit: number, ring = false) {
    super(new PlaneGeometry(2, 2), createGlow(ring), limit);
  }

  draw(at: Vector3, radius: number, tint: string, light: number, camera: Quaternion): void {
    matrix.compose(at, camera, size.setScalar(radius));
    this.push(tint, light);
  }
}

/** Straight lines of light. */
export class Beams extends Batch {
  constructor(limit: number) {
    super(new CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2), null, limit);
  }

  draw(from: Vector3, to: Vector3, width: number, tint: string, light: number): void {
    direction.subVectors(to, from);
    const length = direction.length();
    if (length < 1e-3) return;
    rotation.setFromUnitVectors(FORWARD, direction.divideScalar(length));
    matrix.compose(middle.addVectors(from, to).multiplyScalar(0.5), rotation, size.set(width, width, length));
    this.push(tint, light);
  }
}

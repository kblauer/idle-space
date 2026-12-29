import { BufferGeometry, Color, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from "three";
import type { Finish, Surface } from "./surfaces";

export type Triple = readonly [number, number, number];

/** A box along the z axis. With more sides it is a prism, and with a taper its +z end is narrower or wider. */
export interface Block {
  size: Triple;
  at: Triple;
  color: string;
  surface?: Surface;
  /** How much larger than usual the pattern of the surface is. */
  grain?: number;
  sides?: number;
  /** Width and height of the +z end relative to the -z end. */
  taper?: readonly [number, number];
  /** Euler angles, or a quaternion as from `along`. */
  rotate?: Triple | Quaternion;
  /** Lit windows on the sides. Never on top or below. */
  windows?: boolean;
}

export interface Model {
  geometry: BufferGeometry;
  /** One for each group of the geometry, for `materialsOf`. */
  finishes: Finish[];
}

const rotationOf = ({ rotate = [0, 0, 0] }: Block): Quaternion =>
  rotate instanceof Quaternion ? rotate : new Quaternion().setFromEuler(new Euler(...rotate));

/** The corners of both ends, counterclockwise, before the block is rotated and moved. */
function outlineOf({ size: [width, height, depth], sides = 4, taper = [1, 1] }: Block): [Vector3[], Vector3[]] {
  // The flat sides are where the size says, not the corners.
  const reach = 1 / Math.cos(Math.PI / sides) / 2;
  const end = (z: number, [w, h]: readonly [number, number]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i - 0.5) / sides) * 2 * Math.PI;
      return new Vector3(Math.cos(angle) * reach * width * w, Math.sin(angle) * reach * height * h, z);
    });
  return [end(-depth / 2, [1, 1]), end(depth / 2, taper)];
}

export function cornersOf(block: Block): Vector3[] {
  const rotation = rotationOf(block);
  return outlineOf(block)
    .flat()
    .map((corner) => corner.applyQuaternion(rotation).add(new Vector3(...block.at)));
}

/** From a point to the box around a block. 0 inside. */
export function distanceTo(block: Block, point: Vector3): number {
  const local = point.clone().sub(new Vector3(...block.at)).applyQuaternion(rotationOf(block).invert());
  const [width, height, depth] = block.size;
  const [w, h] = (block.taper ?? [1, 1]).map((factor) => Math.max(1, factor)) as [number, number];
  const outside = (value: number, size: number) => Math.max(0, Math.abs(value) - size / 2);
  return Math.hypot(outside(local.x, width * w), outside(local.y, height * h), outside(local.z, depth));
}

/** Turns the z axis of a block towards `direction`, and its y axis as far as possible towards `up`. */
export function along(direction: Vector3, up = new Vector3(0, 1, 0)): Quaternion {
  const z = direction.clone().normalize();
  const reference = Math.abs(z.dot(up)) > 0.99 ? new Vector3(up.y, up.z, up.x) : up;
  const x = reference.clone().cross(z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
}

const fraction = (value: number) => value - Math.floor(value);

class Group {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly windowUv: number[] = [];
  readonly color: number[] = [];
}

/**
 * Merges blocks into one flat-shaded geometry with vertex colours. Textures repeat every `tile` metres. They start
 * somewhere else on each block, and each has a slightly different shade, so that repetition does not show.
 */
export function buildBlocks(blocks: readonly Block[], tile: number): Model {
  const groups = new Map<Finish, Group>();

  blocks.forEach((block, index) => {
    const { at, color, surface = "plates", grain = 1, windows } = block;
    const rotation = rotationOf(block);
    const offset = new Vector3(...at);
    const [back, front] = outlineOf(block);
    const sides = back.length;
    const shade = new Color(color).multiplyScalar(0.88 + 0.24 * fraction(index * 0.7549));
    const shift = [fraction(index * 0.618), fraction(index * 0.383)] as const;
    // Floors are horizontal, also in towers.
    const upright = Math.abs(new Vector3(0, 0, 1).applyQuaternion(rotation).y) > 0.7;

    const face = (corners: readonly Vector3[], uvs: readonly (readonly [number, number])[]) => {
      const [a, b, c] = corners as [Vector3, Vector3, Vector3];
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize().applyQuaternion(rotation);
      const finish: Finish = windows && Math.abs(normal.y) < 0.7 ? `${surface}:lit` : surface;
      let group = groups.get(finish);
      if (!group) groups.set(finish, (group = new Group()));
      const placed = corners.map((corner) => corner.clone().applyQuaternion(rotation).add(offset));
      for (let i = 2; i < corners.length; i++) {
        for (const j of [0, i - 1, i]) {
          const [u, v] = uvs[j]!;
          group.position.push(...placed[j]!.toArray());
          group.normal.push(normal.x, normal.y, normal.z);
          group.uv.push(u / tile / grain + shift[0], v / tile / grain + shift[1]);
          group.windowUv.push(u / tile + shift[0], v / tile + shift[1]);
          group.color.push(shade.r, shade.g, shade.b);
        }
      }
    };

    let around = 0;
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const corners = [back[i]!, back[next]!, front[next]!, front[i]!];
      const wide = back[i]!.distanceTo(back[next]!);
      const narrow = front[i]!.distanceTo(front[next]!);
      const middle = around + wide / 2;
      const half = block.size[2] / 2;
      const uvs = [
        [-half, middle - wide / 2],
        [-half, middle + wide / 2],
        [half, middle + narrow / 2],
        [half, middle - narrow / 2],
      ] as const;
      face(corners, upright ? uvs.map(([u, v]) => [v, u] as const) : uvs);
      around += wide;
    }
    face(front, front.map(({ x, y }) => [x, y] as const));
    const reversed = [...back].reverse();
    face(reversed, reversed.map(({ x, y }) => [x, y] as const));
  });

  const geometry = new BufferGeometry();
  const all = [...groups.values()];
  const attribute = (name: string, size: number, key: keyof Group) => {
    const values = new Float32Array(all.reduce((total, group) => total + group[key].length, 0));
    let start = 0;
    for (const group of all) {
      values.set(group[key], start);
      start += group[key].length;
    }
    geometry.setAttribute(name, new Float32BufferAttribute(values, size));
  };
  attribute("position", 3, "position");
  attribute("normal", 3, "normal");
  attribute("uv", 2, "uv");
  attribute("uv1", 2, "windowUv");
  attribute("color", 3, "color");
  let start = 0;
  all.forEach(({ position }, i) => {
    geometry.addGroup(start, position.length / 3, i);
    start += position.length / 3;
  });
  return { geometry, finishes: [...groups.keys()] };
}

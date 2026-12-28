import { BoxGeometry, type BufferGeometry, CanvasTexture, Color, Euler, Float32BufferAttribute, Matrix4, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Triple = readonly [number, number, number];

/** A box, or a wedge when its +z end is tapered. */
export interface Block {
  size: Triple;
  at: Triple;
  color: string;
  /** Width and height of the +z end relative to the -z end. */
  taper?: readonly [number, number];
  rotate?: Triple;
  /** Lit windows on the sides. Never on top or below. */
  windows?: boolean;
}

/** Merges blocks into one flat-shaded geometry with vertex colours. Textures repeat every `tile` metres. */
export function buildBlocks(blocks: readonly Block[], tile: number): BufferGeometry {
  const parts = blocks.map(({ size, at, color, taper = [1, 1], rotate = [0, 0, 0], windows }) => {
    const box = new BoxGeometry(...size).toNonIndexed();
    const position = box.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) <= 0) continue;
      position.setX(i, position.getX(i) * taper[0]);
      position.setY(i, position.getY(i) * taper[1]);
    }
    box.computeVertexNormals();

    // Projected along the main axis of each face, so that panels have the same size everywhere.
    const normal = box.getAttribute("normal");
    const uv = box.getAttribute("uv");
    const windowUv: number[] = [];
    const colors: number[] = [];
    const { r, g, b } = new Color(color);
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
      if (nx > ny && nx > nz) uv.setXY(i, z / tile, y / tile);
      else if (ny > nz) uv.setXY(i, x / tile, z / tile);
      else uv.setXY(i, x / tile, y / tile);
      const lit = windows && ny < 0.5;
      windowUv.push(lit ? uv.getX(i) : 0, lit ? uv.getY(i) : 0);
      colors.push(r, g, b);
    }
    box.setAttribute("uv1", new Float32BufferAttribute(windowUv, 2));
    box.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const rotation = new Quaternion().setFromEuler(new Euler(...rotate));
    return box.applyMatrix4(new Matrix4().compose(new Vector3(...at), rotation, new Vector3(1, 1, 1)));
  });
  return mergeGeometries(parts);
}

/** Small seeded generator (mulberry32), so that every player sees the same models. */
export function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEXTURE_SIZE = 512;

function canvasTexture(draw: (context: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TEXTURE_SIZE;
  draw(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Hull plates in slightly different greys, to be tinted by the vertex colours. */
export function createPanelTexture(seed: number): CanvasTexture {
  const random = createRandom(seed);
  return canvasTexture((context) => {
    const split = (x: number, y: number, w: number, h: number, depth: number) => {
      if (depth > 0 && (w > 128 || h > 128 || random() < 0.7)) {
        const at = random() < 0.5 ? 0.5 : 0.25;
        if (w >= h) {
          split(x, y, w * at, h, depth - 1);
          split(x + w * at, y, w * (1 - at), h, depth - 1);
        } else {
          split(x, y, w, h * at, depth - 1);
          split(x, y + h * at, w, h * (1 - at), depth - 1);
        }
        return;
      }
      const shade = 185 + Math.floor(random() * 60);
      context.fillStyle = `rgb(${shade} ${shade} ${shade})`;
      context.fillRect(x, y, w, h);
      context.strokeStyle = "rgb(70 74 82)";
      context.lineWidth = 2;
      context.strokeRect(x, y, w, h);
    };
    split(0, 0, TEXTURE_SIZE, TEXTURE_SIZE, 6);
  });
}

/** Rows of lit windows on black, as an emissive map. The corner stays dark for blocks without windows. */
export function createWindowTexture(seed: number): CanvasTexture {
  const random = createRandom(seed);
  const texture = canvasTexture((context) => {
    context.fillStyle = "#000";
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    for (let y = 12; y < TEXTURE_SIZE; y += 32) {
      if (random() < 0.5) continue;
      for (let x = 6; x < TEXTURE_SIZE; x += 14) {
        if (random() < 0.55) continue;
        context.fillStyle = random() < 0.75 ? "#ffd9a0" : "#a8d8ff";
        context.fillRect(x, y, 7, 5);
      }
    }
  });
  texture.channel = 1;
  return texture;
}

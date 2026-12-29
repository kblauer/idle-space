import { createRandom, hash } from "@idle/shared";
import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from "three";
import { SOFTWARE_RENDERING } from "./device";

const SIZE = 512;

/** Draws the colour of a surface, and how far each part of it stands out. */
class Painter {
  readonly random: () => number;

  constructor(
    private readonly color: CanvasRenderingContext2D,
    private readonly height: CanvasRenderingContext2D,
    seed: number,
  ) {
    this.random = createRandom(seed);
  }

  between(min: number, max: number): number {
    return min + (max - min) * this.random();
  }

  /** Runs the same drawing on both pictures. `tone` is a shade of grey or a CSS colour, `level` is from 0 to 255. */
  draw(tone: number | string, level: number, path: (context: CanvasRenderingContext2D) => void): void {
    const grey = (value: number) => `rgb(${value} ${value} ${value})`;
    this.color.fillStyle = this.color.strokeStyle = typeof tone === "number" ? grey(tone) : tone;
    this.height.fillStyle = this.height.strokeStyle = grey(level);
    path(this.color);
    path(this.height);
  }

  rect(x: number, y: number, width: number, height: number, tone: number | string, level: number): void {
    this.draw(tone, level, (context) => context.fillRect(x, y, width, height));
  }

  line(points: readonly (readonly [number, number])[], width: number, tone: number | string, level: number): void {
    this.draw(tone, level, (context) => {
      context.lineWidth = width;
      context.beginPath();
      points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    });
  }

  polygon(points: readonly (readonly [number, number])[], tone: number | string, level: number): void {
    this.draw(tone, level, (context) => {
      context.beginPath();
      points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.fill();
    });
  }

  /** Divides an area into random rectangles. */
  split(x: number, y: number, w: number, h: number, largest: number, paint: (x: number, y: number, w: number, h: number) => void): void {
    if (Math.max(w, h) > largest || (Math.max(w, h) > largest / 3 && this.random() < 0.5)) {
      const at = this.random() < 0.5 ? 0.5 : 0.25;
      if (w >= h) {
        this.split(x, y, w * at, h, largest, paint);
        this.split(x + w * at, y, w * (1 - at), h, largest, paint);
      } else {
        this.split(x, y, w, h * at, largest, paint);
        this.split(x, y + h * at, w, h * (1 - at), largest, paint);
      }
      return;
    }
    paint(x, y, w, h);
  }

  /** Streaks and stains, only in the colour. */
  wear(amount: number): void {
    for (let i = 0; i < amount; i++) {
      const dark = this.random() < 0.7;
      this.color.fillStyle = `rgb(${dark ? "20 18 16" : "255 255 255"} / ${this.between(0.03, 0.13)})`;
      this.color.fillRect(this.between(0, SIZE), this.between(0, SIZE), this.between(2, 14), this.between(20, 150));
    }
  }
}

interface SurfaceSpec {
  paint(painter: Painter): void;
  metalness: number;
  roughness: number;
  /** Strength of the relief. */
  relief: number;
}

/** Shades of grey are tinted by the vertex colours. */
const SURFACES = {
  /** Bare and even, for most of what is large. */
  smooth: {
    metalness: 0.1,
    roughness: 0.5,
    relief: 0,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 226, 200);
    },
  },
  /** Large and even panels with fine seams. */
  panels: {
    metalness: 0.1,
    roughness: 0.5,
    relief: 0.6,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 226, 200);
      for (const y of [0, 256]) {
        p.rect(0, y, SIZE, 2, 165, 120);
        p.rect(y, y, 2, 256, 165, 120);
      }
    },
  },
  /** Riveted armour plates of many sizes. */
  plates: {
    metalness: 0.15,
    roughness: 0.6,
    relief: 1,
    paint(p) {
      p.split(0, 0, SIZE, SIZE, 256, (x, y, w, h) => {
        p.rect(x, y, w, h, 125, 90);
        const tone = Math.floor(p.between(208, 236));
        p.rect(x + 2, y + 2, w - 4, h - 4, tone, Math.floor(p.between(180, 215)));
        if (w < 50 || h < 50) return;
        for (const rx of [x + 9, x + w - 12]) for (const ry of [y + 9, y + h - 12]) p.rect(rx, ry, 4, 4, tone - 35, 230);
      });
      p.wear(10);
    },
  },
  /** Smooth painted panels with a few fine seams and stencilled marks. */
  paint: {
    metalness: 0.05,
    roughness: 0.42,
    relief: 1,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 232, 200);
      for (const at of [0, 256]) {
        p.rect(0, at, SIZE, 3, 130, 60);
        p.rect(at, 0, 3, SIZE, 130, 60);
      }
      p.rect(256, 128, 256, 2, 150, 80);
      p.rect(0, 380, 256, 2, 150, 80);
      for (let i = 0; i < 5; i++) p.rect(290 + i * 14, 290, 7, 26, 90, 200);
      p.rect(30, 40, 60, 60, 205, 170);
      p.wear(12);
    },
  },
  /** Corrugated sheets. */
  ribbed: {
    metalness: 0.15,
    roughness: 0.55,
    relief: 4,
    paint(p) {
      for (let x = 0; x < SIZE; x += 32) {
        for (let i = 0; i < 16; i++) {
          const wave = Math.sin((i / 16) * Math.PI);
          p.rect(x + i * 2, 0, 2, SIZE, Math.floor(170 + 60 * wave), Math.floor(255 * wave));
        }
      }
      for (const y of [0, 170, 340]) p.rect(0, y, SIZE, 14, 195, 255);
      p.wear(8);
    },
  },
  /** Small ceramic tiles, as on a heat shield. */
  tiles: {
    metalness: 0.05,
    roughness: 0.85,
    relief: 2,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 150, 0);
      for (let x = 0; x < SIZE; x += 32) {
        for (let y = 0; y < SIZE; y += 32) {
          const tone = Math.floor(p.between(208, 230));
          p.rect(x + 1, y + 1, 30, 30, tone, 200);
        }
      }
    },
  },
  /** Exposed pipes, vents and boxes. */
  machinery: {
    metalness: 0.2,
    roughness: 0.6,
    relief: 6,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 135, 10);
      p.split(0, 0, SIZE, SIZE, 180, (x, y, w, h) => {
        const kind = p.random();
        const tone = Math.floor(p.between(180, 220));
        if (kind < 0.35) {
          p.rect(x + 5, y + 5, w - 10, h - 10, tone, Math.floor(p.between(120, 255)));
          p.rect(x + 12, y + 12, Math.max(0, w - 24), 5, tone - 60, 60);
        } else if (kind < 0.65) {
          for (let i = 4; i < h - 6; i += 9) p.rect(x + 4, y + i, w - 8, 5, tone, 190);
        } else if (kind < 0.9) {
          for (let i = 4; i < w - 8; i += 13) {
            p.rect(x + i, y, 9, h, tone, 170);
            p.rect(x + i + 3, y, 3, h, Math.min(255, tone + 40), 240);
          }
        } else {
          p.rect(x + 8, y + 8, w - 16, h - 16, tone + 20, 200);
        }
      });
      p.wear(8);
    },
  },
  /** Crossed girders over darkness. */
  lattice: {
    metalness: 0.15,
    roughness: 0.6,
    relief: 5,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 60, 0);
      for (let x = 0; x < SIZE; x += 128) {
        for (let y = 0; y < SIZE; y += 128) {
          p.line([[x, y], [x + 128, y + 128]], 12, 165, 170);
          p.line([[x + 128, y], [x, y + 128]], 12, 185, 200);
        }
      }
      for (let at = 0; at <= SIZE; at += 128) {
        p.rect(at - 9, 0, 18, SIZE, 215, 255);
        p.rect(0, at - 9, SIZE, 18, 215, 255);
      }
    },
  },
  /** Landing deck: slabs, and a few grates. */
  deck: {
    metalness: 0.15,
    roughness: 0.9,
    relief: 2,
    paint(p) {
      for (let x = 0; x < SIZE; x += 128) {
        for (let y = 0; y < SIZE; y += 128) {
          p.rect(x, y, 128, 128, 145, 90);
          const tone = Math.floor(p.between(200, 218));
          p.rect(x + 2, y + 2, 124, 124, tone, 180);
          if (p.random() < 0.1) for (let i = 14; i < 114; i += 10) p.rect(x + 14, y + i, 100, 5, 110, 60);
        }
      }
      p.wear(20);
    },
  },
  /** Containers side by side. */
  cargo: {
    metalness: 0.2,
    roughness: 0.75,
    relief: 4,
    paint(p) {
      for (let x = 0; x < SIZE; x += 128) {
        for (let y = 0; y < SIZE; y += 256) {
          p.rect(x, y, 128, 256, 70, 20);
          const tone = Math.floor(p.between(195, 230));
          p.rect(x + 3, y + 3, 122, 250, tone, 230);
          for (let i = 14; i < 112; i += 14) p.rect(x + i, y + 16, 7, 224, tone - 25, 150);
          p.rect(x + 34, y + 40, 60, 34, 240, 235);
          p.rect(x + 40, y + 48, 44, 5, 60, 235);
          p.rect(x + 40, y + 59, 30, 5, 60, 235);
        }
      }
      p.wear(15);
    },
  },
  /** Crinkled insulation foil. */
  foil: {
    metalness: 0.55,
    roughness: 0.32,
    relief: 5,
    paint(p) {
      const step = 64;
      // Repeats at the edges.
      const knots = Array.from({ length: 64 }, () => [p.between(-22, 22), p.between(-22, 22)] as const);
      const knot = (column: number, row: number) => {
        const [dx, dy] = knots[(row % 8) * 8 + (column % 8)]!;
        return [column * step + dx, row * step + dy] as const;
      };
      for (let row = 0; row < 9; row++) {
        for (let column = 0; column < 9; column++) {
          const [a, b, c, d] = [knot(column, row), knot(column + 1, row), knot(column + 1, row + 1), knot(column, row + 1)];
          const seed = (row % 8) * 8 + (column % 8);
          p.polygon([a, b, c], 185 + ((seed * 53) % 50), (seed * 91) % 255);
          p.polygon([a, c, d], 185 + ((seed * 29) % 50), (seed * 47) % 255);
          p.polygon([[a[0] - step, a[1]], a, d, [d[0] - step, d[1]]], 185 + ((seed * 71) % 50), (seed * 13) % 255);
        }
      }
    },
  },
  /** Large panes between thin frames. */
  glass: {
    metalness: 0.2,
    roughness: 0.12,
    relief: 1,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 200, 220);
      for (let x = 0; x < SIZE; x += 64) {
        for (let y = 0; y < SIZE; y += 128) {
          const tone = Math.floor(p.between(95, 115));
          p.rect(x + 3, y + 3, 58, 122, `rgb(${tone * 0.65} ${tone * 0.8} ${tone})`, 90);
        }
      }
    },
  },
  /** Solar cells. */
  solar: {
    metalness: 0.4,
    roughness: 0.25,
    relief: 1,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, 190, 220);
      for (let x = 0; x < SIZE; x += 64) {
        for (let y = 0; y < SIZE; y += 64) {
          const blue = Math.floor(p.between(110, 130));
          p.rect(x + 2, y + 2, 60, 60, `rgb(${blue * 0.25} ${blue * 0.45} ${blue})`, 120);
          p.rect(x + 20, y + 2, 1.5, 60, 170, 130);
          p.rect(x + 42, y + 2, 1.5, 60, 170, 130);
        }
      }
    },
  },
  /** Warning stripes. */
  hazard: {
    metalness: 0.05,
    roughness: 0.7,
    relief: 0.5,
    paint(p) {
      p.rect(0, 0, SIZE, SIZE, "#d8a21c", 200);
      for (let x = -SIZE; x < SIZE; x += 128) {
        p.polygon([[x, SIZE], [x + 64, SIZE], [x + 64 + SIZE, 0], [x + SIZE, 0]], "#23211d", 200);
      }
      p.wear(15);
    },
  },
} as const satisfies Record<string, SurfaceSpec>;

export type Surface = keyof typeof SURFACES;
/** With or without lit windows. */
export type Finish = Surface | `${Surface}:lit`;

function createCanvas(): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  return canvas.getContext("2d")!;
}

function textureOf({ canvas }: CanvasRenderingContext2D): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = SOFTWARE_RENDERING ? 1 : 8;
  return texture;
}

/** Offices on many floors, long galleries, or a few portholes. */
type WindowStyle = "offices" | "galleries" | "portholes";
const WINDOW_STYLES: Partial<Record<Surface, WindowStyle>> = {
  smooth: "galleries",
  paint: "galleries",
  glass: "galleries",
  machinery: "portholes",
  ribbed: "portholes",
  tiles: "portholes",
};

/** Lit windows on black, as an emissive map. */
function createWindows(style: WindowStyle): CanvasTexture {
  const random = createRandom(hash(style));
  const context = createCanvas();
  context.fillStyle = "#000";
  context.fillRect(0, 0, SIZE, SIZE);
  const light = () => (random() < 0.75 ? "#ffd9a0" : "#a8d8ff");
  const window = (x: number, y: number, width: number, height: number) => {
    context.fillStyle = light();
    context.fillRect(x, y, width, height);
  };
  if (style === "offices") {
    for (let y = 12; y < SIZE; y += 32) {
      if (random() < 0.5) continue;
      for (let x = 6; x < SIZE; x += 14) if (random() < 0.45) window(x, y, 7, 5);
    }
  } else if (style === "galleries") {
    for (let y = 26; y < SIZE; y += 64) {
      if (random() < 0.35) continue;
      for (let x = 8; x < SIZE; x += 64) if (random() < 0.6) window(x, y, 50, 6);
    }
  } else {
    for (let y = 40; y < SIZE; y += 96) for (let x = 20; x < SIZE; x += 40) if (random() < 0.3) window(x, y, 8, 8);
  }
  const texture = textureOf(context);
  texture.colorSpace = SRGBColorSpace;
  texture.channel = 1;
  return texture;
}

const windows = new Map<WindowStyle, CanvasTexture>();
const materials = new Map<Finish, MeshStandardMaterial>();

/** Shared by everything in the scene, and painted when they are first needed. */
function materialOf(finish: Finish): MeshStandardMaterial {
  const known = materials.get(finish);
  if (known) return known;
  const [surface, lit] = finish.split(":") as [Surface, string | undefined];
  let material: MeshStandardMaterial;
  if (lit) {
    material = materialOf(surface).clone();
    const style = WINDOW_STYLES[surface] ?? "offices";
    let map = windows.get(style);
    if (!map) windows.set(style, (map = createWindows(style)));
    material.emissiveMap = map;
    material.emissive.set("#ffffff");
    material.emissiveIntensity = 1.4;
  } else {
    const { paint, metalness, roughness, relief }: SurfaceSpec = SURFACES[surface];
    const [color, height] = [createCanvas(), createCanvas()];
    paint(new Painter(color, height, hash(surface)));
    const map = textureOf(color);
    map.colorSpace = SRGBColorSpace;
    material = new MeshStandardMaterial({ vertexColors: true, map, metalness, roughness });
    if (!SOFTWARE_RENDERING && relief > 0) {
      material.bumpMap = textureOf(height);
      material.bumpScale = relief;
    }
  }
  materials.set(finish, material);
  return material;
}

/** For a mesh with a geometry from `buildBlocks`. */
export function materialsOf(finishes: readonly Finish[]): MeshStandardMaterial[] {
  return finishes.map(materialOf);
}

/** What the game draws: one colour for each, so that a pixel of the screen names its shape. */
export interface Shape {
  readonly color: string;
  /** The one of its layer. A look has none: it is in all of them. */
  readonly viewport?: "main" | "right";
  /** The place of the middle of the shape in the world, its size and its own turn. */
  readonly at: readonly [x: number, y: number];
  readonly size: readonly [w: number, h: number];
  readonly rotation?: number;
  readonly parallax?: readonly [x: number, y: number];
}

export const SHAPES = {
  look: { color: "#ff0000", at: [70, 25], size: [60, 24], rotation: 0.3 },
  followed: { color: "#00ff00", viewport: "main", at: [-80, -40], size: [50, 20], rotation: -0.4 },
  placed: { color: "#0000ff", viewport: "main", at: [30, -70], size: [260, 14] },
  far: { color: "#ff00ff", viewport: "main", at: [-50, 60], size: [44, 16], parallax: [0.5, 0.25] },
  right: { color: "#00ffff", viewport: "right", at: [-20, 15], size: [300, 18] },
} as const satisfies Record<string, Shape>;

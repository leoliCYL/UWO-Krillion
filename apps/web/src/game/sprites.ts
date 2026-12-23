/**
 * Hand-made pixel sprites. Each sprite is rows of characters; each character
 * maps to a colour in its palette ("." is transparent). Sprites are baked
 * once into small canvases and drawn with smoothing off.
 */

export type Palette = Record<string, string>;
export interface SpriteDef {
  rows: string[];
  palette: Palette;
}

/** Canada goose in a purple Western tee. Shirt colours are swapped per player. */
export const GOOSE_PALETTE: Palette = {
  k: "#16121c", // head and neck
  w: "#f4f1ea", // cheek strap
  e: "#ffffff", // eye glint
  b: "#2e2830", // beak
  p: "#5b2c99", // shirt
  P: "#8a5ad6", // shirt highlight
  d: "#3b1b68", // shirt shadow
  g: "#8a7b6b", // wing
  G: "#5c4f43", // wing tips
  c: "#ece6da", // belly
  x: "#241c26", // outline
  l: "#2a2220", // legs
};

// Facing left. 16 x 16.
const GOOSE_IDLE = [
  "................",
  "...kkk..........",
  "..kkekk.........",
  "bbkkkww.........",
  "...kkww.........",
  "....kk..........",
  "....kk..........",
  "...xkkx.........",
  "..xdppppppx.....",
  ".xdpPPpppppGx...",
  ".xdpPpppppgggGx.",
  ".xdpppppppggGcx.",
  "..xddpppppGGccx.",
  "...xxxxxxxxxxx..",
  ".....l....l.....",
  "....ll...ll.....",
];

const GOOSE_FLAP_UP = [
  "................",
  "...kkk......GG..",
  "..kkekk....GggG.",
  "bbkkkww...GgggG.",
  "...kkww..GgggG..",
  "....kk..GgggG...",
  "....kk.GgggG....",
  "...xkkxGggG.....",
  "..xdppppGGx.....",
  ".xdpPPppppppx...",
  ".xdpPpppppppcx..",
  ".xdppppppppccx..",
  "..xddpppppccx...",
  "...xxxxxxxxx....",
  ".....l...l......",
  "....ll..ll......",
];

const GOOSE_FLAP_DOWN = [
  "................",
  "...kkk..........",
  "..kkekk.........",
  "bbkkkww.........",
  "...kkww.........",
  "....kk..........",
  "....kk..........",
  "...xkkx.........",
  "..xdppppppx.....",
  ".xdpPPppGGGGx...",
  ".xdpPppGggggGx..",
  ".xdpppGgggggGcx.",
  "..xddpGggggGccx.",
  "...xxxGgggGxxx..",
  ".....lGGGG.l....",
  "....ll...ll.....",
];

const GOOSE_CHEER = [
  ".GG..........GG.",
  "GggG..kkk...GggG",
  "GgggGkkekk.GgggG",
  ".GgggbbkkwwGggG.",
  "..GggG.kkwGggG..",
  "...GgG..kkGgG...",
  "....GG..kkGG....",
  "......xkkx......",
  ".....xdpppx.....",
  "....xdpPPppx....",
  "....xdpPpppx....",
  "....xdppppcx....",
  ".....xddpccx....",
  "......xxxxx.....",
  "......l..l......",
  ".....ll..ll.....",
];

const GOOSE_SAD = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "....xxxxxxx.....",
  "..kkxdpppppGx...",
  ".kekkpPpppgggGx.",
  "bbkwwpPpppggGcx.",
  "..kwxdppppGGccx.",
  "...xxxxxxxxxxx..",
  ".....l....l.....",
  "....ll...ll.....",
];

export const GOOSE_FRAMES = {
  idle: GOOSE_IDLE,
  flapUp: GOOSE_FLAP_UP,
  flapDown: GOOSE_FLAP_DOWN,
  cheer: GOOSE_CHEER,
  sad: GOOSE_SAD,
} as const;
export type GooseFrame = keyof typeof GOOSE_FRAMES;

/** Small 8x6 background goose that wanders the lawn. */
export const MINI_GOOSE: SpriteDef = {
  palette: { k: "#16121c", w: "#f4f1ea", g: "#7d705f", c: "#e6dfd2", l: "#2a2220" },
  rows: ["kk......", "kwk.....", ".k..ggg.", ".kgggggg", "..cccgg.", "...l.l.."],
};

/** Flying goose for the V formation high above campus (two frames). */
export const FLYING_GOOSE: [SpriteDef, SpriteDef] = [
  {
    palette: { k: "#16121c", g: "#5f5448" },
    rows: ["..g....", ".ggg...", "kkgggkk", "...g..."],
  },
  {
    palette: { k: "#16121c", g: "#5f5448" },
    rows: [".......", "kkgggkk", ".ggg...", "..g...."],
  },
];

export const CLOUD: SpriteDef = {
  palette: { w: "#ffffff", s: "#dfe4f2" },
  rows: [
    "......wwww..........",
    "....wwwwwwww..ww....",
    "..wwwwwwwwwwwwwwww..",
    ".wwwwwwwwwwwwwwwwwww",
    "wwwwwwwwwwwwwwwwwwww",
    ".sssssssssssssssss..",
  ],
};

export const TREE: SpriteDef = {
  palette: { a: "#2f7a3a", b: "#245f2d", c: "#3f9a49", t: "#5b4030" },
  rows: [
    "....cccc....",
    "..ccaaaacc..",
    ".caaaaaaaac.",
    "caaacaaaaaab",
    "caaaaaacaaab",
    ".baaaaaaaab.",
    "..bbaaaabb..",
    "....bttb....",
    ".....tt.....",
    ".....tt.....",
  ],
};

export const LAMP: SpriteDef = {
  palette: { m: "#2b2433", y: "#ffe08a", p: "#5b2c99" },
  rows: [".mym.", "..m..", "..mp", "..mp", "..m..", "..m..", "..m..", "..m..", ".mmm."],
};

/** Bake a sprite to a canvas, optionally recolouring palette keys and flipping. */
export function bakeSprite(
  rows: readonly string[],
  palette: Palette,
  options: { flip?: boolean; overrides?: Palette } = {},
): HTMLCanvasElement {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const colors = { ...palette, ...options.overrides };
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const key = row[x]!;
      const color = colors[key];
      if (key === "." || !color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(options.flip ? width - 1 - x : x, y, 1, 1);
    }
  });
  return canvas;
}

/** Shirt colour variants for multiplayer (first is always Western purple). */
export const SHIRTS: { p: string; P: string; d: string }[] = [
  { p: "#5b2c99", P: "#8a5ad6", d: "#3b1b68" },
  { p: "#c2185b", P: "#ec5f95", d: "#860f3f" },
  { p: "#1565c0", P: "#4f97ec", d: "#0c4187" },
  { p: "#2e7d32", P: "#5fb563", d: "#1b5520" },
  { p: "#ef6c00", P: "#ffa047", d: "#a84a00" },
  { p: "#00838f", P: "#35b9c5", d: "#005961" },
  { p: "#6d4c41", P: "#a07a6d", d: "#47302a" },
  { p: "#f9a825", P: "#ffd35c", d: "#b17600" },
  { p: "#455a64", P: "#7d939e", d: "#2b3a41" },
  { p: "#ad1457", P: "#d9548c", d: "#740b39" },
  { p: "#4527a0", P: "#7a5dd6", d: "#2c176f" },
  { p: "#d32f2f", P: "#f26868", d: "#951c1c" },
];

import { hash, rng, clamp } from './color';
import type { Species, Ground } from './sprites';

/** A day's forest is fully determined by (seed, day). Growth and health only reveal or wither it. */
export interface Plant {
  kind: 'tree' | 'ground'; sp: Species | Ground; v: number;
  sx: number;      // position in screen units at zero pan
  d: number;       // depth: 0 horizon, 1 near
  size: number; flip: boolean;
  by: 'lecture' | 'practice'; at: number; span: number;  // which progress reveals it and when
  harm: number;    // 0..1: order in which damage reaches it
  ph: number;
}
export interface Biome { name: string; trees: Species[]; flora: Ground[] }
export const BIOMES: Biome[] = [
  { name: 'Oak meadow', trees: ['oak', 'birch', 'oak', 'spruce'], flora: ['daisy', 'poppy', 'bush'] },
  { name: 'Birch glade', trees: ['birch', 'spruce', 'birch', 'oak'], flora: ['bluebell', 'fern', 'daisy'] },
  { name: 'Pine ridge', trees: ['pine', 'spruce', 'pine', 'birch'], flora: ['heather', 'fern', 'berry'] },
  { name: 'Blossom hollow', trees: ['cherry', 'oak', 'cherry', 'spruce'], flora: ['daisy', 'iris', 'bush'] },
  { name: 'Willow water', trees: ['willow', 'oak', 'willow', 'birch'], flora: ['iris', 'fern', 'bluebell'] },
  { name: 'Maple stand', trees: ['maple', 'spruce', 'maple', 'birch'], flora: ['heather', 'berry', 'poppy'] },
];
export const biomeFor = (seed: number, day: string) => BIOMES[hash(`${seed}:${day}:b`) % BIOMES.length];

export const S0 = 0.13;
export const scaleAt = (d: number) => S0 + (1 - S0) * d;
/** Stream centre line and half width, in screen units at zero pan. */
export const riverX = (d: number) => {
  const s = scaleAt(d);
  return -0.07 + Math.sin(d * 5.2 + 0.4) * 0.16 * s + d * d * 0.2;
};
export const riverW = (d: number) => 0.012 + 0.125 * scaleAt(d) ** 1.35;

export function layout(seed: number, day: string, elders: number): { biome: Biome; plants: Plant[] } {
  const biome = biomeFor(seed, day), r = rng(hash(`${seed}:${day}:p`)), out: Plant[] = [];
  const tree = (sx: number, d: number, size: number, sp: Species, at: number, harm: number, by: Plant['by'] = 'lecture') =>
    out.push({ kind: 'tree', sp, v: (r() * 3) | 0, sx, d, size, flip: false, by, at, span: 0.13, harm, ph: r() * 6.28 });

  // Elder trees belong to this forest every day: one for each successful day, up to 14.
  const er = rng(seed * 31 + 7);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1, d = 0.1 + er() * 0.16, sx = side * (0.12 + er() * 0.75), sp = (['oak', 'spruce', 'pine', 'birch'] as Species[])[(er() * 4) | 0], z = 0.7 + er() * 0.2;
    if (i < elders) tree(sx, d, z, sp, -1, 0.35 + er() * 0.6);
  }
  // Framing trees around the clearing. These carry the composition.
  const T = biome.trees;
  const frame: [number, number, number, number][] = [
    [-0.3, 0.5, 0.94, 0.02], [0.33, 0.4, 0.9, 0.16], [-0.14, 0.2, 0.86, 0.1], [0.2, 0.17, 0.8, 0.28],
    [-0.5, 0.74, 1.02, 0.4], [0.56, 0.66, 1, 0.54], [0.05, 0.1, 0.8, 0.36], [-0.36, 0.28, 0.86, 0.64], [0.46, 0.26, 0.9, 0.78], [-0.23, 0.11, 0.8, 0.84],
  ];
  frame.forEach(([x, d, z, at], i) => tree(x + (r() - 0.5) * 0.05, d + (r() - 0.5) * 0.04, z * (0.94 + r() * 0.12), T[(i + (r() < 0.25 ? 1 : 0)) % 4], at, r()));
  // Woodland fill, including the groves reached by panning.
  let guard = 0, n = 0;
  while (n < 62 && guard++ < 2000) {
    const d = 0.035 + r() ** 1.8 * 0.74, side = r() < 0.5 ? -1 : 1, sx = side * (0.06 + d * 0.42 + r() ** 1.5 * 1.3);
    if (Math.abs(sx - riverX(d)) < riverW(d) + 0.04 + d * 0.06) continue;
    if (out.some((p) => Math.hypot(p.sx - sx, (p.d - d) * 1.5) < 0.032 + d * 0.16)) continue;
    tree(sx, d, 0.72 + r() * 0.3, T[(r() * 4) | 0], clamp(0.04 + (n / 62) * 0.82 + (r() - 0.5) * 0.12), r()); n++;
  }
  // Saplings and first growth exist from the first minute of the day.
  for (let i = 0; i < 13; i++) {
    const d = 0.14 + r() * 0.5, sx = (r() * 2 - 1) * (0.25 + d * 0.5);
    if (Math.abs(sx - riverX(d)) < riverW(d) + 0.03) continue;
    out.push({ kind: 'tree', sp: 'sapling', v: (r() * 2) | 0, sx, d, size: 0.2 + r() * 0.16, flip: false, by: 'lecture', at: -1, span: 0.1, harm: r() * 0.7, ph: r() * 6 });
  }
  // Undergrowth: grows with Practice.
  const flora = (sp: Ground, sx: number, d: number, size: number, at: number) =>
    out.push({ kind: 'ground', sp, v: (r() * 3) | 0, sx, d, size, flip: r() < 0.5, by: 'practice', at, span: 0.1, harm: r() * 0.85, ph: r() * 6.28 });
  for (let i = 0; i < 185; i++) {
    const d = 0.08 + r() ** 0.85 * 1.12, sx = (r() * 2 - 1) * (0.5 + d * 0.95), away = Math.abs(sx - riverX(d)) - riverW(d);
    if (away < 0.012) continue;
    const u = r();
    const sp: Ground = i < 26 ? 'grass' : u < 0.2 ? 'grass' : u < 0.48 ? biome.flora[0] : u < 0.67 ? biome.flora[1] : u < 0.8 ? biome.flora[2] : u < 0.88 ? 'fern' : u < 0.94 ? 'mushroom' : 'grass';
    flora(sp, sx, d, 0.8 + r() * 0.45, i < 26 ? -1 : clamp(0.02 + r() * 0.88));
  }
  for (let i = 0; i < 18; i++) {
    const d = 0.12 + (i / 18) * 1.0, side = r() < 0.5 ? -1 : 1, u = r();
    flora(u < 0.45 ? 'rock' : u < 0.8 ? 'reed' : 'fern', riverX(d) + side * (riverW(d) * 1.05 + 0.022 * scaleAt(d) + r() * 0.03), d, 0.7 + r() * 0.4, u < 0.45 ? -1 : 0.1 + r() * 0.6);
  }
  for (let i = 0; i < 3; i++) { const d = 0.35 + r() * 0.5, s = i % 2 ? 1 : -1; flora('log', riverX(d) + s * (riverW(d) + 0.2 + r() * 0.3), d, 1, 0.3 + i * 0.2); }
  out.sort((a, b) => a.d - b.d);
  return { biome, plants: out };
}
export const stageOf = (p: number): 1 | 2 | 3 | 4 | 5 => (p >= 1 ? 5 : p >= 0.7 ? 4 : p >= 0.4 ? 3 : p >= 0.12 ? 2 : 1);
export const STAGES = ['', 'Early growth', 'Developing', 'Expanding', 'Rich and healthy', 'Fully grown'];


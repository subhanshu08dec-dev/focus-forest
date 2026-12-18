import { clamp, fbm, noise, rng, smooth } from './rand';

/** What appears after how many hours of focus. Gaps start at an hour or two and widen gently to keep a medium pace. */
export interface Step { h: number; id: string; name: string; line: string; at: [number, number] }
export const POND: [number, number, number] = [1.5, -2.6, 1.75];
const S = (h: number, id: string, name: string, line: string, x: number, z: number): Step => ({ h, id, name, line, at: [x, z] });
export const STEPS: Step[] = [
  S(0.5, 'sprout', 'First sprouts', 'Something green breaks the dry soil.', 0.2, 1.2),
  S(2.5, 'grass', 'Fresh grass', 'Grass takes hold and starts to spread.', -0.4, 0.6),
  S(6, 'herb', 'Wild herbs', 'Broad leaves open close to the ground.', -1.2, 1.6),
  S(10, 'rock', 'Field stones', 'Rain washes the old stones clean.', 1.6, 2),
  S(15, 'clover', 'Clover', 'Small leaves fill the gaps.', 0.6, 2.8),
  S(20, 'daisy', 'Daisies', 'The first flowers.', -0.9, 2.6),
  S(26, 'shrub', 'Shrubs', 'The land gets some height.', -2, -0.4),
  S(33, 'mushroom', 'Mushrooms', 'They come up around the old stump.', 2, 0.6),
  S(40, 'fern', 'Ferns', 'Shade lovers move in.', -2.4, 0.8),
  S(48, 'sapling', 'First saplings', 'Thin now. Wait for them.', -1.6, -2.4),
  S(56, 'fly', 'Butterflies', 'Someone found the flowers.', 0, 1.6),
  S(65, 'golden', 'Golden blooms', 'Warm yellow between the stones.', 1.1, 3.2),
  S(75, 'log', 'Mossy logs', 'Fallen wood feeds the soil.', 2.3, 3),
  S(87, 'berry', 'Berry bushes', 'Red fruit, ready for guests.', -2.3, 2.2),
  S(100, 'pond', 'The pond', 'One hundred hours. The dry hollow fills with water.', POND[0], POND[1]),
  S(115, 'reed', 'Reeds and lilies', 'Life gathers at the edge.', POND[0], POND[1]),
  S(130, 'oak', 'Young oaks', 'They will outgrow everything here.', -2.6, -3.6),
  S(145, 'rabbit', 'Rabbits', 'Shy at first.', -0.6, 1),
  S(160, 'lavender', 'Lavender', 'A purple drift in the sun.', -1.5, 3.6),
  S(180, 'pine', 'Pines', 'Dark green on the far side.', 3, -5.6),
  S(200, 'duck', 'Ducks', 'Two hundred hours. The pond has company.', POND[0], POND[1]),
  S(220, 'moss', 'Moss', 'The stones turn soft and green.', 1.6, 2),
  S(240, 'cherry', 'Blossom trees', 'Pink clouds over the grass.', -2.4, -1.6),
  S(265, 'bird', 'Songbirds', 'They circle, then decide to stay.', 0, -1),
  S(290, 'tulip', 'Tulips', 'Red, gold and white.', 0.4, 3.8),
  S(320, 'birch', 'Birch grove', 'White trunks catch the light.', 3.4, -1.4),
  S(350, 'deer', 'Deer', 'The land feels safe now.', -1.2, -0.6),
  S(385, 'maple', 'Maples', 'A warm fire between the greens.', 3.2, -3.8),
  S(420, 'glow', 'Fireflies', 'Come back after dark.', 0, 0),
  S(460, 'arch', 'The stone arch', 'It was always under the earth.', -1.3, -5),
  S(500, 'fox', 'A fox', 'Five hundred hours. It watches you work.', 1.4, 0.9),
  S(550, 'moonlily', 'Moon lilies', 'They glow at night.', -0.2, -1.6),
  S(610, 'lantern', 'Stone lanterns', 'Light along the way to the arch.', -1.1, -3.2),
  S(680, 'elder', 'Old growth', 'Oaks that look a hundred years old.', -4, -5.4),
  S(760, 'wisp', 'Wisps', 'Nobody knows where they come from.', 0, -2),
  S(870, 'ring', 'The blossom ring', 'Cherry trees all around the valley.', 0, -4),
  S(1000, 'heart', 'The Heartwood', 'One thousand hours. The golden tree wakes.', 0.4, -7),
];
export const reached = (h: number) => STEPS.filter((s) => h >= s.h);
export const nextStep = (h: number) => STEPS.find((s) => h < s.h) ?? null;
export function stepAt(h: number) { const n = nextStep(h), i = n ? STEPS.indexOf(n) : STEPS.length, from = i ? STEPS[i - 1].h : 0; return { next: n, last: i ? STEPS[i - 1] : null, t: n ? clamp((h - from) / (n.h - from)) : 1 }; }
export function landName(h: number) { return h < 0.5 ? 'Barren land' : h < 10 ? 'Waking soil' : h < 26 ? 'Young meadow' : h < 48 ? 'Wild meadow' : h < 100 ? 'Green clearing' : h < 180 ? 'Pond clearing' : h < 320 ? 'Young forest' : h < 500 ? 'Living forest' : h < 760 ? 'Deep forest' : h < 1000 ? 'Ancient forest' : 'The Heartwood'; }

/* ---------- land ---------- */
export const RANGE = 15;
const d2 = (x: number, z: number) => Math.hypot(x, z * 0.8);
export function height(x: number, z: number) {
  const r = Math.hypot(x, z), hills = smooth((r - 9) / 12), p = Math.hypot(x - POND[0], (z - POND[1]) * 1.15) / POND[2];
  return (fbm(x * 0.22 + 20, z * 0.22 + 9) - 0.5) * 0.7 * smooth(r / 5) + hills * (1.6 + fbm(x * 0.11 + 4, z * 0.11) * 3.2) - (1 - smooth((p - 0.35) / 0.85)) * 0.55 + (noise(x * 1.7, z * 1.7) - 0.5) * 0.06;
}
export const WATER = -0.16;
const pondD = (x: number, z: number) => Math.hypot(x - POND[0], (z - POND[1]) * 1.15) - POND[2];
/** Hours at which grass reaches a spot. Very large on paths that stay bare. */
export function grassHour(x: number, z: number, seed: number) {
  if (pondD(x, z) < 0.05) return 1e4;
  const o = (seed % 97) * 1.3, n = fbm(x * 0.42 + o, z * 0.42 + 30), path = Math.abs(x + 0.35 + Math.sin(z * 0.55 + 0.6) * 0.75 + z * 0.1) - 0.28 - noise(x * 2, z * 2) * 0.3;
  const u = clamp((n - 0.24) * 1.75 + d2(x, z) * 0.022); return (path < 0 && z > -6 && z < 9 ? 900 + path * 600 : 2.5) + 430 * u ** 2.1;
}

/* ---------- placements ---------- */
export interface Item { m: string; x: number; z: number; s: number; rot: number; at: number; span: number; harm: number; tint: number; min: number; step?: string; y?: number }
export function plan(seed: number): Item[] {
  const r = rng(seed * 131 + 17), out: Item[] = [], solid: [number, number, number][] = [];
  const free = (x: number, z: number, R: number) => pondD(x, z) > R * 0.8 && solid.every(([a, b, q]) => Math.hypot(a - x, b - z) > (q + R) * 0.9);
  const put = (m: string, x: number, z: number, s: number, at: number, span: number, min = 0.5, step?: string, harm = r()) => { out.push({ m, x, z, s, rot: r() * 6.283, at, span, harm, tint: r(), min, step }); };
  /** n copies spread from h0 to h1. Early ones land near the middle, where they are seen. */
  const field = (ms: string[], n: number, h0: number, h1: number, o: { r0?: number; r1?: number; s: [number, number]; R: number; span: number; min?: number; back?: boolean; step?: string; first?: [number, number]; pow?: number; clump?: number }) => {
    let c: [number, number] | null = null;
    for (let i = 0; i < n; i++) for (let k = 0; k < 40; k++) {
      const t = i / Math.max(1, n - 1), rad = (o.r0 ?? 0.5) + ((o.r1 ?? RANGE) - (o.r0 ?? 0.5)) * Math.sqrt(t) * (0.55 + r() * 0.55), a = r() * 6.283; let x = Math.sin(a) * rad, z = Math.cos(a) * rad;
      if (i === 0 && o.first && k < 12) { x = o.first[0] + (r() - 0.5) * 0.5 * k * 0.3; z = o.first[1] + (r() - 0.5) * 0.5 * k * 0.3; }
      else if (o.clump && c && r() < o.clump) { x = c[0] + (r() - 0.5) * 1.5; z = c[1] + (r() - 0.5) * 1.5; }
      if (o.back && z > -0.4 && Math.abs(x) < 3.2 + z * 0.15) continue; if (!free(x, z, o.R)) continue;
      const s = o.s[0] + r() * (o.s[1] - o.s[0]); solid.push([x, z, o.R * 0.8]); c = [x, z]; put(ms[(r() * ms.length) | 0], x, z, s, i === 0 ? h0 : h0 + (h1 - h0) * t ** (o.pow ?? 1.4), o.span, o.min, o.step); break;
    }
  };
  // the barren land: there before the first minute
  put('dead', -1.9, -2.9, 1.05, -1, 1, 1, undefined, 0.02); solid.push([-1.9, -2.9, 0.5]); put('stump', 2.25, 0.1, 1.05, -1, 1, 1, undefined, 0.02); solid.push([2.25, 0.1, 0.5]);
  for (const [m, x, z, s] of [['rock0', -2.5, 3.1, 0.62], ['rock1', 2.7, -0.9, 0.5], ['rock2', 0.9, -5.4, 0.8], ['rock0', -3.6, -0.6, 0.7], ['rock2', 3.4, 4.4, 0.7]] as [string, number, number, number][]) { put(m, x, z, s, -1, 1, 1); solid.push([x, z, s * 0.6]); }
  for (let i = 0; i < 95; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 12; put('pebble', Math.sin(a) * q, Math.cos(a) * q, 0.6 + r() * 0.9, -1, 1, 1); }
  for (let i = 0; i < 12; i++) { const a = r() * 6.28, q = 1.5 + Math.sqrt(r()) * 8; put('twig', Math.sin(a) * q, Math.cos(a) * q, 0.6 + r() * 0.6, -1, 1, 1); }
  for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = 1 + Math.sqrt(r()) * 10; put('dryTuft', Math.sin(a) * q, Math.cos(a) * q, 0.7 + r() * 0.5, -1, 1, 1); }

  const at = (id: string) => STEPS.find((s) => s.id === id)!, h = (id: string) => at(id).h, f = (id: string) => at(id).at;
  // trees first, so smaller plants arrange themselves around them
  put('heart', f('heart')[0], f('heart')[1], 1.45, 1000, 60, 0.45, 'heart', 0.97); solid.push([0.4, -7, 1.7]);
  put('arch', f('arch')[0], f('arch')[1], 1.15, 460, 1, 1, 'arch', 0.9); out[out.length - 1].rot = 0.15; solid.push([-1.3, -5, 1.3]);
  field(['oak0', 'oak1'], 22, h('oak'), 900, { s: [0.95, 1.3], R: 1.25, span: 170, min: 0.3, back: true, step: 'oak', first: f('oak'), r0: 3.4, r1: 15 });
  field(['pine'], 26, h('pine'), 800, { s: [0.85, 1.35], R: 0.95, span: 140, min: 0.32, back: true, step: 'pine', first: f('pine'), r0: 5, r1: 16 });
  field(['cherry'], 5, h('cherry'), 420, { s: [0.95, 1.15], R: 1.15, span: 110, min: 0.35, back: true, step: 'cherry', first: f('cherry'), r0: 3, r1: 9 });
  field(['birch'], 14, h('birch'), 620, { s: [0.95, 1.25], R: 0.65, span: 90, min: 0.4, back: true, step: 'birch', first: f('birch'), r0: 3.6, r1: 12, clump: 0.6 });
  field(['maple'], 7, h('maple'), 700, { s: [1, 1.25], R: 1.2, span: 130, min: 0.35, back: true, step: 'maple', first: f('maple'), r0: 4, r1: 11 });
  field(['elder'], 5, h('elder'), 950, { s: [1.1, 1.35], R: 1.7, span: 120, min: 0.4, back: true, step: 'elder', first: f('elder'), r0: 5.5, r1: 11 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283 + 0.2, q = 10.5 + r(); put('cherry', Math.sin(a) * q, Math.cos(a) * q, 1.2, h('ring') + i * 8, 60, 0.45, 'ring'); }
  field(['sapling'], 15, h('sapling'), 330, { s: [0.9, 1.5], R: 0.5, span: 80, min: 0.35, step: 'sapling', first: f('sapling'), r0: 2.4, r1: 10, back: true });
  field(['rock0', 'rock1', 'rock2'], 26, h('rock'), 420, { s: [0.45, 1.05], R: 0.6, span: 1, min: 0.9, step: 'rock', first: f('rock'), r0: 1.8 });
  field(['shrub'], 34, h('shrub'), 640, { s: [0.7, 1.15], R: 0.5, span: 40, min: 0.35, step: 'shrub', first: f('shrub'), r0: 2 });
  field(['berry'], 14, h('berry'), 560, { s: [0.75, 1.1], R: 0.5, span: 40, min: 0.4, step: 'berry', first: f('berry'), r0: 2.2, r1: 11 });
  field(['log'], 7, h('log'), 500, { s: [0.8, 1.15], R: 0.6, span: 1, min: 0.9, step: 'log', first: f('log'), r0: 2.2, r1: 11 });
  for (let i = 0; i < 6; i++) put('lantern', -1.1 + (i % 2 ? 0.75 : -0.75) + (i >> 1) * -0.05, -2.2 - (i >> 1) * 1.15, 0.8, h('lantern') + i * 14, 1, 0.9, 'lantern');
  // low plants
  for (const [x, z] of [[0.35, 1.45], [0, 0.95], [-0.25, 1.35], [0.5, 0.9], [-0.1, 1.75]]) put('sprout', x, z, 1 + r() * 0.35, h('sprout') + r() * 0.15, 4, 0.6, 'sprout', 0.5);
  field(['sprout'], 44, 0.8, 22, { s: [0.8, 1.35], R: 0.12, span: 5, step: 'sprout', first: f('sprout'), r0: 0.3, r1: 6, pow: 1 });
  field(['herb0', 'herb1'], 80, h('herb'), 560, { s: [0.75, 1.25], R: 0.3, span: 14, step: 'herb', first: f('herb'), r0: 0.8, pow: 1.7 });
  field(['clover'], 62, h('clover'), 420, { s: [0.8, 1.3], R: 0.2, span: 10, step: 'clover', first: f('clover'), r0: 0.6, pow: 1.7, clump: 0.35 });
  field(['daisy'], 70, h('daisy'), 520, { s: [0.8, 1.25], R: 0.2, span: 8, step: 'daisy', first: f('daisy'), r0: 0.8, pow: 1.7, clump: 0.55 });
  field(['mushroom'], 26, h('mushroom'), 480, { s: [0.7, 1.15], R: 0.2, span: 8, step: 'mushroom', first: f('mushroom'), r0: 1.6, clump: 0.4 });
  field(['fern'], 42, h('fern'), 620, { s: [0.8, 1.25], R: 0.35, span: 18, step: 'fern', first: f('fern'), r0: 2 });
  field(['golden'], 46, h('golden'), 560, { s: [0.8, 1.2], R: 0.2, span: 9, step: 'golden', first: f('golden'), r0: 1, clump: 0.6 });
  field(['lavender'], 56, h('lavender'), 600, { s: [0.85, 1.2], R: 0.2, span: 10, step: 'lavender', first: f('lavender'), r0: 1.5, clump: 0.8 });
  field(['tulip'], 44, h('tulip'), 640, { s: [0.85, 1.2], R: 0.2, span: 10, step: 'tulip', first: f('tulip'), r0: 1.2, clump: 0.65 });
  field(['moonlily'], 34, h('moonlily'), 900, { s: [0.85, 1.25], R: 0.22, span: 12, step: 'moonlily', first: f('moonlily'), r0: 1.2, r1: 11, clump: 0.45 });
  // quiet filling-in, so late hours are never empty
  field(['herb0', 'herb1', 'clover', 'daisy', 'golden', 'fern', 'tulip', 'lavender'], 190, 380, 1010, { s: [0.75, 1.2], R: 0.15, span: 16, r0: 0.8, pow: 1 });
  field(['moonlily', 'golden', 'tulip', 'daisy'], 110, 1010, 2000, { s: [0.85, 1.25], R: 0.12, span: 16, r0: 0.6, pow: 1 });
  for (let i = 0; i < 26; i++) { const a = i * 2.4 + r(), q = POND[2] * (0.92 + r() * 0.22), x = POND[0] + Math.cos(a) * q, z = POND[1] + (Math.sin(a) * q) / 1.15; if (Math.sin(a) > 0.35 && i % 3) continue; put('reed', x, z, 0.65 + r() * 0.4, h('reed') + i * 6, 14, 0.45, 'reed'); }
  for (let i = 0; i < 6; i++) { const a = i * 2.1 + 0.6, q = POND[2] * (0.3 + r() * 0.3); put('lilypad', POND[0] + Math.cos(a) * q, POND[1] + Math.sin(a) * q * 0.8, 0.8 + r() * 0.4, h('reed') + i * 16, 10, 0.5, 'reed'); out[out.length - 1].y = WATER + 0.01; }
  return out;
}
/** Animals roam, so they are driven by the scene. */
export const FAUNA: { m: string; step: string; n: number; gap: number; s: number; kind: 'walk' | 'swim' | 'fly' | 'flutter'; speed: number }[] = [
  { m: 'fly0', step: 'fly', n: 3, gap: 25, s: 1, kind: 'flutter', speed: 0.5 }, { m: 'fly1', step: 'fly', n: 3, gap: 40, s: 1, kind: 'flutter', speed: 0.45 }, { m: 'fly2', step: 'fly', n: 3, gap: 55, s: 0.9, kind: 'flutter', speed: 0.55 },
  { m: 'rabbit', step: 'rabbit', n: 4, gap: 50, s: 0.8, kind: 'walk', speed: 0.5 }, { m: 'duck', step: 'duck', n: 3, gap: 30, s: 0.95, kind: 'swim', speed: 0.13 }, { m: 'bird', step: 'bird', n: 6, gap: 22, s: 1.15, kind: 'fly', speed: 1 },
  { m: 'deer', step: 'deer', n: 3, gap: 80, s: 0.85, kind: 'walk', speed: 0.26 }, { m: 'fox', step: 'fox', n: 1, gap: 1, s: 0.9, kind: 'walk', speed: 0.42 },
];

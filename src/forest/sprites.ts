import { RGB, Rng, Phase, Season, hex, mix, css, grade, rng, lerp, clamp } from './color';

/** Every plant is painted here from thousands of small leaf dabs, lit from the upper left. */
export type State = 'healthy' | 'withered' | 'dead';
export type Species = 'oak' | 'birch' | 'pine' | 'spruce' | 'cherry' | 'maple' | 'willow' | 'sapling';
export type Ground = 'fern' | 'bush' | 'daisy' | 'bluebell' | 'poppy' | 'heather' | 'iris' | 'grass' | 'mushroom' | 'rock' | 'reed' | 'berry' | 'log';
export interface Sprite { c: HTMLCanvasElement; ax: number; ay: number; h: number; w: number }
export interface Ctx2 { phase: Phase; season: Season }
type G = CanvasRenderingContext2D;

export function canvas(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}
interface Pal { deep: RGB; dark: RGB; mid: RGB; light: RGB; hi: RGB }
const pal = (a: string, b: string, c: string, d: string, e: string): Pal => ({ deep: hex(a), dark: hex(b), mid: hex(c), light: hex(d), hi: hex(e) });

const SUMMER: Record<Species, Pal> = {
  oak: pal('#12291a', '#23492a', '#417036', '#7da046', '#c3cf6c'),
  birch: pal('#1b3822', '#37602f', '#63893c', '#a3b84f', '#dfe07f'),
  pine: pal('#0e2721', '#1c4336', '#2f6448', '#5c8d58', '#a3bb77'),
  spruce: pal('#0a221f', '#153c34', '#255a49', '#4b8260', '#93b384'),
  cherry: pal('#5b2c40', '#96506a', '#cf839a', '#f0b4c0', '#ffe3e2'),
  maple: pal('#4a1c14', '#8a3219', '#c55a23', '#e8953a', '#fbcf74'),
  willow: pal('#1b3a24', '#386338', '#65904a', '#9dba62', '#d8e08f'),
  sapling: pal('#1d3d20', '#3b6a2e', '#69963c', '#a5c052', '#dbe584'),
};
const AUTUMN = pal('#3d2412', '#74461b', '#b07a28', '#dcab42', '#f6dd85');
const BROWN = pal('#1f1812', '#3a2c20', '#5d4a34', '#7d684a', '#9c8963');

function leaves(sp: Species, s: Season, st: State): Pal {
  if (st !== 'healthy') return BROWN;
  const p = SUMMER[sp];
  const to = (q: Pal, t: number): Pal => ({ deep: mix(p.deep, q.deep, t), dark: mix(p.dark, q.dark, t), mid: mix(p.mid, q.mid, t), light: mix(p.light, q.light, t), hi: mix(p.hi, q.hi, t) });
  if (s === 'autumn' && (sp === 'oak' || sp === 'birch')) return to(AUTUMN, sp === 'birch' ? 0.85 : 0.55);
  if (s === 'spring' && sp !== 'cherry' && sp !== 'maple') return to(SUMMER.sapling, 0.35);
  if (s === 'winter' && sp !== 'cherry' && sp !== 'maple') return { ...to(pal('#13292b', '#264744', '#4a6e60', '#8aa58d', '#dfe9dc'), 0.22), hi: mix(p.hi, hex('#e6efdf'), 0.5) };
  return p;
}

/** Batch many dabs of one colour into one path. */
function dabs(g: G, color: string, n: number, f: (i: number) => [number, number, number, number, number]) {
  g.fillStyle = color; g.beginPath();
  for (let i = 0; i < n; i++) {
    const [x, y, rx, ry, a] = f(i);
    g.moveTo(x + Math.cos(a) * rx, y + Math.sin(a) * rx);
    g.ellipse(x, y, rx, ry, a, 0, 6.2832);
  }
  g.fill();
}
type Blob = [number, number, number];
function foliage(g: G, blobs: Blob[], p: Pal, ph: Phase, r: Rng, leaf: number, density: number, box: [number, number, number, number]) {
  const list = blobs.slice().sort((a, b) => a[1] - b[1]);
  const [bx, by, bw, bh] = box;
  for (const [x, y, R] of list) {
    // whole-crown light: left/top blobs brighter than right/bottom ones
    const gl = clamp(1 - ((x - bx) / bw) * 0.55 - ((y - by) / bh) * 0.55 + (r() - 0.5) * 0.18);
    const layer = (c: RGB, lit: number, off: number, sc: number, k: number, size: number) => {
      const n = Math.max(3, ((R * sc) ** 2 / (leaf * leaf)) * k * density) | 0;
      const cx = x - 0.5 * off * R, cy = y - 0.86 * off * R;
      for (let v = 0; v < 2; v++) {
        const cc = mix(c, v ? p.deep : p.hi, 0.07 + r() * 0.05);
        dabs(g, css(grade(cc, lit, ph)), n >> 1, () => {
          const a = r() * 6.283, d = Math.sqrt(r()) * R * sc * (0.88 + r() * 0.24);
          const s = leaf * size * (0.65 + r() * 0.7);
          return [cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.86, s, s * 0.52, r() * 3.14];
        });
      }
    };
    layer(p.deep, 0.02, -0.12, 1.02, 1.5, 1.15);
    layer(mix(p.deep, p.dark, 0.45 + gl * 0.5), 0.15, 0.06, 0.94, 1.25, 1.05);
    layer(mix(p.dark, p.mid, 0.25 + gl * 0.75), 0.35 + gl * 0.2, 0.24, 0.76, 1.0, 1);
    layer(mix(p.mid, p.light, gl), 0.45 + gl * 0.4, 0.42, 0.55, 0.75 * (0.35 + gl), 0.92);
    layer(mix(p.light, p.hi, gl), 0.6 + gl * 0.4, 0.58, 0.36, 0.55 * gl, 0.8);
  }
}
const BARK: Record<string, [RGB, RGB, RGB]> = {
  brown: [hex('#1d150f'), hex('#4a3a2a'), hex('#8d7654')],
  red: [hex('#2a160e'), hex('#70442a'), hex('#b77a4a')],
  white: [hex('#4a4c48'), hex('#b3b2a4'), hex('#f1ecdc')],
  ash: [hex('#15120f'), hex('#3d3731'), hex('#7b7266')],
};
function limb(g: G, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, bend: number, b: [RGB, RGB, RGB], ph: Phase) {
  const nx = -(y1 - y0), ny = x1 - x0, L = Math.hypot(nx, ny) || 1;
  const mx = (x0 + x1) / 2 + (nx / L) * bend, my = (y0 + y1) / 2 + (ny / L) * bend;
  const pt = (t: number): [number, number] => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1];
  const n = Math.max(5, (L / 9) | 0);
  g.lineCap = 'round';
  for (const [c, lit, off, ws] of [[b[0], 0, 0, 1], [b[1], 0.4, -0.13, 0.72], [b[2], 0.85, -0.27, 0.26]] as [RGB, number, number, number][]) {
    g.strokeStyle = css(grade(c, lit, ph));
    for (let i = 0; i < n; i++) {
      const a = pt(i / n), q = pt((i + 1) / n), w = lerp(w0, w1, i / n);
      if (w * ws < 0.5) continue;
      g.lineWidth = w * ws; g.beginPath(); g.moveTo(a[0] + off * w, a[1]); g.lineTo(q[0] + off * w, q[1]); g.stroke();
    }
  }
}
function twigs(g: G, x: number, y: number, ang: number, len: number, w: number, d: number, r: Rng, b: [RGB, RGB, RGB], ph: Phase) {
  if (d <= 0 || len < 5) return;
  const x1 = x + Math.cos(ang) * len, y1 = y + Math.sin(ang) * len;
  limb(g, x, y, x1, y1, w, w * 0.62, (r() - 0.5) * len * 0.28, b, ph);
  const n = r() < 0.35 ? 3 : 2;
  for (let i = 0; i < n; i++) twigs(g, x1, y1, ang + (r() - 0.5) * 1.5, len * (0.58 + r() * 0.24), w * 0.6, d - 1, r, b, ph);
}
function barkTexture(g: G, x: number, y0: number, y1: number, w0: number, w1: number, r: Rng, kind: string, ph: Phase) {
  const n = 46;
  for (let i = 0; i < n; i++) {
    const t = r(), y = lerp(y0, y1, t), w = lerp(w0, w1, t) * 0.42;
    const X = x + (r() * 2 - 1) * w;
    if (kind === 'white') {
      g.fillStyle = css(grade(hex('#2b2a27'), 0.1, ph), 0.75);
      const l = 2 + r() * w * 0.9; g.fillRect(X - l / 2, y, l, 1 + r() * 2.2);
    } else {
      g.strokeStyle = css(grade(r() < 0.6 ? hex('#140e0a') : hex('#a58d68'), 0.3, ph), 0.35); g.lineWidth = 1 + r();
      g.beginPath(); g.moveTo(X, y); g.lineTo(X + (r() - 0.5) * 4, y - 8 - r() * 22); g.stroke();
    }
  }
}
const ROOT_Y = 628;
/** Soft airbrush over the finished sprite: warm light upper left, cool shade lower right, canopy shadow on the trunk. */
function volume(g: G, x: number, y: number, rx: number, ry: number, ph: Phase, k: number, trunkTop: number) {
  g.save(); g.globalCompositeOperation = 'source-atop';
  const W = g.canvas.width, H = g.canvas.height;
  let gr = g.createRadialGradient(x - rx * 0.45, y - ry * 0.55, rx * 0.15, x - rx * 0.1, y, Math.max(rx, ry) * 1.35);
  const sh = grade(hex('#0b1d24'), 0.2, ph);
  gr.addColorStop(0, css(sh, 0)); gr.addColorStop(0.5, css(sh, 0.1 * k)); gr.addColorStop(1, css(sh, 0.66 * k));
  g.fillStyle = gr; g.fillRect(0, 0, W, trunkTop + 40);
  gr = g.createLinearGradient(0, trunkTop - 20, 0, trunkTop + 150);
  gr.addColorStop(0, css(sh, 0)); gr.addColorStop(0.25, css(sh, 0.62 * k)); gr.addColorStop(1, css(sh, 0.12));
  g.fillStyle = gr; g.fillRect(0, trunkTop - 20, W, H);
  g.globalCompositeOperation = 'source-atop';
  gr = g.createRadialGradient(x - rx * 0.5, y - ry * 0.6, 4, x - rx * 0.45, y - ry * 0.5, rx * 0.95);
  gr.addColorStop(0, css(ph.glow, 0.3 * k)); gr.addColorStop(1, css(ph.glow, 0));
  g.fillStyle = gr; g.fillRect(0, 0, W, trunkTop + 20);
  g.restore();
}
function roots(g: G, x: number, w: number, b: [RGB, RGB, RGB], ph: Phase, r: Rng) {
  for (const s of [-1, 1, -0.45, 0.5]) limb(g, x + s * w * 0.16, ROOT_Y - 30, x + s * w * (0.85 + r() * 0.4), ROOT_Y + 3, w * 0.46, 2, s * 7, b, ph);
}

export function paintTree(sp: Species, seed: number, st: State, cx: Ctx2): Sprite {
  const W = 620, H = 640, X = W / 2;
  const [c, g] = canvas(W, H);
  const r = rng(seed * 7919 + sp.length * 131), ph = cx.phase;
  const p = leaves(sp, cx.season, st);
  const ash = st !== 'healthy';
  const full = st === 'healthy' ? 1 : st === 'withered' ? 0.42 : 0;
  const thin = (b: Blob[]) => b.filter(() => r() < full).map(([x, y, R]): Blob => [x, y + (ash ? 6 : 0), R * (ash ? 0.72 : 1)]);

  if (sp === 'spruce' || sp === 'pine') {
    const bark = ash ? BARK.ash : sp === 'pine' ? BARK.red : BARK.brown;
    const top = 22 + r() * 34, lean = (r() - 0.5) * 18;
    if (sp === 'spruce') {
      roots(g, X, 20, bark, ph, r);
      limb(g, X, ROOT_Y, X + lean, top + 14, 25, 2, 0, bark, ph);
      const n = 21, maxW = 148 + r() * 34;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.6) / n, y = lerp(top + 8, ROOT_Y - 78, t ** 0.94);
        const hw = maxW * t ** 0.86 * (0.84 + r() * 0.28) + 5, cxx = X + lean * (1 - t);
        const th = 26 + t * 30;
        if (st === 'dead' || (ash && r() > 0.55)) {
          for (const s of [-1, 1]) if (r() < 0.75) limb(g, cxx, y, cxx + s * hw * (0.3 + r() * 0.6), y + 10 + r() * 22, 4 + t * 4, 1, 5 * s, bark, ph);
          continue;
        }
        const k = (ash ? 0.5 : 1) * (hw / 5.2 + 18);
        const tier = (col: RGB, lit: number, n2: number, dy: number, span: number, shift: number, sz: number) => {
          dabs(g, css(grade(col, lit, ph)), n2 | 0, () => {
            const u = (r() * 2 - 1) * span + shift, au = Math.abs(u);
            const fringe = 0.72 + 0.28 * Math.abs(Math.sin(u * 9 + i * 2));
            const yy = y + au * au * th * 0.85 + r() * th * (1.15 - au * 0.5) * fringe + dy;
            const s = (5 + t * 5) * sz * (0.7 + r() * 0.6);
            return [cxx + u * hw, yy, s, s * 0.3, 1.57 - clamp(u * 2.2, -1, 1) * 0.75 + (r() - 0.5) * 1];
          });
        };
        tier(p.deep, 0, k * 3.2, 8, 1, 0, 1.25);
        tier(p.dark, 0.15, k * 2.6, 1, 0.98, -0.01, 1.1);
        tier(mix(p.dark, p.mid, 0.8), 0.4, k * 1.8, -5, 0.86, -0.1, 1);
        tier(p.light, 0.7, k * 0.75, -8, 0.6, -0.3, 0.85);
        tier(p.hi, 0.95, k * 0.26, -10, 0.42, -0.45, 0.72);
      }
    } else {
      const b = 24 + r() * 20;
      roots(g, X, 26, bark, ph, r);
      limb(g, X, ROOT_Y, X + lean * 2, 90, 30, 9, b * 0.6, bark, ph);
      barkTexture(g, X + 2, ROOT_Y, 260, 26, 16, r, 'red', ph);
      const blobs: Blob[] = [];
      for (let i = 0; i < 8; i++) {
        const t = i / 7, y = 78 + t * 250, s = i % 2 ? 1 : -1;
        const reach = (40 + Math.sin(t * 2.6) * 120) * (0.75 + r() * 0.4) * s;
        const ex = X + lean * 1.5 + reach, ey = y - 8 + r() * 14;
        limb(g, X + lean * 1.4, y + 36, ex, ey + 8, 10 - t * 2, 3, -s * 10, bark, ph);
        if (st === 'dead') { twigs(g, ex, ey + 8, s > 0 ? -0.5 : -2.6, 26, 3, 3, r, bark, ph); continue; }
        for (let j = 0; j < 4; j++) blobs.push([ex + (j - 1.5) * 34 * (0.8 + r() * 0.4) - s * 12, ey + r() * 12 - Math.abs(j - 1.5) * -6, 27 + r() * 14]);
      }
      if (st !== 'dead') foliage(g, thin([...blobs, [X + lean * 2, 60, 38], [X + lean * 2 + 26, 76, 30]]), p, ph, r, 5.2, 1.25, [X - 170, 40, 340, 330]);
    }
    if (sp === 'pine') volume(g, X, 200, 170, 170, ph, ash ? 0.5 : 0.9, 360); else volume(g, X - 20, 300, 130, 330, ph, ash ? 0.4 : 0.8, 600);
    return { c, ax: X, ay: ROOT_Y - 2, w: W, h: H };
  }

  const cfg = {
    oak: { cy: 232, rx: 226, ry: 178, n: 34, R: 68, tw: 46, leaf: 5, d: 1, bark: 'brown', fork: 430 },
    birch: { cy: 232, rx: 122, ry: 200, n: 30, R: 46, tw: 19, leaf: 3.8, d: 0.82, bark: 'white', fork: 400 },
    cherry: { cy: 262, rx: 222, ry: 146, n: 32, R: 58, tw: 34, leaf: 4.4, d: 0.95, bark: 'brown', fork: 450 },
    maple: { cy: 236, rx: 190, ry: 186, n: 34, R: 60, tw: 34, leaf: 4.8, d: 0.95, bark: 'brown', fork: 430 },
    willow: { cy: 190, rx: 204, ry: 120, n: 24, R: 60, tw: 42, leaf: 4.6, d: 0.9, bark: 'brown', fork: 380 },
    sapling: { cy: 340, rx: 120, ry: 250, n: 17, R: 46, tw: 13, leaf: 7.5, d: 0.6, bark: 'brown', fork: 540 },
  }[sp];
  const kind = cfg.bark, bark = ash && kind !== 'white' ? BARK.ash : BARK[kind];
  const lean = (r() - 0.5) * (sp === 'birch' ? 46 : 28), tx = X + lean;
  // crown: points in an ellipsoid, pushed toward the shell, flattened below
  const blobs: Blob[] = [];
  for (let i = 0; i < cfg.n; i++) {
    const a = i * 2.39996 + r() * 0.5, d = Math.sqrt((i + 0.4) / cfg.n) * (0.9 + r() * 0.16);
    const lump = 1 + 0.2 * Math.sin(a * 3 + seed) + 0.12 * Math.sin(a * 5 + seed * 2);
    const sx = Math.cos(a) * d * lump, sy = Math.sin(a) * d * lump;
    blobs.push([tx + sx * cfg.rx * 0.82, cfg.cy + sy * cfg.ry * (sy > 0 ? 0.68 : 0.84), cfg.R * (0.74 + r() * 0.5) * (1.08 - d * 0.28)]);
  }
  if (sp !== 'sapling') roots(g, X, cfg.tw, bark, ph, r);
  limb(g, X, ROOT_Y, tx * 0.6 + X * 0.4, cfg.fork, cfg.tw, cfg.tw * 0.72, lean * 0.3, bark, ph);
  const fx = tx * 0.6 + X * 0.4, limbs = blobs.filter((_, i) => i % (sp === 'sapling' ? 5 : 3) === 0);
  for (const [bx, by] of limbs) {
    const w = cfg.tw * (0.26 + r() * 0.26);
    limb(g, fx + (bx - fx) * 0.04, cfg.fork + 10, bx, by + 14, w, w * 0.24, (bx < fx ? 1 : -1) * (14 + r() * 24), bark, ph);
    if (ash) twigs(g, bx, by + 14, -1.57 + (bx - fx) / 260, 44 + r() * 14, w * 0.3, st === 'dead' ? 4 : 3, r, bark, ph);
  }
  barkTexture(g, (X + fx) / 2, ROOT_Y - 4, cfg.fork, cfg.tw, cfg.tw * 0.8, r, kind, ph);
  if (st !== 'dead') {
    foliage(g, thin(blobs), p, ph, r, cfg.leaf, cfg.d, [tx - cfg.rx, cfg.cy - cfg.ry, cfg.rx * 2, cfg.ry * 2]);
    if (sp === 'willow') {
      const N = ash ? 46 : 150;
      for (let i = 0; i < N; i++) {
        const u = r() * 2 - 1, x0 = tx + u * cfg.rx * 1.02, y0 = cfg.cy + 10 + (1 - u * u) * 30 - r() * 70;
        const len = (170 + r() * 150) * (0.72 + Math.abs(u) * 0.36), lit = clamp(0.55 - u * 0.4 + (r() - 0.5) * 0.5);
        const col = lit > 0.6 ? mix(p.light, p.hi, r() * 0.5) : lit > 0.35 ? p.mid : p.dark;
        dabs(g, css(grade(col, lit, ph), 0.92), (len / 7) | 0, (j) => {
          const t = j / (len / 7);
          return [x0 + u * 26 * t + Math.sin(t * 4 + i) * 4 + (j % 2 ? 2.6 : -2.6), y0 + t * len, 5.4 * (1 - t * 0.4), 1.9, 1.57 + (j % 2 ? -0.5 : 0.5)];
        });
      }
    }
  }
  if (sp === 'birch') { // a few bright leaves in front of the trunk keep it airy
    if (st === 'healthy') dabs(g, css(grade(p.light, 0.9, ph)), 90, () => [tx + (r() - 0.5) * 200, 200 + r() * 230, 4, 2.2, r() * 3]);
  }
  volume(g, tx, cfg.cy, cfg.rx, cfg.ry, ph, ash ? 0.45 : sp === 'willow' ? 0.55 : 1, sp === 'willow' ? 560 : cfg.cy + cfg.ry * 0.95);
  return { c, ax: X, ay: ROOT_Y - 2, w: W, h: H };
}

export function paintGround(kind: Ground, seed: number, st: State, cx: Ctx2): Sprite {
  const W = 260, H = 220, X = 130, Y = 208;
  const [c, g] = canvas(W, H);
  const r = rng(seed * 104729 + kind.length * 7 + kind.charCodeAt(0)), ph = cx.phase, ash = st !== 'healthy';
  const q = leaves('oak', cx.season, st), fresh = leaves('sapling', cx.season, st);
  const col = (cc: RGB, lit: number, a = 1) => css(grade(ash ? mix(cc, hex('#5a4c3a'), 0.75) : cc, lit, ph), a);
  const blade = (x: number, y: number, h: number, lean: number, w: number, color: string) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(x - w / 2, y);
    g.quadraticCurveTo(x + lean * 0.25 - w / 2, y - h * 0.6, x + lean, y - h);
    g.quadraticCurveTo(x + lean * 0.25 + w / 2, y - h * 0.55, x + w / 2, y); g.fill();
  };
  const tuft = (n: number, sp: number, h: number, w = 4.4) => {
    for (let i = 0; i < n; i++) {
      const t = i / n, x = X + (r() + r() - 1) * sp, lit = t * 0.8 + r() * 0.2;
      blade(x, Y + r() * 5, h * (0.5 + r() * 0.6) * (ash ? 0.6 : 1), (x - X) * 0.35 + (r() - 0.5) * 34, w, col(mix(mix(fresh.deep, fresh.mid, t), fresh.light, t * t * r()), lit));
    }
  };
  const stemFlower = (x: number, h: number, lean: number, head: (x: number, y: number) => void) => {
    g.strokeStyle = col(fresh.mid, 0.5); g.lineWidth = 2; g.beginPath(); g.moveTo(x, Y); g.quadraticCurveTo(x + lean * 0.2, Y - h * 0.6, x + lean, Y - h); g.stroke();
    if (!ash) head(x + lean, Y - h);
  };
  switch (kind) {
    case 'grass': tuft(46, 64, 92); break;
    case 'reed':
      tuft(30, 44, 168, 5);
      for (let i = 0; i < 6; i++) stemFlower(X + (r() - 0.5) * 70, 130 + r() * 55, (r() - 0.5) * 24, (x, y) => { g.strokeStyle = col(hex('#5b3a20'), 0.5); g.lineCap = 'round'; g.lineWidth = 8; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 26); g.stroke(); g.strokeStyle = col(hex('#a8764a'), 0.9); g.lineWidth = 2; g.beginPath(); g.moveTo(x - 2, y + 2); g.lineTo(x - 2, y + 22); g.stroke(); });
      break;
    case 'fern':
      for (let i = 0; i < 13; i++) {
        const a = -1.57 + ((i / 12) * 2 - 1) * 1.25 + (r() - 0.5) * 0.15, L = (95 + r() * 40) * (ash ? 0.7 : 1), lit = clamp(0.75 - i / 18 + r() * 0.2);
        const c1 = lit > 0.55 ? mix(fresh.mid, fresh.light, r() * 0.8) : mix(fresh.dark, fresh.mid, r());
        for (let j = 2; j < 30; j++) {
          const t = j / 30, droop = t * t * 46, x = X + Math.cos(a) * L * t, y = Y - 4 + Math.sin(a) * L * t + droop * Math.abs(Math.cos(a));
          const s = 19 * Math.sin(Math.min(1, t * 1.5 + 0.12) * 2.6) * (1 - t * 0.55) + 2, da = a + t * Math.cos(a) * 0.9;
          for (const sd of [-1, 1]) dabs(g, col(c1, lit - (sd > 0 ? 0.2 : 0)), 1, () => [x + Math.cos(da + sd * 1.15) * s * 0.5, y + Math.sin(da + sd * 1.15) * s * 0.5, s * 0.55, 1.7, da + sd * 1.0]);
        }
      }
      break;
    case 'bush': case 'berry': {
      const bl: Blob[] = [];
      for (let i = 0; i < 15; i++) { const u = r() * 2 - 1; bl.push([X + u * 84, Y - 30 - (1 - u * u) * 66 * r(), 24 + r() * 17]); }
      if (st === 'dead') { for (let i = 0; i < 6; i++) twigs(g, X + (r() - 0.5) * 50, Y, -1.57 + (r() - 0.5) * 1.4, 34, 4, 3, r, BARK.ash, ph); break; }
      foliage(g, ash ? bl.filter(() => r() < 0.6) : bl, q, ph, r, 4.6, 1, [X - 110, Y - 130, 220, 130]);
      if (kind === 'berry' && !ash) for (let i = 0; i < 34; i++) { const b = bl[(r() * bl.length) | 0], x = b[0] + (r() - 0.6) * b[2] * 1.3, y = b[1] + (r() - 0.6) * b[2] * 1.2; g.fillStyle = col(hex('#8e1f22'), 0.4); g.beginPath(); g.arc(x, y, 3.8, 0, 7); g.fill(); g.fillStyle = col(hex('#f0705a'), 1); g.beginPath(); g.arc(x - 1.2, y - 1.2, 1.4, 0, 7); g.fill(); }
      break;
    }
    case 'daisy': case 'poppy':
      tuft(26, 70, 62);
      for (let i = 0; i < 15; i++) stemFlower(X + (r() - 0.5) * 160, 46 + r() * 72, (r() - 0.5) * 30, (x, y) => {
        const R = 8 + r() * 5, tilt = 0.5 + r() * 0.35;
        if (kind === 'daisy') {
          for (let k = 0; k < 11; k++) { const a = (k / 11) * 6.283; dabs(g, col(hex(k % 2 ? '#fdfaf0' : '#dfe3d6'), 0.95), 1, () => [x + Math.cos(a) * R * 0.75, y + Math.sin(a) * R * 0.75 * tilt, R * 0.55, R * 0.2, Math.atan2(Math.sin(a) * tilt, Math.cos(a))]); }
          g.fillStyle = col(hex('#e7aa2c'), 1); g.beginPath(); g.ellipse(x, y, R * 0.36, R * 0.3, 0, 0, 7); g.fill();
        } else {
          for (const [cc, dx, dy, s, l] of [['#7c1a16', 0, 2, 1.1, 0.2], ['#c8361f', -2, 0, 1, 0.7], ['#f1683a', -3, -2.5, 0.62, 1]] as [string, number, number, number, number][]) { g.fillStyle = col(hex(cc), l); g.beginPath(); g.ellipse(x + dx, y + dy, R * s, R * s * (tilt + 0.1), -0.2, 0, 7); g.fill(); }
          g.fillStyle = col(hex('#21120f'), 0.2); g.beginPath(); g.arc(x, y + 1, R * 0.2, 0, 7); g.fill();
        }
      });
      break;
    case 'bluebell': case 'heather': case 'iris': {
      tuft(22, 62, 70);
      const C = { bluebell: ['#33408f', '#6274cf', '#aab9f2'], heather: ['#6b2f67', '#a5599b', '#e0a3cf'], iris: ['#3c2c7c', '#7558bd', '#c8aeea'] }[kind].map(hex);
      for (let i = 0; i < 15; i++) stemFlower(X + (r() - 0.5) * 150, 70 + r() * 70, (r() - 0.5) * 36, (x, y) => {
        const n = kind === 'iris' ? 5 : 11;
        for (let k = 0; k < n; k++) { const s = kind === 'iris' ? 9 : 5.4, sd = k % 2 ? 1 : -1, yy = y + (kind === 'iris' ? Math.sin(k * 2.4) * 7 : k * 5); const cc = C[r() < 0.35 ? 2 : r() < 0.6 ? 1 : 0]; dabs(g, col(cc, 0.75), 1, () => [x + sd * (kind === 'iris' ? Math.cos(k * 2.4) * 8 : 2 + k * 0.45), yy, s, s * 0.6, sd * 0.7]); }
      });
      break;
    }
    case 'mushroom':
      tuft(12, 40, 34);
      for (let i = 0; i < 5; i++) {
        const x = X + (i - 2) * 24 + r() * 10, h = 24 + r() * 34, R = 13 + r() * 11, y = Y - h;
        limb(g, x, Y, x, y, R * 0.62, R * 0.46, 2, [hex('#7c705c'), hex('#cfc3a6'), hex('#f6efd9')], ph);
        const gr = g.createRadialGradient(x - R * 0.4, y - R * 0.5, 1, x, y, R * 1.25); gr.addColorStop(0, col(hex('#f0a860'), 1)); gr.addColorStop(0.5, col(hex('#b4552a'), 0.6)); gr.addColorStop(1, col(hex('#4d1d12'), 0.2));
        g.fillStyle = gr; g.beginPath(); g.moveTo(x - R, y + 3); g.quadraticCurveTo(x - R, y - R, x, y - R); g.quadraticCurveTo(x + R, y - R, x + R, y + 3); g.quadraticCurveTo(x, y + 9, x - R, y + 3); g.fill();
        for (let k = 0; k < 4; k++) { g.fillStyle = col(hex('#fbe9cd'), 0.9, 0.85); g.beginPath(); g.ellipse(x + (r() - 0.6) * R, y - r() * R * 0.7, 1.8, 1.3, 0, 0, 7); g.fill(); }
      }
      break;
    case 'rock': {
      for (let k = 0; k < 2 + (r() * 2 | 0); k++) {
        const w = 62 - k * 18 + r() * 20, h = 46 - k * 10 + r() * 18, x = X + (k ? (k % 2 ? 58 : -56) : 0), pts: [number, number][] = [];
        for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 + i / 10); pts.push([x + Math.cos(a) * w * (0.9 + r() * 0.16), Y + Math.sin(a) * h * (0.84 + r() * 0.24)]); }
        g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath();
        const gr = g.createLinearGradient(x - w, Y - h, x + w * 0.7, Y); gr.addColorStop(0, col(hex('#c2c1b0'), 1)); gr.addColorStop(0.45, col(hex('#7d7f77'), 0.5)); gr.addColorStop(1, col(hex('#343a3a'), 0.1));
        g.fillStyle = gr; g.fill(); g.save(); g.clip();
        for (let i = 0; i < 90; i++) { g.fillStyle = col(r() < 0.5 ? hex('#e8e4d0') : hex('#252a2b'), 0.5, 0.13); g.beginPath(); g.ellipse(x + (r() * 2 - 1) * w, Y - r() * h, 3 + r() * 11, 1 + r() * 3, -0.5, 0, 7); g.fill(); }
        dabs(g, col(q.mid, 0.6), 130, () => { const u = r() * 2 - 1; return [x + u * w, Y - Math.sqrt(1 - u * u) * h + r() * r() * 22, 4, 2.4, r() * 3]; });
        dabs(g, col(q.light, 0.95), 70, () => { const u = r() * 1.4 - 1; return [x + u * w, Y - Math.sqrt(Math.max(0, 1 - u * u)) * h + r() * r() * 11, 3, 1.8, r() * 3]; });
        g.restore();
      }
      break;
    }
    case 'log':
      limb(g, 28, Y - 16, 222, Y - 24, 36, 30, 4, BARK.brown, ph);
      g.fillStyle = col(hex('#c7a877'), 0.7); g.beginPath(); g.ellipse(224, Y - 24, 9, 15, 0, 0, 7); g.fill();
      g.strokeStyle = col(hex('#7a5a38'), 0.4); g.lineWidth = 1.4; for (const s of [0.7, 0.4]) { g.beginPath(); g.ellipse(224, Y - 24, 9 * s, 15 * s, 0, 0, 7); g.stroke(); }
      dabs(g, col(q.mid, 0.6), 240, () => [34 + r() * 170, Y - 36 + r() * r() * 22, 5, 2.8, r() * 3]);
      dabs(g, col(q.light, 1), 110, () => [34 + r() * 150, Y - 38 + r() * r() * 9, 4, 2.2, r() * 3]);
      break;
  }
  if (kind !== 'log') { // feather the foot so it sits in the grass
    g.globalCompositeOperation = 'destination-out'; const e = g.createLinearGradient(0, Y - 16, 0, Y + 7); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = e; g.fillRect(0, Y - 16, W, 40);
  }
  return { c, ax: X, ay: Y, w: W, h: H };
}

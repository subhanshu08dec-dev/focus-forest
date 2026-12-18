import { RGB, Phase, Season, hex, mix, css, grade, rng, clamp } from './color';
import { canvas, paintTree, Sprite } from './sprites';
import { riverX, riverW, scaleAt } from './layout';

type G = CanvasRenderingContext2D;
const ridge = (seed: number, rough: number) => {
  const r = rng(seed), a = Array.from({ length: 7 }, () => [r() * 6.28, 0.7 + r() * 0.6]);
  return (x: number) => { let v = 0, amp = 1, f = 1.1; for (const [p, k] of a) { v += Math.sin(x * f * k + p) * amp; amp *= rough; f *= 2.07; } return v / 2; };
};

export function paintSky(w: number, h: number, hy: number, p: Phase): HTMLCanvasElement {
  const [c, g] = canvas(w, h);
  const s = g.createLinearGradient(0, 0, 0, hy * 1.04);
  for (const [t, col] of p.sky) s.addColorStop(t, css(col));
  g.fillStyle = s; g.fillRect(0, 0, w, h);
  const r = rng(91), U = Math.min(w / 0.72, h * 0.95), ox = w / 2 + p.orb.x * Math.min(w, U * 0.9), oy = hy - p.orb.y * U;
  if (p.night > 0.3) {
    for (let i = 0; i < 260; i++) {
      const y = r() * hy * 0.9, a = (0.25 + r() * 0.75) * p.night * (1 - y / hy * 0.7), R = r() < 0.06 ? 1.5 : 0.45 + r() * 0.5;
      g.fillStyle = css(r() < 0.3 ? [255, 232, 205] : [222, 238, 246], a); g.beginPath(); g.arc(r() * w, y, R, 0, 7); g.fill();
    }
    for (let i = 0; i < 70; i++) { // soft band of sky dust
      const t = r(), x = t * w * 1.2 - w * 0.1, y = hy * (0.62 - t * 0.5) + (r() - 0.5) * hy * 0.2, R = U * (0.05 + r() * 0.09);
      const q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, css([128, 170, 190], 0.035 * p.night)); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
    }
  }
  for (const [R, a] of [[U * 0.95, 0.34], [U * 0.4, 0.4], [U * 0.14, 0.5]]) {
    const q = g.createRadialGradient(ox, oy, 0, ox, oy, R); q.addColorStop(0, css(p.glow, a * (p.night === 1 ? 0.5 : 1))); q.addColorStop(1, css(p.glow, 0)); g.fillStyle = q; g.fillRect(0, 0, w, h);
  }
  const R = p.orb.r * U;
  if (p.name === 'day') { /* high sun: glow only */ } else if (p.night < 1) { const q = g.createRadialGradient(ox, oy, R * 0.5, ox, oy, R * 1.5); q.addColorStop(0, css(p.orb.color)); q.addColorStop(0.35, css(p.orb.color, 0.75)); q.addColorStop(1, css(p.glow, 0)); g.fillStyle = q; g.fillRect(ox - R * 2, oy - R * 2, R * 4, R * 4); }
  else { g.fillStyle = css(p.orb.color); g.beginPath(); g.arc(ox, oy, R, 0, 7); g.fill(); }
  if (p.night === 1) { g.save(); g.clip(); for (const [x, y, q] of [[-0.3, -0.2, 0.3], [0.25, 0.15, 0.22], [-0.05, 0.45, 0.2], [0.35, -0.4, 0.14]]) { g.fillStyle = css([150, 172, 172], 0.28); g.beginPath(); g.arc(ox + x * R, oy + y * R, q * R, 0, 7); g.fill(); } g.restore(); }
  return c;
}

export function paintCloud(seed: number, p: Phase): HTMLCanvasElement {
  const [c, g] = canvas(420, 170), r = rng(seed);
  const base = mix(p.sky[1][1], p.sky[2][1], 0.5), top = mix(p.sky[3][1], p.glow, 0.4), shade = mix(p.sky[0][1], base, 0.5);
  const n = 46;
  for (const [col, dy, a, k] of [[shade, 14, 0.3, 1], [base, 2, 0.34, 0.95], [top, -12, 0.38, 0.72]] as [RGB, number, number, number][]) for (let i = 0; i < n; i++) {
    const u = (i / n) * 2 - 1 + (r() - 0.5) * 0.1, env = Math.sqrt(Math.max(0, 1 - u * u)) * (0.65 + 0.35 * Math.sin(u * 5 + seed)), R = (14 + env * 34 * r()) * k;
    const x = 210 + u * 165 - (dy < 0 ? 7 : 0), y = 108 - r() * env * 52 + dy, q = g.createRadialGradient(x, y, 0, x, y, R);
    q.addColorStop(0, css(col, a)); q.addColorStop(0.55, css(col, a * 0.5)); q.addColorStop(1, css(col, 0)); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
  }
  return c;
}

/** Mountains. Canvas covers `w` px with the horizon at its bottom edge. */
export function paintMountains(w: number, h: number, U: number, p: Phase, season: Season): HTMLCanvasElement {
  const [c, g] = canvas(w, h), r = rng(55);
  const layers: [number, number, number, number][] = [[0.36, 0.11, 0.74, 3], [0.25, 0.085, 0.55, 8], [0.15, 0.05, 0.36, 21]];
  layers.forEach(([lift, amp, haze, seed], li) => {
    const f = ridge(seed, 0.5), Y = (x: number) => h - (lift + f((x / U) * 2.6 + seed) * amp) * U;
    const rock = li === 2 ? hex('#3b5d49') : li === 1 ? hex('#4b6670') : hex('#66808c');
    const shade = mix(grade(rock, 0.2, p), p.haze, haze), lit = mix(grade(mix(rock, [255, 255, 240], 0.25), 0.9, p), p.haze, haze * 0.86);
    g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 2) g.lineTo(x, Y(x)); g.lineTo(w, h); g.closePath();
    const q = g.createLinearGradient(0, h - (lift + amp) * U, 0, h); q.addColorStop(0, css(shade)); q.addColorStop(1, css(mix(shade, p.haze, 0.72))); g.fillStyle = q; g.fill();
    g.save(); g.clip();
    for (let i = 0; i < w * 2.6; i++) {
      const x = r() * w, y0 = Y(x), slope = (Y(x + 5) - Y(x - 5)) / 10, t = r() * r(), len = (0.008 + r() * 0.034) * U * (1 - li * 0.2);
      const isLit = slope < 0.02, y = y0 + t * lift * U * 0.75, dir = (isLit ? -0.55 : 0.6) + (r() - 0.5) * 0.4;
      const snow = season === 'winter' || li === 0 ? clamp(1 - t * 3.4) * (li === 2 ? 0 : 1) : 0;
      const col = isLit ? mix(lit, mix(grade([250, 250, 246], 0.9, p), p.haze, haze * 0.5), snow) : mix(shade, p.haze, 0.12);
      g.strokeStyle = css(col, (isLit ? 0.2 : 0.15) * (1 - t * 0.9)); g.lineWidth = 1 + r() * U * 0.0045;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + dir * len * 0.55, y + len); g.stroke();
    }
    g.restore();
    const m = g.createLinearGradient(0, h - lift * U * 0.75, 0, h); m.addColorStop(0, css(p.haze, 0)); m.addColorStop(1, css(p.haze, 0.66)); g.fillStyle = m; g.fillRect(0, 0, w, h);
  });
  return c;
}

/** Distant woodland standing on a low rise, hazed row by row. */
export function paintFarWood(w: number, h: number, U: number, p: Phase, season: Season, dead: number): HTMLCanvasElement {
  const [c, g] = canvas(w, h), r = rng(77), cx = { phase: p, season };
  const st = dead > 0.75 ? 'dead' : dead > 0.35 ? 'withered' : 'healthy';
  const small = (s: Sprite) => { const [k, q] = canvas(155, 160); q.drawImage(s.c, 0, 0, 155, 160); return k; };
  const set = [small(paintTree('spruce', 2, st, cx)), small(paintTree('oak', 4, st, cx)), small(paintTree('spruce', 5, st, cx)), small(paintTree('pine', 3, st, cx))];
  [[0.075, 0.1, 0.62, 5], [0.04, 0.135, 0.42, 9], [0.004, 0.17, 0.24, 14]].forEach(([lift, size, haze, seed]) => {
    const f = ridge(seed, 0.45), Y = (x: number) => h - (lift + f((x / U) * 2) * 0.018) * U;
    const [k, q] = canvas(w, h), step = size * U * 0.17;
    for (let x = -20; x < w + 20; x += step * (0.6 + r() * 0.8)) {
      const s = size * U * (0.62 + r() * 0.6), i = r() < 0.7 ? (r() < 0.5 ? 0 : 2) : r() < 0.6 ? 1 : 3;
      q.drawImage(set[i], x - s * 0.48, Y(x) - s * 0.97 + r() * 3, s * 0.97, s);
    }
    q.fillStyle = css(grade(hex('#2c4a2e'), 0.35, p)); q.beginPath(); q.moveTo(0, h); for (let x = 0; x <= w; x += 6) q.lineTo(x, Y(x) - 1); q.lineTo(w, h); q.fill();
    q.globalCompositeOperation = 'source-atop'; q.fillStyle = css(p.haze, haze); q.fillRect(0, 0, w, h);
    const m = q.createLinearGradient(0, h - (lift + size * 0.8) * U, 0, h); m.addColorStop(0, css(p.haze, 0)); m.addColorStop(1, css(p.haze, 0.55)); q.fillStyle = m; q.fillRect(0, 0, w, h);
    g.drawImage(k, 0, 0);
  });
  return c;
}

export const GR = 2.1, GD = 1.75, GK = 620, GH = 0.55; // ground half-width, depth, px per unit, depth height
export type Soil = 'bare' | 'lush' | 'ashen';
export function paintSoil(kind: Soil, p: Phase, season: Season): HTMLCanvasElement {
  const W = GR * 2 * GK, H = GD * GH * GK;
  const [c, g] = canvas(W, H), r = rng(kind === 'lush' ? 12 : 34);
  const C = {
    lush: season === 'autumn' ? ['#2c3a1b', '#55602a', '#8d8a3a', '#d3b85a'] : season === 'winter' ? ['#1c3a25', '#42683a', '#779b55', '#cbdba0'] : ['#1d3a1c', '#3f672b', '#739a3b', '#c0cf62'],
    bare: ['#28291b', '#4c4c2d', '#77754a', '#a9a268'],
    ashen: ['#191512', '#37302a', '#574c41', '#7b6c5a'],
  }[kind].map(hex);
  const noise = (x: number, y: number) => (Math.sin(x * 2.1 + Math.sin(y * 1.7) * 1.8) + Math.sin(y * 2.9 + x * 0.8 + 2) + Math.sin(x * 4.7 - y * 3.1) * 0.5) / 2.5;
  const at = (gx: number, gy: number) => { const d = gy / (GH * GK), s = scaleAt(d), sx = gx / GK - GR; return { d, s, sx, n: noise((sx / s) * 2.6, 2.2 / s) }; };
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, css(mix(grade(C[2], 0.6, p), p.haze, 0.42))); base.addColorStop(0.18, css(mix(grade(C[1], 0.55, p), p.haze, 0.14))); base.addColorStop(0.55, css(grade(C[1], 0.35, p))); base.addColorStop(1, css(grade(C[0], 0.15, p)));
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { // rolling light and shade
    const gy = (r() ** 1.4) * H, gx = r() * W, { d, s, n } = at(gx, gy), R = (30 + r() * 90) * s, lit = n > 0.1;
    g.save(); g.translate(gx, gy); g.scale(1, 0.26); const q = g.createRadialGradient(0, 0, 0, 0, 0, R);
    const col = mix(lit ? grade(C[3], 0.85, p) : grade(C[0], 0.1, p), p.haze, clamp(0.35 - d)); q.addColorStop(0, css(col, 0.2)); q.addColorStop(1, css(col, 0)); g.fillStyle = q; g.fillRect(-R, -R, R * 2, R * 2); g.restore();
  }
  const rows = 120, per = kind === 'bare' ? 190 : kind === 'ashen' ? 110 : 330;
  for (let row = 0; row < rows; row++) {
    const buckets: [string, number[]][] = [];
    for (let b = 0; b < 5; b++) {
      const lit = b / 4, cc = b < 2 ? mix(C[0], C[1], b) : b < 4 ? mix(C[1], C[2], (b - 1) / 2) : C[3], d = (row / rows) ** 1.35 * GD;
      buckets.push([css(mix(grade(cc, lit * 0.95, p), p.haze, clamp(0.4 - d * 1.5)), kind === 'bare' ? 0.65 : 0.85), []]);
    }
    for (let i = 0; i < per; i++) {
      const gy = (((row + r()) / rows) ** 1.35) * H, gx = r() * W, { s, n } = at(gx, gy);
      const b = clamp(Math.round(1.7 + n * 1.9 + (r() - 0.5) * 2), 0, 4), hgt = (kind === 'lush' ? 21 : 9) * s * (0.5 + r()) + 1;
      buckets[b][1].push(gx, gy, (r() - 0.5) * hgt * 0.7, hgt, s);
    }
    for (const [col, a] of buckets) {
      g.strokeStyle = col; g.lineWidth = Math.max(0.8, 2.5 * scaleAt((row / rows) ** 1.35 * GD)); g.beginPath();
      for (let i = 0; i < a.length; i += 5) { g.moveTo(a[i], a[i + 1]); g.quadraticCurveTo(a[i] + a[i + 2] * 0.2, a[i + 1] - a[i + 3] * 0.6, a[i] + a[i + 2], a[i + 1] - a[i + 3]); } g.stroke();
    }
  }
  // stream bed: wet earth and pebbles
  const bank = (k: number) => { g.beginPath(); for (let i = 0; i <= 40; i++) { const d = (i / 40) * GD; g.lineTo((riverX(d) - riverW(d) * k + GR) * GK + Math.sin(i * 2.3) * 3 * scaleAt(d), d * GH * GK); } for (let i = 40; i >= 0; i--) { const d = (i / 40) * GD; g.lineTo((riverX(d) + riverW(d) * k + GR) * GK + Math.sin(i * 1.9) * 3 * scaleAt(d), d * GH * GK); } g.closePath(); };
  for (const [k, cc, a] of [[1.28, '#2b2a1c', 0.4], [1.14, '#3d3627', 0.75], [1, '#5a5240', 0.95]] as [number, string, number][]) { bank(k); g.fillStyle = css(mix(grade(hex(cc), 0.45, p), p.haze, 0.12), a); g.fill(); }
  for (let i = 0; i < 1500; i++) {
    const d = r() * GD, s = scaleAt(d), u = r() * 2 - 1, x = (riverX(d) + u * riverW(d) * 1.12 + GR) * GK, y = d * GH * GK, R = (1.5 + r() * 5.5) * s, cc = hex(['#8c8674', '#6d6a5e', '#a79d84', '#4c4b45'][(r() * 4) | 0]);
    g.fillStyle = css(grade(hex('#1c1a15'), 0, p), 0.5); g.beginPath(); g.ellipse(x + R * 0.3, y + R * 0.35, R, R * 0.55, 0, 0, 7); g.fill();
    g.fillStyle = css(mix(grade(cc, 0.6 + r() * 0.4, p), p.haze, clamp(0.3 - d))); g.beginPath(); g.ellipse(x, y, R, R * 0.55, 0, 0, 7); g.fill();
  }
  // fade the top edge into the far wood
  g.globalCompositeOperation = 'destination-out'; const e = g.createLinearGradient(0, 0, 0, 10); e.addColorStop(0, 'rgba(0,0,0,1)'); e.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = e; g.fillRect(0, 0, W, 10);
  return c;
}


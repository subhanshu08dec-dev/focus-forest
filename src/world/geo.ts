import { rng, Rng } from './rand';
/** Mesh building blocks. Vertex layout: position 3, normal 3, colour 3, extra 4 (sway or limb weight, limb phase, glow, leaf id). */
export type V3 = [number, number, number];
export const VF = 13;
export const hex = (h: string): V3 => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export interface Ext { w?: number; ph?: number; g?: number; leaf?: number }

export class Geo {
  v: number[] = []; i: number[] = [];
  vert(p: V3, n: V3, c: V3, e: Ext = {}) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], e.w ?? 0, e.ph ?? 0, e.g ?? 0, e.leaf ?? 0); return this.v.length / VF - 1; }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); }
  add(o: Geo, at: V3 = [0, 0, 0], s = 1, yaw = 0) {
    const b = this.v.length / VF, c = Math.cos(yaw), q = Math.sin(yaw);
    for (let k = 0; k < o.v.length; k += VF) { const r = o.v.slice(k, k + VF); const x = r[0] * s, z = r[2] * s, nx = r[3], nz = r[5]; r[0] = x * c + z * q + at[0]; r[1] = r[1] * s + at[1]; r[2] = -x * q + z * c + at[2]; r[3] = nx * c + nz * q; r[5] = -nx * q + nz * c; this.v.push(...r); }
    for (const k of o.i) this.i.push(k + b); return this;
  }
  /** Arching leaf or blade. Wide leaves fold along the midrib. */
  leaf(o: { at: V3; yaw: number; pitch: number; len: number; wid: number; bend?: number; fold?: number; a: V3; b: V3; seg?: number; sway?: number; id?: number; out?: V3; tip?: number; glow?: number }) {
    const seg = o.seg ?? 4, sy = Math.sin(o.yaw), cy = Math.cos(o.yaw), side: V3 = [cy, 0, -sy], rows: [number, number, number][] = []; let p: V3 = [...o.at], pit = o.pitch; const st = o.len / seg;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, wd = o.wid * (seg === 1 ? (k ? 0.1 : 1) : Math.sin(Math.min(1, t * 0.86 + (o.tip ?? 0.16)) * Math.PI) ** 0.8) * 0.5, dir: V3 = [sy * Math.cos(pit), Math.sin(pit), cy * Math.cos(pit)], up = norm(cross(dir, side)), col = mix3(o.a, o.b, t), f = o.fold ?? 0.3;
      const e: Ext = { w: (o.sway ?? 0.5) * t * t + (o.sway ?? 0.5) * 0.05, leaf: o.id ?? 0, g: o.glow ?? 0 }, N = (s: number): V3 => o.out ? norm(add(o.out, up, 0.25)) : norm(add(up, side, -s * f * 1.4));
      if (k === seg) { const q = this.vert(p, N(0), col, e); rows.push([q, q, q]); }
      else rows.push([this.vert(add(add(p, side, -wd), up, wd * f), N(-1), mix3(col, [0, 0, 0], 0.06), e), this.vert(p, N(0), mix3(col, [1, 1, 0.7], 0.1), e), this.vert(add(add(p, side, wd), up, wd * f), N(1), col, e)]);
      p = add(p, dir, st); pit -= (o.bend ?? 0.8) / seg;
    }
    for (let k = 0; k < seg; k++) { const [a, b, c] = rows[k], [d, e, f] = rows[k + 1]; this.tri(a, b, e); if (d !== e) this.tri(a, e, d); this.tri(b, c, f); if (e !== f) this.tri(b, f, e); }
    return p;
  }
  blade(x: number, z: number, yaw: number, len: number, w: number, bend: number, a: V3, b: V3) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), n: V3 = norm([sy * 0.35, 1, cy * 0.35]), r: number[] = [];
    for (const [t, k] of [[0, 1], [0.55, 0.72]]) for (const s of [-1, 1]) r.push(this.vert([x + cy * w * k * s + sy * bend * len * t * t, len * t, z - sy * w * k * s + cy * bend * len * t * t], n, mix3(a, b, t), { w: t * t }));
    const tip = this.vert([x + sy * bend * len, len * (1 - bend * 0.25), z + cy * bend * len], n, b, { w: 1 }); this.tri(r[0], r[1], r[3]); this.tri(r[0], r[3], r[2]); this.tri(r[2], r[3], tip);
  }
  tube(pts: V3[], rad: number[], col: V3[], sides = 7, e: Ext = {}, cap = true) {
    const rings: number[][] = []; let ref: V3 = [0, 0, 1];
    pts.forEach((p, k) => {
      const d = norm(add(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)], -1)); if (Math.abs(d[2]) > 0.92) ref = [1, 0, 0]; const u = norm(cross(d, ref)), v = cross(d, u), ring: number[] = [];
      for (let s = 0; s < sides; s++) { const a = (s / sides) * Math.PI * 2, n: V3 = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a)); ring.push(this.vert(add(p, n, rad[k]), n, col[Math.min(k, col.length - 1)], { ...e, w: (e.w ?? 0) * (k / (pts.length - 1)) })); } rings.push(ring);
    });
    for (let k = 0; k + 1 < rings.length; k++) for (let s = 0; s < sides; s++) { const q = (s + 1) % sides, [a, b, c, d] = [rings[k][s], rings[k][q], rings[k + 1][q], rings[k + 1][s]]; this.tri(a, b, c); this.tri(a, c, d); }
    if (cap) { const k = pts.length - 1, d = norm(add(pts[k], pts[k - 1], -1)), m = this.vert(pts[k], d, col[Math.min(k, col.length - 1)], e), ring = rings[k].map((q) => { const o = q * VF; return this.vert([this.v[o], this.v[o + 1], this.v[o + 2]], d, [this.v[o + 6], this.v[o + 7], this.v[o + 8]], e); }); ring.forEach((q, s) => this.tri(m, q, ring[(s + 1) % sides])); }
    return this;
  }
  ball(c: V3, r: number | V3, col: V3, e: Ext = {}, col2?: V3, n = 8) {
    const R = typeof r === 'number' ? [r, r, r] : r, rows: number[][] = [], m = Math.round(n * 1.5);
    for (let a = 0; a <= n; a++) { const row: number[] = [], th = (a / n) * Math.PI; for (let b = 0; b <= m; b++) { const ph = (b / m) * Math.PI * 2, d: V3 = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; row.push(this.vert([c[0] + d[0] * R[0], c[1] + d[1] * R[1], c[2] + d[2] * R[2]], norm([d[0] / R[0], d[1] / R[1], d[2] / R[2]]), col2 ? mix3(col2, col, d[1] * 0.5 + 0.5) : col, e)); } rows.push(row); }
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) { this.tri(rows[a][b], rows[a][b + 1], rows[a + 1][b + 1]); this.tri(rows[a][b], rows[a + 1][b + 1], rows[a + 1][b]); } return this;
  }
  spike(at: V3, dir: V3, len: number, r: number, a: V3, b: V3, e: Ext = {}) { const d = norm(dir); return this.tube([at, add(at, d, len * 0.5), add(at, d, len)], [r, r * 0.55, 0.002], [a, mix3(a, b, 0.3), b], 5, e, false); }
  data() { return { v: new Float32Array(this.v), i: new Uint32Array(this.i) }; }
}

/** Soft sculpting: blended capsules and ellipsoids turned into one smooth skin. */
export interface Part { a: V3; b?: V3; r: number; r2?: number; s?: V3; c: V3; w?: number; ph?: number; g?: number; k?: number }
export function sculpt(parts: Part[], cell: number, blend = 0.07, bump?: (x: number, y: number, z: number, d: number) => number): Geo {
  const lo: V3 = [9, 9, 9], hi: V3 = [-9, -9, -9];
  for (const p of parts) for (const q of [p.a, p.b ?? p.a]) for (let k = 0; k < 3; k++) { const R = (p.s ? p.s[k] : Math.max(p.r, p.r2 ?? p.r)) + cell * 2.5 + (bump ? 0.06 : 0); lo[k] = Math.min(lo[k], q[k] - R); hi[k] = Math.max(hi[k], q[k] + R); }
  const one = (p: Part, x: number, y: number, z: number) => {
    if (p.s) { const dx = (x - p.a[0]) / p.s[0], dy = (y - p.a[1]) / p.s[1], dz = (z - p.a[2]) / p.s[2], k0 = Math.hypot(dx, dy, dz), k1 = Math.hypot(dx / p.s[0], dy / p.s[1], dz / p.s[2]); return k1 < 1e-6 ? -Math.min(...p.s) : (k0 * (k0 - 1)) / k1; }
    const b = p.b ?? p.a, ex = b[0] - p.a[0], ey = b[1] - p.a[1], ez = b[2] - p.a[2], L = ex * ex + ey * ey + ez * ez, t = L ? Math.max(0, Math.min(1, ((x - p.a[0]) * ex + (y - p.a[1]) * ey + (z - p.a[2]) * ez) / L)) : 0;
    return Math.hypot(x - p.a[0] - ex * t, y - p.a[1] - ey * t, z - p.a[2] - ez * t) - (p.r + ((p.r2 ?? p.r) - p.r) * t);
  };
  const f = (x: number, y: number, z: number) => { let d = 9; for (const p of parts) { const q = one(p, x, y, z), k = p.k ?? blend, h = Math.max(k - Math.abs(d - q), 0) / k; d = Math.min(d, q) - h * h * k * 0.25; } return bump ? d + bump(x, y, z, d) : d; };
  const n = lo.map((l, k) => Math.ceil((hi[k] - l) / cell) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const G = new Geo(), id = new Int32Array(F.length).fill(-1), C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const v = C.map((c) => F[at(i + c[0], j + c[1], k + c[2])]); let m = 0; for (const q of v) if (q < 0) m++; if (!m || m === 8) continue;
    const s: V3 = [0, 0, 0]; let c = 0; for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); for (let q = 0; q < 3; q++) s[q] += C[a][q] + (C[b][q] - C[a][q]) * t; c++; }
    const p: V3 = [lo[0] + (i + s[0] / c) * cell, lo[1] + (j + s[1] / c) * cell, lo[2] + (k + s[2] / c) * cell], h = cell * 0.6, N = norm([f(p[0] + h, p[1], p[2]) - f(p[0] - h, p[1], p[2]), f(p[0], p[1] + h, p[2]) - f(p[0], p[1] - h, p[2]), f(p[0], p[1], p[2] + h) - f(p[0], p[1], p[2] - h)]);
    let W = 0, w = 0, g = 0; const col: V3 = [0, 0, 0]; let bd = 9, ph = 0; for (const q of parts) { const d = one(q, ...p), e = Math.exp(-Math.max(d, -0.02) * 42); W += e; w += e * (q.w ? q.w * Math.max(0, q.b ? ((p[0] - q.a[0]) * (q.b[0] - q.a[0]) + (p[1] - q.a[1]) * (q.b[1] - q.a[1]) + (p[2] - q.a[2]) * (q.b[2] - q.a[2])) / ((q.b[0] - q.a[0]) ** 2 + (q.b[1] - q.a[1]) ** 2 + (q.b[2] - q.a[2]) ** 2 || 1) : 1) : 0); g += e * (q.g ?? 0); for (let z = 0; z < 3; z++) col[z] += q.c[z] * e; if (d < bd && q.w) { bd = d; ph = q.ph ?? 0; } }
    id[at(i, j, k)] = G.vert(p, N, [col[0] / W, col[1] / W, col[2] / W], { w: w / W, ph, g: g / W });
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) { G.tri(a, c, b); G.tri(a, d, c); } else { G.tri(a, b, c); G.tri(a, c, d); } };
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
    const o = F[at(i, j, k)] < 0;
    if (o !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !o);
    if (o !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !o);
    if (o !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !o);
  }
  return G;
}
/** Leafy crown: many small leaves on a few rounded masses, shaded as volumes. */
export function crown(G: Geo, blobs: [V3, number][], n: number, size: number, pal: V3[], r: Rng, sway = 0.25, inner = true) {
  const tot = blobs.reduce((a, b) => a + b[1] ** 2, 0), lo = Math.min(...blobs.map((b) => b[0][1] - b[1])), hi = Math.max(...blobs.map((b) => b[0][1] + b[1]));
  for (const [c, R] of blobs) {
    if (inner) G.ball(c, R * 0.86, mix3(pal[1], pal[2], 0.35), { w: sway * 0.3, leaf: 0.5 }, mix3(pal[0], [0, 0, 0], 0.2), 8);
    const m = Math.round((n * R * R) / tot);
    for (let i = 0; i < m; i++) {
      const y = 1 - (2 * (i + 0.5)) / m, a = i * 2.39996 + r() * 0.6, q = Math.sqrt(1 - y * y), d: V3 = [Math.cos(a) * q, y, Math.sin(a) * q]; if (y < -0.75 && r() < 0.6) continue;
      const p = add(c, d, R * (0.86 + r() * 0.16)), h = (p[1] - lo) / (hi - lo), t = Math.min(0.999, Math.max(0, h * 0.75 + y * 0.18 + (r() - 0.35) * 0.4)) * (pal.length - 1), k = Math.floor(t), col = mix3(pal[k], pal[Math.min(pal.length - 1, k + 1)], t - k);
      G.leaf({ at: p, yaw: Math.atan2(d[0], d[2]) + (r() - 0.5) * 1.5, pitch: -0.35 + y * 0.75 + (r() - 0.5) * 0.7, len: size * (0.8 + r() * 0.6), wid: size * 0.78, bend: 0.8, a: mix3(col, pal[0], 0.28), b: col, seg: 2, sway, id: 0.04 + r() * 0.94, out: d, tip: 0.22 });
    }
  }
}
export { rng };

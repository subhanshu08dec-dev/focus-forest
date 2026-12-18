import { Geo, V3, VF, norm } from './geo';
import { grassClump, MODELS } from './models';
import { clamp, lerp, noise, rng, smooth } from './rand';
import { FAUNA, grassHour, height, Item, plan, POND, RANGE, Step, STEPS, WATER } from './journey';
import { Light, lightAt } from './light';
import * as S from './shaders';
import { keep, kept, Raw } from './cache';

export interface WorldState { seed: number; hours: number; health: number; menace: number; tier: number; hour?: number }
export interface View { x: number; z: number; dist: number; yaw: number; lift: number }
type M4 = Float32Array;
const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const look = (e: V3, f: V3, up: V3): [M4, V3, V3, V3] => { const z = norm([e[0] - f[0], e[1] - f[1], e[2] - f[2]]), x = norm([up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]]), y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], d = (a: V3) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]); return [new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]), x, y, z]; };
const persp = (f: number, a: number, n: number, q: number, lift: number): M4 => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, -lift, (q + n) / (n - q), -1, 0, 0, (2 * q * n) / (n - q), 0]); };
const ortho = (r: number, n: number, f: number): M4 => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);

interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
interface Mesh { have?: number; all?: Float32Array; vao: WebGLVertexArrayObject; ib: WebGLBuffer; n: number; inst: number; cap: number; data: Float32Array; mode: number; kind: number }
interface Foe { m: 'hog' | 'beetle' | 'crow' | 'golem'; a: number; end: number; seed: number; need: number; tier: number; flee: number; x: number; z: number; rot: number; s: number; shown: boolean }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; max: number; r: number; c: V3; add: boolean }
/** Picture quality steps. A phone settles on the first one it can draw smoothly, and remembers it. */
const LEVELS = [{ q: 2, aa: 4, sh: 2, d: 1 }, { q: 1.7, aa: 4, sh: 3, d: 0.9 }, { q: 1.45, aa: 4, sh: 3, d: 0.75 }, { q: 1.25, aa: 2, sh: 4, d: 0.6 }, { q: 1, aa: 2, sh: 5, d: 0.45 }, { q: 0.8, aa: 2, sh: 8, d: 0.3 }];
const FOV = 0.52, ATTR = ['aP', 'aN', 'aC', 'aE', 'iA', 'iB', 'iC'], SM = 2048;

export class World {
  private g: WebGL2RenderingContext; private W = 1; private H = 1; private level = 0; private avg = 16; private settle = 0; private busy = 0; private glide = { x: 0, y: 0 }; private touch() { this.busy = performance.now(); this.kick(); }
  private P: Record<string, Prog> = {}; private meshes = new Map<string, Mesh>(); private items: Item[] = []; private byModel = new Map<string, Item[]>();
  private cur: WorldState; private goal: WorldState; private view: View = { x: 0, z: 0, dist: 21, yaw: 0.35, lift: 0 }; private to: View = { ...this.view };
  private chunks: { x: number; z: number; from: number; at: number[] }[] = []; private grass: Mesh[] = []; private land!: { vao: WebGLVertexArrayObject; n: number }; private lake!: { vao: WebGLVertexArrayObject; n: number };
  private tx!: WebGLTexture; private sh!: { f: WebGLFramebuffer; t: WebGLTexture }; private rt: { aa: number; w: number; h: number; ms: WebGLFramebuffer; a: WebGLFramebuffer; at: WebGLTexture; b: [WebGLFramebuffer, WebGLTexture][]; bw: number; bh: number; free: () => void } | null = null;
  private dots!: { vao: WebGLVertexArrayObject; b: WebGLBuffer; d: Float32Array }; private quad!: WebGLVertexArrayObject;
  private foes: Foe[] = []; private bits: Bit[] = []; private presence = 0; private wave = -1; private poke = [0, 0, 0, 0]; private t = 0; private frame = 0; private raf = 0; private last = 0; private running = false; private started = false; private need: string[] = [];
  private cam = { e: [0, 0, 0] as V3, r: [1, 0, 0] as V3, u: [0, 1, 0] as V3, f: [0, 0, 1] as V3, vp: new Float32Array(16) as M4 };
  reduced = false; calm = false; onReady?: () => void;

  static supported() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } }
  constructor(private cv: HTMLCanvasElement, s: WorldState) {
    const g = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!g) throw new Error('webgl2'); this.g = g; this.cur = { ...s }; this.goal = { ...s };
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); }); cv.addEventListener('webglcontextrestored', () => { this.meshes.clear(); this.grass = []; this.rt = null; this.init(); this.replant(); this.fit(); this.start(); });
    try { this.level = Math.max(0, Math.min(LEVELS.length - 1, Number(localStorage.getItem('focus-forest.gfx')) || 0)); } catch { /* start at the best */ }
    this.init(); this.replant();
    const r = rng(77), foe = (m: Foe['m'], need: number, tier: number, s0: number, end: number) => this.foes.push({ m, a: (this.foes.length * 0.618 % 1) * 2.5 - 1.25 + (r() - 0.5) * 0.2, end, seed: r() * 9, need, tier, flee: 0, x: 0, z: -9, rot: 0, s: s0, shown: false });
    for (let i = 0; i < 4; i++) foe('hog', i < 2 ? 0 : i * 0.16, 0, 0.82 + r() * 0.2, [0.9, 2.6, 3.8, 1.8][i]); for (let i = 0; i < 6; i++) foe('beetle', i < 2 ? 0 : i * 0.11, 0, 0.7 + r() * 0.3, [1.6, 0.4, 3.1, 2.2, 1, 3.6][i]); for (let i = 0; i < 3; i++) foe('crow', 0.12 + i * 0.16, 0, 1.15, 2); foe('golem', 0.5, 1, 1, 3); foe('golem', 0.82, 2, 0.85, 3.4);
    this.foes[this.foes.length - 2].a = -0.35; this.foes[this.foes.length - 1].a = 0.75;
  }
  /* ---------- setup ---------- */
  private prog(v: string, f: string): Prog { const g = this.g, p = g.createProgram()!; for (const [t, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]] as [number, string][]) { const sh = g.createShader(t)!; g.shaderSource(sh, s); g.compileShader(sh); if (!g.getShaderParameter(sh, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(sh) ?? 'shader'); g.attachShader(p, sh); } ATTR.forEach((a, i) => g.bindAttribLocation(p, i, a)); g.bindAttribLocation(p, 2, 'aU'); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw new Error(g.getProgramInfoLog(p) ?? 'link'); const u: Prog['u'] = {}; for (let i = 0; i < g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i++) { const n = g.getActiveUniform(p, i)!.name; u[n] = g.getUniformLocation(p, n); } return { p, u }; }
  private init() {
    const g = this.g; this.P = { obj: this.prog(S.objV, S.objF), sh: this.prog(S.shV, S.shF), land: this.prog(S.landV, S.landF), water: this.prog(S.waterV, S.waterF), dot: this.prog(S.dotV, S.dotF), blur: this.prog(S.quadV, S.blurF), post: this.prog(S.quadV, S.postF) };
    this.quad = g.createVertexArray()!;
    // shadow map
    const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.DEPTH_COMPONENT24, SM, SM, 0, g.DEPTH_COMPONENT, g.UNSIGNED_INT, null); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE], [g.TEXTURE_COMPARE_FUNC, g.LEQUAL]]) g.texParameteri(g.TEXTURE_2D, k, v);
    const f = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, t, 0); g.drawBuffers([g.NONE]); g.readBuffer(g.NONE); this.sh = { f, t };
    // tiling detail: soft lumps, grain, cracks
    const N = 256, px = new Uint8Array(N * N * 4), r = rng(5), cell = 12, pt = Array.from({ length: cell * cell }, () => [r(), r()]), lat = (n: number, sd: number) => { const q = rng(sd), a = Array.from({ length: n * n }, () => q()); return (x: number, y: number) => { x *= n; y *= n; const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j), A = (p: number, w: number) => a[(p % n) + (w % n) * n]; return lerp(lerp(A(i, j), A(i + 1, j), u), lerp(A(i, j + 1), A(i + 1, j + 1), u), v); }; }, l = [6, 13, 27, 55, 110].map((n, i) => lat(n, i + 3));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, wx = u * cell + l[1](u, v) * 0.5, wy = v * cell + l[1](v, u) * 0.5; let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = Math.floor(wx) + i, cy = Math.floor(wy) + j, q = pt[((cx + cell) % cell) + ((cy + cell) % cell) * cell], d = Math.hypot(cx + q[0] - wx, cy + q[1] - wy); if (d < a) { b = a; a = d; } else if (d < b) b = d; } const o = (x + y * N) * 4; px[o] = 255 * (l[0](u, v) * 0.45 + l[1](u, v) * 0.28 + l[2](u, v) * 0.17 + l[3](u, v) * 0.1); px[o + 1] = 255 * (l[2](u, v) * 0.35 + l[3](u, v) * 0.35 + l[4](u, v) * 0.3); px[o + 2] = 255 * clamp((b - a) * 1.2); px[o + 3] = 255; }
    this.tx = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, this.tx); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, px); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    // particles
    const vao = g.createVertexArray()!; g.bindVertexArray(vao); const qb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, qb); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); const b = g.createBuffer()!, d = new Float32Array(400 * 8); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, d, g.DYNAMIC_DRAW); for (const k of [1, 2]) { g.enableVertexAttribArray(k); g.vertexAttribPointer(k, 4, g.FLOAT, false, 32, (k - 1) * 16); g.vertexAttribDivisor(k, 1); } this.dots = { vao, b, d };
    g.enable(g.DEPTH_TEST); g.bindVertexArray(null);
  }
  private flat(v: Float32Array, i: Uint32Array, parts: [number, number][]) { const g = this.g, vao = g.createVertexArray()!, st = parts.reduce((a, b) => a + b[1], 0) * 4; g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW); let o = 0; for (const [loc, n] of parts) { g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, n, g.FLOAT, false, st, o); o += n * 4; } g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, i, g.STATIC_DRAW); g.bindVertexArray(null); return { vao, n: i.length }; }
  private mesh(geo: Geo | Raw, cap: number, mode: number, kind = 0): Mesh {
    const g = this.g, { v, i } = geo instanceof Geo ? geo.data() : geo, vao = g.createVertexArray()!; g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW); let o = 0; [3, 3, 3, 4].forEach((n, k) => { g.enableVertexAttribArray(k); g.vertexAttribPointer(k, n, g.FLOAT, false, VF * 4, o); o += n * 4; });
    const ib = g.createBuffer()!; g.bindBuffer(g.ARRAY_BUFFER, ib); g.bufferData(g.ARRAY_BUFFER, cap * 48, g.DYNAMIC_DRAW); for (const k of [4, 5, 6]) { g.enableVertexAttribArray(k); g.vertexAttribPointer(k, 4, g.FLOAT, false, 48, (k - 4) * 16); g.vertexAttribDivisor(k, 1); }
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, i, g.STATIC_DRAW); g.bindVertexArray(null); return { vao, ib, n: i.length, inst: 0, cap, data: new Float32Array(cap * 12), mode, kind };
  }
  private upload(m: Mesh) { const g = this.g; g.bindBuffer(g.ARRAY_BUFFER, m.ib); g.bufferSubData(g.ARRAY_BUFFER, 0, m.data.subarray(0, m.inst * 12)); }
  private replant() {
    const seed = this.goal.seed, g = this.g; this.items = plan(seed); this.byModel.clear(); for (const i of this.items) { const l = this.byModel.get(i.m); if (l) l.push(i); else this.byModel.set(i.m, [i]); } for (const l of this.byModel.values()) l.sort((a, b) => a.at - b.at);
    for (const k of this.byModel.keys()) this.meshes.delete(k);
    const E = 24, n = 150, v = new Float32Array((n + 1) ** 2 * 8), ix = new Uint32Array(n * n * 6); let o = 0, q = 0; // denser in the middle
    const X = (i: number) => { const u = (i / n) * 2 - 1; return u * (0.62 + 0.38 * u * u) * E; };
    const hs = new Float32Array((n + 1) ** 2), at0 = (i: number, j: number) => hs[clamp(j, 0, n) * (n + 1) + clamp(i, 0, n)]; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) hs[j * (n + 1) + i] = height(X(i), X(j));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = X(i), z = X(j), i0 = Math.max(0, i - 1), i1 = Math.min(n, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n, j + 1), N = norm([-(at0(i1, j) - at0(i0, j)) / (X(i1) - X(i0)), 1, -(at0(i, j1) - at0(i, j0)) / (X(j1) - X(j0))]); v.set([x, at0(i, j), z, ...N, Math.min(1600, grassHour(x, z, seed)), smooth(1 - (Math.hypot(x - POND[0], z - POND[1]) - POND[2] * 0.8) / 0.9)], o); o += 8; if (i < n && j < n) { const a = j * (n + 1) + i; ix.set([a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2], q); q += 6; } }
    this.land = this.flat(v, ix, [[0, 3], [1, 3], [2, 2]]);
    const wv: number[] = [], wi: number[] = [], m = 40; for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const x = POND[0] + (i / m - 0.5) * 6, z = POND[1] + (j / m - 0.5) * 6; wv.push(x, 0, z, Math.hypot(x - POND[0], z - POND[1]) > 2.9 ? 9 : height(x, z)); if (i < m && j < m) { const a = j * (m + 1) + i; wi.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2); } } this.lake = this.flat(new Float32Array(wv), new Uint32Array(wi), [[0, 3], [2, 1]]);
    // grass, in tiles so that only what is in view is drawn
    const r = rng(seed + 99), T = 3, tiles = new Map<string, number[][]>(); for (let i = 0; i < 12500; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 17, x = Math.sin(a) * d, z = Math.cos(a) * d, h = grassHour(x, z, seed) * (0.85 + r() * 0.5) + r() * 3; if (h > 1300) continue; const k = `${Math.floor(x / T)},${Math.floor(z / T)}`, l = tiles.get(k) ?? []; l.push([x, height(x, z) - 0.01, z, (0.62 + r() * 0.6) * (0.8 + noise(x * 0.8, z * 0.8) * 0.6), r() * 6.283, r(), h, 6 + h * 0.25, r(), r(), 0, 0.35]); tiles.set(k, l); }
    const geo = [grassClump(1)]; this.grass = geo.map((q2) => this.mesh(q2, 12500, 0)); const gm = this.grass[0]; let at = 0; this.chunks = []; for (const [k, l] of tiles) { const [cx, cz] = k.split(',').map(Number); l.sort((a, b) => a[6] - b[6]); this.chunks.push({ x: (cx + 0.5) * T, z: (cz + 0.5) * T, from: at, at: l.map((e) => e[6]) }); for (const e of l) { gm.data.set(e, at * 12); at++; } } gm.inst = at; this.upload(gm); g.bindVertexArray(null); this.plant();
  }
  /** Put every plant that has been earned into its buffer. Meshes are sculpted the first time they are needed. */
  private plant() {
    const H = Math.max(this.goal.hours, this.cur.hours) + 0.5; this.need = [];
    for (const [k, l] of this.byModel) { let n = 0; while (n < l.length && l[n].at <= H) n++; if (!n) continue; const m = this.meshes.get(k); if (!m) { this.need.push(k); continue; } if (m.have === n) continue; m.have = n; m.all ??= new Float32Array(m.cap * 12); for (let i = 0; i < n; i++) { const q = l[i]; m.all.set([q.x, (q.y ?? height(q.x, q.z)) - (q.m.startsWith('rock') ? 0.06 * q.s : 0.015), q.z, q.s, q.rot, (q.tint * 7.3) % 1, q.at, q.span, q.harm, q.tint, 0, q.min], i * 12); } this.seen = ''; }
    const want = FAUNA.filter((f) => H >= STEPS.find((s) => s.id === f.step)!.h).map((f) => f.m); if (this.goal.menace > 0) want.push('hog', 'beetle', 'crow', 'golem'); for (const k of want) if (!this.meshes.has(k)) this.need.push(k);
  }
  private seen = '';
  /** Only plants in view are sent to the graphics chip. Redone when the camera has moved a little. */
  private cull() {
    const v = this.view, key = [v.x * 2, v.z * 2, v.dist, v.yaw * 12, v.lift * 10].map(Math.round).join(); if (key === this.seen) return; this.seen = key; const M = this.cam.vp, ax = Math.max(1, this.H / this.W);
    for (const m of this.meshes.values()) { if (!m.all) continue; let n = 0; const A = m.all; for (let o = 0; o < m.have! * 12; o += 12) { const x = A[o], z = A[o + 2], w = M[3] * x + M[11] * z + M[15], pad = (1.4 + A[o + 3] * 2.1) * 3.9 / Math.max(2, w); if (w < 0.5 || Math.abs((M[0] * x + M[8] * z + M[12]) / w) > 1 + pad * ax || Math.abs((M[1] * x + M[9] * z + M[13]) / w) > 1 + pad * 1.2) continue; m.data.set(A.subarray(o, o + 12), n * 12); n++; } m.inst = n; if (n) this.upload(m); }
  }
  private build(k: string) { const l = this.byModel.get(k), fly = ['bird', 'crow', 'fly0', 'fly1', 'fly2'].includes(k), beast = ['rabbit', 'deer', 'fox', 'duck', 'hog', 'beetle', 'golem'].includes(k); let raw = kept.get(k); if (!raw) { raw = MODELS[k]().data(); kept.set(k, raw); keep(k, raw); } this.meshes.set(k, this.mesh(raw, l ? l.length : 12, fly ? 3 : beast ? 2 : 1, k.startsWith('rock') || k === 'arch' || k === 'pebble' ? 1 : 0)); }

  /* ---------- control ---------- */
  set(s: WorldState, instant = false) {
    const replant = s.seed !== this.goal.seed, jump = instant || replant || Math.abs(s.hours - this.goal.hours) > 30, heal = s.health - this.goal.health, changed = s.hours !== this.goal.hours || replant || (s.menace > 0) !== (this.goal.menace > 0);
    this.goal = { ...s }; if (jump) { this.cur.hours = s.hours; this.cur.health = s.health; } this.cur.seed = s.seed; this.cur.tier = s.tier; if (replant) this.replant(); else if (changed) this.plant(); if (!jump && heal > 0.015) this.burst(40); this.kick();
  }
  camera(v: Partial<View>, instant = false) { Object.assign(this.to, v); if (instant) this.view = { ...this.to }; this.touch(); }
  get at() { return this.to; }
  pan(dx: number, dy: number) { const k = (2 * Math.tan(FOV / 2) * this.view.dist) / this.H, c = Math.cos(this.view.yaw), s = Math.sin(this.view.yaw), X = -dx * k, Z = (-dy * k) / Math.sin(this.pitch()); const x = this.to.x + X * c + Z * s, z = this.to.z - X * s + Z * c, l = Math.hypot(x, z), R = 11, f = l > R ? R / l : 1; this.to.x = x * f; this.to.z = z * f; this.view.x = lerp(this.view.x, this.to.x, 0.7); this.view.z = lerp(this.view.z, this.to.z, 0.7); this.touch(); }
  zoom(f: number) { this.to.dist = clamp(this.to.dist * f, 7.5, 40); this.touch(); }
  turn(a: number) { this.to.yaw += a; this.touch(); }
  victory() { this.wave = 0; for (const f of this.foes) f.flee = 12; this.burst(80); this.kick(); }
  burst(n: number) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * this.view.dist * 0.24, x = this.view.x + Math.sin(a) * d, z = this.view.z + Math.cos(a) * d * 1.4; this.bits.push({ x, y: height(x, z) + 0.1, z, vx: 0, vy: 0.5 + Math.random() * 0.9, vz: 0, t: -Math.random() * 1.2, max: 1.6 + Math.random() * 1.5, r: 0.05 + Math.random() * 0.07, c: Math.random() < 0.6 ? [1, 0.82, 0.4] : [0.75, 1, 0.5], add: true }); } }
  private ground(px: number, py: number): [number, number] { const { e, r, u, f } = this.cam, t = Math.tan(FOV / 2), nx = ((px / this.W) * 2 - 1) * t * (this.W / this.H), ny = (1 - (py / this.H) * 2 - this.view.lift) * t, d: V3 = [0, 1, 2].map((k) => r[k] * nx + u[k] * ny - f[k]) as V3, k = e[1] / Math.max(0.05, -d[1]); return [e[0] + d[0] * k, e[2] + d[2] * k]; }
  /** Scares invaders near the finger, or names what was touched. */
  tap(px: number, py: number): { scared: number; step?: Step } {
    const [x, z] = this.ground(px, py); let scared = 0; if (this.presence > 0.2) for (const f of this.foes) if (f.shown && f.flee <= 0 && Math.hypot(f.x - x, f.z - z) < 1.1 + (f.m === 'golem' ? 0.9 : 0)) { f.flee = f.m === 'golem' ? 4 : 7; scared++; }
    this.poke = [x, z, 0, 1]; for (let i = 0; i < (scared ? 16 : 5); i++) this.bits.push({ x: x + (Math.random() - 0.5) * 0.5, y: height(x, z) + 0.15, z: z + (Math.random() - 0.5) * 0.5, vx: (Math.random() - 0.5) * 1.6, vy: 0.6 + Math.random(), vz: (Math.random() - 0.5) * 1.6, t: 0, max: 0.8, r: 0.05, c: [1, 0.85, 0.45], add: true });
    let best: Item | null = null, bd = 0.75; for (const i of this.items) if (i.step && i.at <= this.cur.hours) { const d = Math.hypot(i.x - x, i.z - z) - (/oak|pine|cherry|maple|elder|heart|birch/.test(i.m) ? 0.4 : 0); if (d < bd) { bd = d; best = i; } } this.kick(); let step = best?.step; if (!step && this.cur.hours >= 100 && Math.hypot(x - POND[0], z - POND[1]) < 1.7) step = 'pond'; return { scared, step: STEPS.find((s) => s.id === step) };
  }
  resize(w: number, h: number) { if (w < 2 || h < 2) return; this.W = w; this.H = h; this.fit(); this.kick(); }
  private fit() { const d = Math.min(window.devicePixelRatio || 1, LEVELS[this.level].q) * (this.W * this.H > 9e5 ? 0.8 : 1), w = Math.max(2, Math.round(this.W * d)), h = Math.max(2, Math.round(this.H * d)); if (this.cv.width === w && this.cv.height === h && this.rt && this.rt.aa === LEVELS[this.level].aa) return; this.cv.width = w; this.cv.height = h; this.targets(w, h); }
  private targets(w: number, h: number) {
    const g = this.g; this.rt?.free(); const junk: (() => void)[] = [], tex = (W: number, H: number): [WebGLFramebuffer, WebGLTexture] => { const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, null); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); const f = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); junk.push(() => { g.deleteTexture(t); g.deleteFramebuffer(f); }); return [f, t]; };
    const ms = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, ms); const n = Math.min(LEVELS[this.level].aa, g.getParameter(g.MAX_SAMPLES)); for (const [fmt, at] of [[g.RGBA8, g.COLOR_ATTACHMENT0], [g.DEPTH_COMPONENT24, g.DEPTH_ATTACHMENT]]) { const b = g.createRenderbuffer()!; g.bindRenderbuffer(g.RENDERBUFFER, b); g.renderbufferStorageMultisample(g.RENDERBUFFER, n, fmt, w, h); g.framebufferRenderbuffer(g.FRAMEBUFFER, at, g.RENDERBUFFER, b); junk.push(() => g.deleteRenderbuffer(b)); } junk.push(() => g.deleteFramebuffer(ms));
    const [a, at] = tex(w, h), bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2); this.rt = { aa: LEVELS[this.level].aa, w, h, ms, a, at, b: [tex(bw, bh), tex(bw, bh)], bw, bh, free: () => junk.forEach((f) => f()) };
  }
  start() { if (this.running) return; this.running = true; this.last = 0; this.kick(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.raf = 0; }
  fling(x: number, y: number) { this.glide = { x, y }; this.touch(); }
  private kick() { if (this.running && !this.raf) this.raf = requestAnimationFrame(this.loop); }
  private loop = (ms: number) => {
    this.raf = 0; if (!this.running) return; if (this.last && ms - this.last < (this.calm || ms - this.busy > 20000 ? 30 : ms - this.busy < 2000 ? 5 : 10)) { this.raf = requestAnimationFrame(this.loop); return; }
    const gap = this.last ? ms - this.last : 33, dt = Math.min(0.1, gap / 1000); this.last = ms; this.step(dt);
    if (this.started && !this.need.length && !this.calm && ms - this.busy < 2500 && ms - this.settle > 1200) { // aim for 60 frames a second: step down only when frames are late again and again
      this.avg += (Math.min(gap, 100) - this.avg) * 0.06; if (this.avg > 20.5 && this.level < LEVELS.length - 1) { this.level++; this.avg = 16; this.settle = ms; try { localStorage.setItem('focus-forest.gfx', String(this.level)); } catch { /* not kept */ } this.fit(); }
    } else this.avg = 16;
    if (!(this.reduced && this.still())) this.raf = requestAnimationFrame(this.loop); else this.last = 0;
  };
  private still() { const a = this.cur, b = this.goal, v = this.view, w = this.to; return this.started && !this.need.length && !this.bits.length && !this.glide.x && !this.glide.y && this.wave < 0 && this.poke[3] < 0.01 && Math.abs(a.hours - b.hours) < 0.001 && Math.abs(a.health - b.health) < 0.001 && Math.abs(this.presence - (b.menace > 0 ? 1 : 0)) < 0.01 && Math.abs(v.x - w.x) + Math.abs(v.z - w.z) + Math.abs(v.dist - w.dist) + Math.abs(v.yaw - w.yaw) + Math.abs(v.lift - w.lift) < 0.004; }
  step(dt: number) {
    if (!this.rt) return; const c = this.cur, q = this.goal, e = (k: number) => 1 - Math.exp(-dt * (this.reduced ? 12 : k)), near = (a: number, b: number, k: number) => (Math.abs(a - b) < 0.0006 ? b : lerp(a, b, e(k))); if (!this.reduced) this.t += dt;
    c.hours = near(c.hours, q.hours, 0.9); c.health = near(c.health, q.health, 0.8); c.menace = near(c.menace, q.menace, 0.8); this.presence = near(this.presence, q.menace > 0 ? 1 : 0, q.menace > 0 ? 0.6 : 0.9); for (const k of ['x', 'z', 'dist', 'yaw', 'lift'] as const) this.view[k] = near(this.view[k], this.to[k], 9);
    const G = this.glide; if (G.x || G.y) { const k = dt * 1000; this.pan(G.x * k, G.y * k); const f = Math.exp(-dt * 4.2); G.x *= f; G.y *= f; if (Math.hypot(G.x, G.y) < 0.02) this.glide = { x: 0, y: 0 }; }
    this.poke[2] += dt; this.poke[3] *= Math.exp(-dt * 2.2); if (this.wave >= 0 && (this.wave += dt / 2.4) > 1) this.wave = -1; for (const f of this.foes) f.flee = Math.max(0, f.flee - dt);
    const t0 = performance.now(); let built = false; while (this.need.length && performance.now() - t0 < (this.started ? 4 : 60)) { this.build(this.need.shift()!); built = true; } if (built) this.plant();
    if (!this.started) { if (this.need.length) return; this.started = true; this.draw(0); this.onReady?.(); return; } this.draw(dt);
  }
  flush() { while (this.need.length) this.build(this.need.shift()!); this.plant(); while (this.need.length) this.build(this.need.shift()!); this.plant(); this.started = true; this.draw(0); }
  private pitch() { return lerp(0.56, 0.95, smooth((this.view.dist - 7) / 30)); }

  /* ---------- actors ---------- */
  private actor(m: string, x: number, y: number, z: number, s: number, rot: number, seed: number, run: number, speed: number, lean: number) { const q = this.meshes.get(m); if (!q || q.inst >= q.cap) return; q.data.set([x, y, z, s, rot, seed, -9, 1, 0, run, speed, lean], q.inst++ * 12); }
  private actors(dt: number, L: Light) {
    for (const k of [...FAUNA.map((f) => f.m), 'hog', 'beetle', 'crow', 'golem']) { const m = this.meshes.get(k); if (m) m.inst = 0; } const t = this.t, H = this.cur.hours, safe = clamp(1 - this.presence * 2) * clamp(1.6 - (1 - this.cur.health) * 3);
    if (safe > 0.02) FAUNA.forEach((f, fi) => { const h0 = STEPS.find((s) => s.id === f.step)!.h; for (let i = 0; i < f.n; i++) { const g = clamp((H - h0 - i * f.gap) / 0.3) * safe; if (g <= 0) break; const sd = fi * 7.1 + i * 3.7;
      if (f.kind === 'walk') { // stroll, stop, look around, stroll
        const T = 9 / f.speed / 2, k = t / T + sd, n = Math.floor(k), wp = (j: number): [number, number] => [(noise(j * 3.7 + sd, 1.5) - 0.5) * 8.4, noise(j * 5.3 + sd, 8.5) * 5.6 - 0.5 - (f.m === 'deer' ? 0.3 : 0)], a = wp(n), b = wp(n + 1), u = smooth(clamp((k - n) * 1.7)), x = lerp(a[0], b[0], u), z = lerp(a[1], b[1], u), run = k - n < 0.588 ? Math.sin(((k - n) / 0.588) * 3.14) ** 0.5 : 0, rot = Math.atan2(b[0] - a[0], b[1] - a[1]); this.actor(f.m, x, height(x, z), z, f.s * g * (i ? 0.85 : 1), rot + (run ? 0 : Math.sin(t * 0.4 + sd) * 0.25), 0, run, f.m === 'rabbit' ? 11 : 7.5, 0); }
      else if (f.kind === 'swim') { const a = t * f.speed + i * 0.5 + fi, R = 0.95 - i * 0.16; this.actor(f.m, POND[0] + Math.cos(a) * R, WATER - 0.02 + Math.sin(t * 1.6 + i) * 0.008, POND[1] + Math.sin(a) * R * 0.8, f.s * g * (i ? 0.75 : 1), -a, 0, 0, 1, 0); }
      else if (f.kind === 'fly') { const a = t * 0.42 + i * 0.34, R = 3.4 + Math.sin(t * 0.11 + i) * 0.8; this.actor(f.m, Math.cos(a) * R - 0.2, 2.5 + Math.sin(t * 0.7 + i * 2) * 0.3, Math.sin(a) * R * 1.2 - 0.6, f.s * g, -a, i * 0.17, 0, L.night > 0.8 ? 9 : 13, 0.75); }
      else if (L.night < 0.8) { const x = Math.sin(t * 0.21 + sd) * 2.1 + Math.sin(t * 0.9 + sd * 2) * 0.4, z = 1.2 + Math.cos(t * 0.17 + sd * 1.7) * 2.6; this.actor(f.m, x, height(x, z) + 0.5 + Math.sin(t * 1.9 + sd) * 0.14, z, f.s * g * 1.1, Math.sin(t * 0.5 + sd) * 3, (sd * 0.31) % 1, 0, 15, 1.1); } } });
    const T = this.cur.menace, p = smooth(this.presence), tier = this.cur.tier;
    if (p > 0.01) for (const f of this.foes) {
      f.shown = T + tier * 0.3 >= f.need && tier + (T > 0.75 ? 1 : 0) >= f.tier; if (!f.shown) continue; const come = smooth(T * 1.5 + 0.12 - f.need * 0.5), away = f.flee > 0 ? smooth(Math.min(1, f.flee > 6 ? (f.flee > 11 ? 12 - f.flee : 1) * 1.5 : f.flee / 3)) : 0, R = lerp(5.6, f.end, come) + (1 - p) * 8 + away * 9;
      if (f.m === 'crow') { const a = t * 0.75 + f.seed * 3, q = lerp(3.4, 1.9, come); f.x = Math.cos(a) * q + Math.sin(f.seed) * 0.6; f.z = Math.sin(a) * q * 1.2 - 0.5; this.actor('crow', f.x, 2.1 + Math.sin(t * 1.1 + f.seed) * 0.45 + (1 - p) * 6 + away * 5, f.z, f.s, -a, f.seed / 9, 0, 8.5, 0.42); continue; }
      const side = f.a * (1 + come * 0.7) + Math.sin(t * 0.13 + f.seed * 5) * 0.22; let nx = Math.sin(side) * (0.6 + R * 0.5), nz = 1.6 - Math.cos(side) * R; for (const o of this.foes) if (o !== f && o.shown && o.m !== 'crow') { const ax = f.x - o.x, az = f.z - o.z, d0 = Math.hypot(ax, az) || 0.01, w = (f.m === 'golem' || o.m === 'golem' ? 1.7 : 1.15) - d0; if (w > 0) { nx += (ax / d0) * w * 1.6; nz += (az / d0) * w * 1.6; } } const dx = nx - f.x, dz = nz - f.z, v = dt > 0 ? Math.hypot(dx, dz) / dt : 0, hit = come > 0.45 && !away ? Math.max(0, Math.sin(t * 1.5 + f.seed * 4)) ** 8 : 0; if (Math.abs(f.z - nz) > 7) { f.x = nx; f.z = nz; } f.x += dx * Math.min(1, dt * 3); f.z += dz * Math.min(1, dt * 3);
      const want = v > 0.12 ? Math.atan2(dx, dz) : Math.atan2(-f.x * 0.6, 1.4 - f.z), d = Math.atan2(Math.sin(want - f.rot), Math.cos(want - f.rot)); f.rot += d * Math.min(1, dt * 3.5); this.actor(f.m, f.x, Math.max(height(f.x, f.z), WATER - 0.12), f.z, f.s, f.rot, 0, clamp(v * 1.1) + (v < 0.12 ? 0.08 : 0), away ? 13 : f.m === 'golem' ? 4.2 : 8, hit);
      if (hit > 0.8 && Math.random() < dt * 16) { const a = f.rot, q = f.m === 'golem' ? 1.1 : 0.75; for (let i = 0; i < 3; i++) this.bits.push({ x: f.x + Math.sin(a) * q, y: height(f.x, f.z) + 0.08, z: f.z + Math.cos(a) * q, vx: (Math.random() - 0.5) * 1.5, vy: 0.8 + Math.random(), vz: (Math.random() - 0.5) * 1.5, t: 0, max: 0.7, r: 0.04 + Math.random() * 0.04, c: i ? [0.24, 0.15, 0.09] : [0.3, 0.45, 0.14], add: false }); }
    }
    for (const k of this.meshes.values()) if (k.mode >= 2 && k.inst) this.upload(k);
  }
  private particles(dt: number, L: Light): number {
    const d = this.dots.d, t = this.t, H = this.cur.hours, D = 1 - this.cur.health, vx = this.view.x, vz = this.view.z; let n = 0; const put = (x: number, y: number, z: number, r: number, c: V3, a: number, add: boolean) => { if (n < 400 && a > 0.01) d.set([x, y, z, r, c[0], c[1], c[2], add ? a : -a], n++ * 8); };
    const day = clamp(1 - L.night * 1.6) * (1 - this.presence * 0.7); for (let i = 0; i < 34; i++) { const a = i * 2.4, x = vx + Math.sin(a * 1.7 + t * 0.05) * 5, z = vz + Math.cos(a * 2.3 + t * 0.04) * 6; put(x, 0.5 + ((i * 0.37 + t * 0.02) % 1) * 2.6, z, 0.022, [1, 0.9, 0.6], (0.35 + 0.35 * Math.sin(t * 0.8 + a)) * day, true); }
    if (L.night > 0.3) for (let i = 0; i < 9; i++) { const a = i * 2.4, x = vx + Math.sin(a + t * 0.06) * (1.2 + (i % 4)), z = vz + Math.cos(a * 1.4 + t * 0.05) * (1 + (i % 5)); put(x, height(x, z) + 0.5 + Math.sin(t * 0.5 + a) * 0.3, z, 0.07, [0.6, 0.8, 1], clamp(Math.sin(t * 0.7 + a * 3) * 0.8) * L.night * (1 - this.presence), true); }
    const ff = H >= 420 ? 1 : 0; if (ff && L.night > 0.3) for (let i = 0; i < 46; i++) { const a = i * 2.4, x = vx + Math.sin(a + t * 0.13) * (1 + (i % 7) * 0.8), z = vz + Math.cos(a * 1.4 + t * 0.11) * (1 + (i % 9) * 0.7); put(x, height(x, z) + 0.35 + Math.sin(t * 0.7 + a) * 0.25, z, 0.11, [0.85, 1, 0.35], clamp(Math.sin(t * 1.3 + a * 3)) * L.night * (1 - this.presence), true); }
    if (H >= 760) for (let i = 0; i < 7; i++) { const a = t * 0.16 + i * 0.9, R = 2.2 + (i % 3); for (let k = 0; k < 5; k++) { const b = a - k * 0.05; put(Math.cos(b) * R, 1.1 + Math.sin(t * 0.8 + i) * 0.4, Math.sin(b) * R - 1.5, 0.16 * (1 - k * 0.16), [0.45, 0.9, 1], (1 - k * 0.19) * (0.35 + L.night * 0.55) * (1 - this.presence), true); } }
    if (this.presence > 0.05) for (let i = 0; i < 40; i++) { const a = i * 2.4, k = (t * 0.12 + i * 0.137) % 1; put(vx + Math.sin(a) * 4.5, k * 2.6, vz + Math.cos(a * 1.3) * 5, 0.035 + (i % 3) * 0.012, [1, 0.45, 0.14], Math.sin(k * 3.14) * this.presence * 0.8, true); }
    if (D > 0.2) for (let i = 0; i < 30; i++) { const a = i * 2.4, k = (t * 0.07 + i * 0.171) % 1; put(vx + Math.sin(a) * 4.5 + k, 2.6 - k * 2.6, vz + Math.cos(a * 1.3) * 5, 0.028, [0.35, 0.31, 0.28], Math.sin(k * 3.14) * D * 0.7, false); }
    if (H >= 240 && D < 0.5) for (let i = 0; i < 16; i++) { const a = i * 2.4, k = (t * 0.06 + i * 0.213) % 1; put(vx + Math.sin(a) * 4 + k * 1.6 + Math.sin(t + i) * 0.2, 3.2 - k * 3.2, vz + Math.cos(a * 1.7) * 5, 0.045, [1, 0.72, 0.8], Math.sin(k * 3.14) * 0.9 * (1 - this.presence), false); }
    this.bits = this.bits.filter((b) => { b.t += dt; if (b.t > b.max) return false; if (b.t < 0) return true; if (!b.add) b.vy -= 4.5 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; put(b.x, b.y, b.z, b.r, b.c, Math.sin(Math.min(1, b.t / b.max + 0.15) * 3.14), b.add); return true; }); return n;
  }

  /* ---------- drawing ---------- */
  private common(p: Prog, L: Light, sm: M4) { const g = this.g, u = p.u, v3 = (n: string, v: V3) => u[n] && g.uniform3f(u[n], v[0], v[1], v[2]), f = (n: string, v: number) => u[n] && g.uniform1f(u[n], v); g.useProgram(p.p); v3('uSun', L.dir); v3('uSunC', L.sun); v3('uSkyC', L.sky); v3('uGndC', L.gnd); v3('uFogC', L.fog); v3('uEye', this.cam.e); v3('uFocus', [this.view.x, 0, this.view.z]); f('uNight', L.night); f('uFogK', 1 / lerp(12, 25, smooth((this.view.dist - 7) / 30))); f('uExp', L.exp); f('uT', this.t); f('uH', this.cur.hours); f('uD', 1 - this.cur.health); f('uMoss', clamp((this.cur.hours - 10) / 400) * 0.35 + clamp((this.cur.hours - 220) / 60) * 0.65); f('uPulse', this.presence); if (u.uPoke) g.uniform4f(u.uPoke, this.poke[0], this.poke[1], this.poke[2], this.poke[3]); if (u.uSM) g.uniformMatrix4fv(u.uSM, false, sm); if (u.uSh) { g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.sh.t); g.uniform1i(u.uSh, 1); } if (u.uTx) { g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.tx); g.uniform1i(u.uTx, 0); } if (u.uVP) g.uniformMatrix4fv(u.uVP, false, this.cam.vp); }
  private things(p: Prog) { const g = this.g; for (const m of this.meshes.values()) { if (!m.inst) continue; g.uniform1i(p.u.uMode, m.mode); if (p.u.uKind) g.uniform1i(p.u.uKind, m.kind); g.bindVertexArray(m.vao); g.drawElementsInstanced(g.TRIANGLES, m.n, g.UNSIGNED_INT, 0, m.inst); } }
  private sm: M4 = new Float32Array(16);
  private draw(dt: number) {
    const g = this.g, R = this.rt!, v = this.view, now = new Date(), hour = this.goal.hour ?? now.getHours() + now.getMinutes() / 60, men = this.presence * (0.45 + 0.55 * this.cur.menace), L = lightAt(hour, men), pit = this.pitch(); this.frame++;
    const f: V3 = [v.x, height(v.x, v.z) * 0.5 + 0.35, v.z], e: V3 = [f[0] + Math.sin(v.yaw) * Math.cos(pit) * v.dist, f[1] + Math.sin(pit) * v.dist, f[2] + Math.cos(v.yaw) * Math.cos(pit) * v.dist], [V, r, u, z] = look(e, f, [0, 1, 0]); this.cam = { e, r, u, f: z, vp: mul(persp(FOV, this.W / this.H, 1, 90, v.lift), V) };
    this.cull(); this.actors(dt, L);
    if (this.frame % LEVELS[this.level].sh === 0 || dt === 0 || this.frame < 3) { // sun's view
      const q = clamp(v.dist * 0.58, 8, 19), cx = v.x, cz = v.z - v.dist * 0.05, [SV] = look([cx + L.dir[0] * 30, L.dir[1] * 30, cz + L.dir[2] * 30], [cx, 0, cz], [0, 1, 0]), tx = (q * 2) / SM; SV[12] = Math.round(SV[12] / tx) * tx; SV[13] = Math.round(SV[13] / tx) * tx; this.sm = mul(ortho(q, 4, 62), SV);
      g.bindFramebuffer(g.FRAMEBUFFER, this.sh.f); g.viewport(0, 0, SM, SM); g.clear(g.DEPTH_BUFFER_BIT); g.disable(g.CULL_FACE); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(1.5, 3); this.common(this.P.sh, L, this.sm); g.uniformMatrix4fv(this.P.sh.u.uVP, false, this.sm); this.things(this.P.sh); g.disable(g.POLYGON_OFFSET_FILL);
    }
    g.bindFramebuffer(g.FRAMEBUFFER, R.ms); g.viewport(0, 0, R.w, R.h); const fc = L.fog.map((c) => Math.pow(clamp(c * 0.8), 1 / 2.2)); g.clearColor(fc[0], fc[1], fc[2], 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.disable(g.BLEND);
    this.common(this.P.obj, L, this.sm); this.things(this.P.obj);
    const G = this.grass[0]; g.uniform1i(this.P.obj.u.uMode, 1); g.uniform1i(this.P.obj.u.uKind, 0); g.bindVertexArray(G.vao); g.bindBuffer(g.ARRAY_BUFFER, G.ib); const M = this.cam.vp, H = this.cur.hours;
    for (const c of this.chunks) { if (c.at[0] > H) continue; const w = M[3] * c.x + M[11] * c.z + M[15], X = (M[0] * c.x + M[8] * c.z + M[12]) / w, Y = (M[1] * c.x + M[9] * c.z + M[13]) / w, pad = 1 + (2.6 / v.dist) * 3.9; if (Math.abs(X) > pad * Math.max(1, this.H / this.W) || Math.abs(Y) > pad) continue; let a = 0, b = c.at.length; while (a < b) { const m = (a + b) >> 1; if (c.at[m] <= H) a = m + 1; else b = m; } for (const k of [4, 5, 6]) g.vertexAttribPointer(k, 4, g.FLOAT, false, 48, c.from * 48 + (k - 4) * 16); g.drawElementsInstanced(g.TRIANGLES, G.n, g.UNSIGNED_INT, 0, Math.ceil(a * LEVELS[this.level].d)); }
    this.common(this.P.land, L, this.sm); g.uniform1f(this.P.land.u.uWet, smooth((H - 100) / 2)); g.bindVertexArray(this.land.vao); g.drawElements(g.TRIANGLES, this.land.n, g.UNSIGNED_INT, 0);
    g.enable(g.BLEND); g.depthMask(false);
    if (H > 100) { g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); this.common(this.P.water, L, this.sm); g.uniform1f(this.P.water.u.uLvl, lerp(-0.62, WATER, smooth((H - 100) / 2)) - (1 - this.cur.health) * 0.2); g.bindVertexArray(this.lake.vao); g.drawElements(g.TRIANGLES, this.lake.n, g.UNSIGNED_INT, 0); }
    const n = this.particles(dt, L); if (n) { g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); const p = this.P.dot; g.useProgram(p.p); g.uniformMatrix4fv(p.u.uVP, false, this.cam.vp); g.uniform3f(p.u.uRt, r[0], r[1], r[2]); g.uniform3f(p.u.uUp, u[0], u[1], u[2]); g.bindBuffer(g.ARRAY_BUFFER, this.dots.b); g.bufferSubData(g.ARRAY_BUFFER, 0, this.dots.d.subarray(0, n * 8)); g.bindVertexArray(this.dots.vao); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, n); }
    g.depthMask(true); g.disable(g.BLEND); g.disable(g.DEPTH_TEST);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, R.ms); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, R.a); g.blitFramebuffer(0, 0, R.w, R.h, 0, 0, R.w, R.h, g.COLOR_BUFFER_BIT, g.NEAREST); g.bindVertexArray(this.quad);
    const bl = this.P.blur; g.useProgram(bl.p); g.viewport(0, 0, R.bw, R.bh); g.activeTexture(g.TEXTURE0); g.uniform1i(bl.u.uA, 0); for (const [src, dst, sx, sy] of [[R.at, R.b[0][0], 1 / R.bw, 0], [R.b[0][1], R.b[1][0], 0, 1 / R.bh]] as [WebGLTexture, WebGLFramebuffer, number, number][]) { g.bindFramebuffer(g.FRAMEBUFFER, dst); g.bindTexture(g.TEXTURE_2D, src); g.uniform2f(bl.u.uS, sx, sy); g.drawArrays(g.TRIANGLES, 0, 3); }
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, R.w, R.h); const p = this.P.post; g.useProgram(p.p); g.bindTexture(g.TEXTURE_2D, R.at); g.uniform1i(p.u.uA, 0); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, R.b[1][1]); g.uniform1i(p.u.uB, 1); g.uniform4f(p.u.uTilt, 0.24, 0.62, 0.5 + v.lift * 0.5, 0.85); g.uniform1f(p.u.uT, this.t); g.uniform1f(p.u.uRay, L.ray * (1 - (1 - this.cur.health) * 0.5)); g.uniform3f(p.u.uRayC, Math.min(1, L.sun[0] / 4 + 0.15), Math.min(1, L.sun[1] / 4 + 0.1), Math.min(1, L.sun[2] / 4 + 0.05)); g.uniform1f(p.u.uMen, men); g.uniform1f(p.u.uWave, this.wave); g.uniform1f(p.u.uNight, L.night); g.uniform2f(p.u.uAsp, this.W / this.H, this.H / this.W); g.drawArrays(g.TRIANGLES, 0, 3); g.enable(g.DEPTH_TEST); g.bindVertexArray(null);
  }
  static range = RANGE;
}

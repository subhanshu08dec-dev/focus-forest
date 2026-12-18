import { PHASES, Phase, PhaseName, Season, clamp, css, hash, hex, lerp, mix, phaseAt, rng, seasonOf, smooth, grade } from './color';
import { paintTree, paintGround, Sprite, State, Species, Ground, canvas } from './sprites';
import { layout, Plant, riverX, riverW, scaleAt, Biome } from './layout';
import { paintSky, paintCloud, paintMountains, paintFarWood, paintSoil, GR, GD, GH, Soil } from './backdrop';
import { deer, rabbit, fox, bird, butterfly, stalker, beetle, eyes } from './creatures';

export interface SceneState {
  seed: number; day: string; elders: number;
  lecture: number; practice: number;      // 0..1 of each target
  health: number;                         // 0..1
  invasion: number;                       // 0..1
  hour?: number; month?: number;          // preview overrides
}
export interface Camera { horizon: number; unit: number; pan: number }
type G = CanvasRenderingContext2D;
interface Mip extends Sprite { m: HTMLCanvasElement[] }
interface Part { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; k: 'spark' | 'ash' | 'leaf'; c: string }
interface Beast { k: 'stalker' | 'beetle'; sx: number; d: number; from: number; seed: number; flee: number; size: number }

const PAN = 0.62;
const halve = (s: HTMLCanvasElement) => { const [c, g] = canvas(s.width / 2, s.height / 2); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); return c; };

export class ForestScene {
  private g: G; private W = 1; private H = 1; private dpr = 1;
  private cur: SceneState; private goal: SceneState;
  private cam: Camera = { horizon: 0.42, unit: 1, pan: 0 }; private camGoal: Camera = { ...this.cam };
  private plants: Plant[] = []; biome!: Biome;
  private sprites = new Map<string, Mip>(); private old = new Map<string, Mip>(); private queue: string[] = [];
  private phase: Phase = PHASES.day; private season: Season = 'summer'; private look = '';
  private back: { sky: HTMLCanvasElement; mt: HTMLCanvasElement; wood: HTMLCanvasElement; bw: number; hy: number; U: number } | null = null; private backKey = '';
  private soil: Partial<Record<Soil, HTMLCanvasElement>> = {}; private ground: HTMLCanvasElement | null = null; private groundKey = '';
  private clouds: HTMLCanvasElement[] = []; private vig: HTMLCanvasElement | null = null;
  private parts: Part[] = []; private beasts: Beast[] = []; private wave = -1;
  private raf = 0; private last = 0; private t = 0; private started = false; private running = false;
  private born = performance.now();
  private swell = new Map<Plant, number>();
  reduced = false; onReady?: () => void;

  constructor(private cv: HTMLCanvasElement, s: SceneState) {
    this.g = cv.getContext('2d', { alpha: false })!;
    this.cur = { ...s }; this.goal = { ...s };
    const r = rng(404);
    for (let i = 0; i < 5; i++) { const d = [0.2, 0.3, 0.42, 0.34, 0.56][i], side = i % 2 ? 1 : -1; this.beasts.push({ k: 'stalker', sx: riverX(d) + side * (riverW(d) + [0.05, 0.07, 0.1, 0.32, 0.34][i]), d, from: i % 2 ? 1 : -1, seed: i * 2.3, flee: 0, size: 1.16 }); } // at the water's edge, where nothing hides them
    for (let i = 0; i < 17; i++) this.beasts.push({ k: 'beetle', sx: (r() * 2 - 1) * 0.75, d: 0.32 + r() * 0.75, from: r() < 0.5 ? -1 : 1, seed: r() * 9, flee: 0, size: 0.7 + r() * 0.6 });
    this.beasts.sort((a, b) => a.d - b.d);
    this.relayout(); this.relook();
  }
  private relayout() { const l = layout(this.goal.seed, this.goal.day, this.goal.elders); this.plants = l.plants; this.biome = l.biome; this.swell.clear(); }
  private relook() {
    const now = new Date(), hour = this.goal.hour ?? now.getHours() + now.getMinutes() / 60, month = this.goal.month ?? now.getMonth();
    const ph = phaseAt(hour), se = seasonOf(month), key = ph + se;
    if (key === this.look) return;
    this.look = key; this.phase = PHASES[ph]; this.season = se;
    if (this.sprites.size) this.old = this.sprites;
    this.sprites = new Map(); this.soil = {}; this.groundKey = ''; this.backKey = '';
    this.clouds = [11, 23, 37].map((s) => paintCloud(s, this.phase));
  }
  get phaseName(): PhaseName { return this.phase.name; }

  set(s: SceneState, instant = false) {
    const redo = s.seed !== this.goal.seed || s.day !== this.goal.day || s.elders !== this.goal.elders;
    const heal = s.health - this.goal.health, newDay = s.seed !== this.goal.seed || s.day !== this.goal.day;
    this.goal = { ...s };
    if (redo) this.relayout();
    if (instant || newDay) this.cur = { ...s };
    if (heal > 0.02 && !instant && !newDay) this.burst(46, 0.9);
    this.relook(); this.kick();
  }
  camera(c: Partial<Camera>, instant = false) { Object.assign(this.camGoal, c); if (instant) this.cam = { ...this.camGoal }; this.kick(); }
  pan(dx: number) { this.camGoal.pan = clamp(this.camGoal.pan - dx / this.U(), -PAN, PAN); this.cam.pan = this.camGoal.pan; this.kick(); }
  /** A golden wave sweeps the clearing and drives the invaders out. */
  victory() { this.wave = 0; this.burst(90, 1.1); for (const b of this.beasts) b.flee = 9; this.kick(); }
  burst(n: number, spread: number) {
    const U = this.U(), hy = this.cam.horizon * this.H;
    for (let i = 0; i < n; i++) { const d = Math.random(); this.parts.push({ x: this.W / 2 + (Math.random() * 2 - 1) * U * 0.5 * spread, y: hy + d * GH * U * 0.9, vx: (Math.random() - 0.5) * 12, vy: -18 - Math.random() * 46, life: -Math.random() * 0.9, max: 1.6 + Math.random() * 1.8, r: 1 + Math.random() * 2.2, k: 'spark', c: Math.random() < 0.6 ? '#ffe39a' : '#d4f0a0' }); }
  }
  /** Tapping scares nearby invaders. Returns how many ran. */
  tap(x: number, y: number): number {
    if (this.cur.invasion < 0.15) return 0;
    let n = 0; const U = this.U();
    for (const b of this.beasts) { const [bx, by, s] = this.beastAt(b); if (b.flee <= 0 && Math.hypot(bx - x, by - s * 0.05 * U - y) < 70 + s * U * 0.05) { b.flee = 7; n++; } }
    if (n) for (let i = 0; i < 14; i++) this.parts.push({ x, y, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 90, life: 0, max: 0.9, r: 1.6, k: 'spark', c: '#ffe39a' });
    return n;
  }
  resize(w: number, h: number) {
    if (w < 2 || h < 2) return;
    this.W = w; this.H = h; this.dpr = Math.min(window.devicePixelRatio || 1, w * h > 900000 ? 1.5 : 2);
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    this.vig = null; this.backKey = ''; this.kick();
  }
  start() { if (this.running) return; this.running = true; this.last = 0; this.kick(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.raf = 0; }
  private kick() { if (this.running && !this.raf) this.raf = requestAnimationFrame(this.loop); }
  private loop = (ms: number) => {
    this.raf = 0; if (!this.running) return;
    if (this.last && ms - this.last < 30) { this.raf = requestAnimationFrame(this.loop); return; } // ~30 fps is plenty for a breathing scene
    const dt = this.last ? Math.min(0.1, (ms - this.last) / 1000) : 0.033; this.last = ms;
    this.step(dt);
    const still = this.reduced && !this.queue.length && this.settled();
    if (!still) this.raf = requestAnimationFrame(this.loop); else this.last = 0;
  };
  private settled() { const a = this.cur, b = this.goal; return Math.abs(a.lecture - b.lecture) + Math.abs(a.practice - b.practice) + Math.abs(a.health - b.health) + Math.abs(a.invasion - b.invasion) < 0.002 && Math.abs(this.cam.horizon - this.camGoal.horizon) + Math.abs(this.cam.pan - this.camGoal.pan) < 0.001 && !this.parts.length && this.wave < 0; }
  /** Advance and draw one frame. Public so stills can be rendered without the loop. */
  step(dt: number) {
    const c = this.cur, q = this.goal, e = (k: number) => 1 - Math.exp(-dt * k);
    if (!this.reduced) this.t += dt;
    const near = (a: number, b: number, k: number) => (Math.abs(a - b) < 0.0008 ? b : lerp(a, b, e(this.reduced ? 12 : k)));
    c.lecture = near(c.lecture, q.lecture, 0.9); c.practice = near(c.practice, q.practice, 0.9); c.health = near(c.health, q.health, 0.7); c.invasion = near(c.invasion, q.invasion, q.invasion > c.invasion ? 0.55 : 1.3); c.elders = q.elders;
    for (const k of ['horizon', 'unit', 'pan'] as const) this.cam[k] = near(this.cam[k], this.camGoal[k], 4);
    for (const b of this.beasts) b.flee = Math.max(0, b.flee - dt);
    if (this.wave >= 0) { this.wave += dt / 2.6; if (this.wave > 1) this.wave = -1; }
    if (!this.started && this.queue.length && performance.now() - this.born < 5000) return this.work(48); // paint first, show when ready
    this.work(7); this.draw(dt);
  }
  /** Finish all pending painting now (used for stills). */
  flush() { for (let i = 0; i < 400; i++) { this.draw(0); if (!this.queue.length) break; this.work(1e9); } }

  private U() { return clamp(this.W / 0.72, 300, this.H * 0.98) * this.cam.unit; }
  private work(budget: number) {
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budget) {
      const key = this.queue.shift()!; if (this.sprites.has(key)) continue;
      const [kind, sp, v, st] = key.split('|'), cx = { phase: this.phase, season: this.season };
      const s = kind === 't' ? paintTree(sp as Species, +v + 3 + (hash(sp) % 9), st as State, cx) : paintGround(sp as Ground, +v + 1, st as State, cx);
      const m = [s.c, halve(s.c)]; m.push(halve(m[1])); this.sprites.set(key, { ...s, m });
    }
    if (!this.queue.length && this.old.size && this.sprites.size) this.old.clear();
  }
  private sprite(p: Plant, st: State): Mip | null {
    const key = `${p.kind === 'tree' ? 't' : 'g'}|${p.sp}|${p.v}|${st}`, s = this.sprites.get(key);
    if (s) return s;
    if (!this.queue.includes(key)) { if (p.kind === 'tree' && st === 'healthy' && p.d > 0.35) this.queue.unshift(key); else this.queue.push(key); }
    return this.old.get(key) ?? null;
  }
  private put(g: G, s: Mip, x: number, y: number, hpx: number, sway: number, a: number, flip: boolean, wk = 1, soft = 0) {
    const need = hpx * this.dpr, i = soft || (need < s.h * 0.3 ? 2 : need < s.h * 0.6 ? 1 : 0), k = hpx / s.h, w = s.w * k * wk;
    g.globalAlpha = a; g.save(); g.transform(flip ? -1 : 1, 0, sway, 1, x, y); g.drawImage(s.m[i], -s.ax * k * wk, -s.ay * k, w, hpx); g.restore();
  }
  private backdrop(hy: number, U: number, D: number) {
    const b = D > 0.75 ? 2 : D > 0.35 ? 1 : 0, key = `${this.W}x${this.H}|${this.look}|${b}|${Math.round(this.camGoal.horizon * 100)}|${Math.round(this.camGoal.unit * 20)}`;
    if (this.backKey === key && this.back) return;
    // wait for camera moves to settle before repainting the distance
    if (this.back && Math.abs(this.cam.horizon - this.camGoal.horizon) > 0.004 && this.backKey) return;
    this.backKey = key; const bw = this.W * 1.0 + U * 0.3, mh = U * 0.56;
    this.back = { sky: paintSky(this.W, this.H, hy, this.phase), mt: paintMountains(bw, mh, U, this.phase, this.season), wood: paintFarWood(bw, U * 0.34, U, this.phase, this.season, D), bw, hy, U };
  }
  private groundTex(grow: number, D: number) {
    const key = `${Math.round(grow * 24)}|${Math.round(D * 24)}`; if (this.groundKey === key && this.ground) return;
    this.groundKey = key; const need = (k: Soil) => (this.soil[k] ??= paintSoil(k, this.phase, this.season));
    const bare = need('bare'); if (!this.ground) this.ground = canvas(bare.width, bare.height)[0];
    const g = this.ground.getContext('2d')!; g.globalAlpha = 1; g.clearRect(0, 0, bare.width, bare.height); g.drawImage(bare, 0, 0);
    g.globalAlpha = clamp(grow); g.drawImage(need('lush'), 0, 0); if (D > 0.02) { g.globalAlpha = clamp(D * 1.05); g.drawImage(need('ashen'), 0, 0); }
  }
  private beastAt(b: Beast): [number, number, number] {
    const inv = smooth(this.cur.invasion / 0.5), U = this.U(), hy = this.cam.horizon * this.H, s = scaleAt(b.d);
    const out = Math.max(1 - inv, smooth(b.flee / 2.2) * (b.flee > 6 ? (9 - b.flee) : 1));
    const wander = Math.sin(this.t * 0.12 + b.seed) * 0.03 * s, sx = b.sx + wander + b.from * clamp(out) * 1.15;
    return [this.W / 2 + sx * U - this.cam.pan * U * s, hy + b.d * GH * U, s];
  }

  private draw(dt: number) {
    const { g, W, H, cur, phase: P, t } = this, U = this.U(), hy = this.cam.horizon * H, gH = GH * U, pan = this.cam.pan;
    const D = clamp(1 - cur.health), inv = smooth(cur.invasion), grow = 0.08 + 0.92 * (0.5 * cur.lecture + 0.5 * cur.practice);
    this.backdrop(hy, U, D); this.groundTex(grow, D);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const B = this.back!, bk = U / B.U, dy = hy - B.hy;
    g.drawImage(B.sky, 0, 0, W, H);
    this.clouds.forEach((c, i) => { const w = U * (0.5 + i * 0.16), span = W + w, x = ((i * 0.37 * span + t * (2.2 + i)) % span) - w; g.globalAlpha = P.night > 0.9 ? 0.4 : 0.85; g.drawImage(c, x, hy - U * (0.56 - i * 0.07), w, w * 0.4); });
    g.globalAlpha = 1;
    const bx = (W - B.bw * bk) / 2;
    g.drawImage(B.mt, bx - pan * U * 0.05, hy - B.mt.height * bk + 2, B.bw * bk, B.mt.height * bk);
    this.flock(g, U, hy, t, 1 - D * 1.5 - inv);
    g.drawImage(B.wood, bx - pan * U * 0.1, hy - B.wood.height * bk + U * 0.012, B.bw * bk, B.wood.height * bk);
    if (dy < -1 || bk !== 1) { /* distance repaints once the camera settles */ }

    // ground plane: shear about the horizon gives true perspective parallax
    const hs = scaleAt(1) - scaleAt(0);
    g.save(); g.transform(1, 0, (-pan * U * hs) / gH, 1, W / 2 - pan * U * scaleAt(0), hy);
    g.imageSmoothingQuality = 'medium'; g.drawImage(this.ground!, -GR * U, 0, GR * 2 * U, GD * gH);
    const gb = hy + GD * gH; this.water(g, U, gH, cur.practice, D, t); g.restore();
    if (gb < H) { g.fillStyle = css(mix(grade(hex('#1d3a1c'), 0.1, P), [20, 16, 13], D)); g.fillRect(0, gb - 1, W, H - gb + 1); }

    // plants, animals and invaders share one depth order
    const haze: [number, number][] = [[0.1, 0.36], [0.18, 0.24], [0.3, 0.14], [0.5, 0.06]]; let hz = 0;
    const gx = inv > 0.02 ? this.beasts : []; let bi = 0;
    const fauna = this.fauna(D, inv); let fi = 0;
    const flush = (d: number) => {
      while (bi < gx.length && gx[bi].d <= d) this.beast(g, gx[bi++], U);
      while (fi < fauna.length && fauna[fi][0] <= d) fauna[fi++][1]();
      while (hz < haze.length && haze[hz][0] <= d) { const [hd, a] = haze[hz++]; this.mist(g, hy + hd * gH, U, a * (1 + inv * 0.5), inv, D); }
    };
    for (const p of this.plants) {
      flush(p.d);
      const s = scaleAt(p.d), x = W / 2 + p.sx * U - pan * U * s, y = hy + p.d * gH;
      if (p.sp === 'sapling' && cur.lecture > 0.55 && p.d > 0.3 && Math.abs(p.sx) < 0.1) continue;
      const prog = p.by === 'lecture' ? cur.lecture : cur.practice;
      const v = p.at < 0 ? 1 : smooth((prog - p.at * 0.93) / p.span); if (v <= 0.01) { this.swell.set(p, 0); continue; }
      const was = this.swell.get(p); if (was !== undefined && was < 0.5 && v >= 0.5 && dt > 0 && Math.abs(x - W / 2) < W / 2) this.bloom(x, y, U * s * 0.5 * p.size); this.swell.set(p, v);
      const tree = p.kind === 'tree', hpx = tree ? U * 1.06 * p.size * s : U * 0.17 * p.size * s;
      if (x + hpx * 0.6 < 0 || x - hpx * 0.6 > W || y - hpx > H) continue;
      // saplings of today are small at first and thicken with the day
      const size = hpx * (0.3 + 0.7 * v), wide = 0.8 + 0.2 * v, a = clamp(v * 5);
      const worry = inv * 0.34 * (0.4 + 0.6 * Math.sin(p.ph * 3) ** 2);
      const hit = clamp((D * 1.28 - p.harm * 0.82) / 0.46 + worry);
      const wind = Math.sin(t * 0.9 + p.ph + p.sx * 3) * 0.6 + Math.sin(t * 2.3 + p.ph * 2) * 0.25;
      const sway = wind * (tree ? 0.012 : 0.05) * (1 + inv);
      if (tree) this.shade(g, x, y, size * 0.4 * (1 - hit * 0.5), s, 0.5 * a);
      if (hit <= 0.02) { const q = this.sprite(p, 'healthy'); if (q) this.put(g, q, x, y, size, sway, a, p.flip, wide); continue; }
      if (hit < 0.6) {
        const k = hit / 0.6, w = this.sprite(p, 'withered'), q = this.sprite(p, 'healthy');
        if (w) this.put(g, w, x, y, size, sway, a * clamp(k * 3), p.flip, wide); if (q) this.put(g, q, x, y, size, sway, a * (w ? 1 - smooth(k) : 1), p.flip, wide);
      } else {
        const k = (hit - 0.6) / 0.4, w = this.sprite(p, 'withered'), q = tree ? this.sprite(p, 'dead') : null;
        if (q) this.put(g, q, x, y, size, sway * 0.4, a * clamp(k * 3), p.flip, wide); if (w) this.put(g, w, x, y, size * (tree ? 1 : 1 - k * 0.45), sway * 0.6, a * (tree ? 1 - smooth(k) : 1 - k * 0.7), p.flip, wide);
      }
    }
    flush(9); g.globalAlpha = 1;
    this.light(g, U, hy, t, D, inv); this.front(g, U, t, D, inv); this.motes(g, U, hy, t, dt, D, inv);
    if (inv > 0.02) { // the hour turns
      g.globalCompositeOperation = 'multiply'; g.fillStyle = css([124, 90, 118], 0.42 * inv); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; this.swarm(g, U, hy, t, inv);
    }
    if (D > 0.03) { g.globalCompositeOperation = 'multiply'; g.fillStyle = css([146, 126, 108], 0.5 * D); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
    if (this.wave >= 0) this.drawWave(g, U, hy);
    if (!this.vig) { const [c, q] = canvas(W / 4, H / 4), r = q.createRadialGradient(W / 8, H * 0.09, H * 0.1, W / 8, H * 0.08, Math.hypot(W, H) / 5); r.addColorStop(0, 'rgba(4,12,12,0)'); r.addColorStop(1, 'rgba(4,12,12,.42)'); q.fillStyle = r; q.fillRect(0, 0, W, H); this.vig = c; }
    g.drawImage(this.vig, 0, 0, W, H);
    if (!this.started && !this.queue.length) { this.started = true; this.onReady?.(); }
  }
  private shade(g: G, x: number, y: number, r: number, s: number, a: number) {
    if (!this.blot) { const [c, q] = canvas(64, 64), k = q.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, 'rgba(4,14,12,.85)'); k.addColorStop(0.5, 'rgba(4,14,12,.4)'); k.addColorStop(1, 'rgba(4,14,12,0)'); q.fillStyle = k; q.fillRect(0, 0, 64, 64); this.blot = c; }
    g.globalAlpha = a; g.drawImage(this.blot, x - r * 0.75, y - r * 0.17, r * 2, r * 0.38); g.globalAlpha = 1;
  }
  private blot: HTMLCanvasElement | null = null;
  private mist(g: G, y: number, U: number, a: number, inv: number, D: number) {
    const c = mix(mix(this.phase.haze, [92, 60, 92], inv * 0.6), [120, 108, 96], D * 0.4), h = U * 0.34, q = g.createLinearGradient(0, y - h, 0, y + U * 0.05);
    q.addColorStop(0, css(c, 0)); q.addColorStop(0.75, css(c, a)); q.addColorStop(1, css(c, 0)); g.globalAlpha = 1; g.fillStyle = q; g.fillRect(0, y - h, this.W, h + U * 0.05);
  }
  private water(g: G, U: number, gH: number, pr: number, D: number, t: number) {
    const f = (0.34 + 0.62 * smooth(pr * 1.15)) * (1 - 0.65 * D), P = this.phase, N = 34, path = () => {
      g.beginPath();
      for (let i = 0; i <= N; i++) { const d = (i / N) * GD, s = scaleAt(d); g.lineTo((riverX(d) - riverW(d) * f + Math.sin(i * 1.7) * 0.006 * s) * U, d * gH); }
      for (let i = N; i >= 0; i--) { const d = (i / N) * GD, s = scaleAt(d); g.lineTo((riverX(d) + riverW(d) * f + Math.sin(i * 2.1) * 0.006 * s) * U, d * gH); } g.closePath();
    };
    g.save(); path(); const sky = P.sky, deep = mix(grade(hex('#17403f'), 0.3, P), [52, 44, 36], D * 0.7), q = g.createLinearGradient(0, 0, 0, GD * gH);
    q.addColorStop(0, css(mix(sky[3][1], P.haze, 0.3))); q.addColorStop(0.16, css(mix(sky[2][1], deep, 0.22))); q.addColorStop(0.5, css(mix(sky[1][1], deep, 0.55))); q.addColorStop(1, css(mix(sky[0][1], deep, 0.72)));
    g.globalAlpha = 0.94; g.fillStyle = q; g.fill(); g.clip();
    g.fillStyle = css(mix(grade(hex('#12301d'), 0.1, P), [40, 32, 26], D)); g.globalAlpha = 0.13; // banks and trees darken the edges
    for (const k of [0.86, 0.68, 0.5, 0.34, 0.2, 0.09]) for (const sd of [-1, 1]) {
      g.beginPath();
      for (let i = 0; i <= N; i++) { const d = (i / N) * GD; g.lineTo((riverX(d) + sd * riverW(d) * f * 1.1) * U, d * gH); }
      for (let i = N; i >= 0; i--) { const d = (i / N) * GD; g.lineTo((riverX(d) + sd * riverW(d) * f * (1 - k)) * U + Math.sin(i * 0.9 + t * 0.9 + k * 9) * riverW(d) * U * 0.05, d * gH); }
      g.fill();
    }
    g.lineCap = 'round';
    for (let i = 0; i < 74; i++) { // moving glints
      const u = (i * 0.618034) % 1, d = (((i * 0.0371 + t * 0.018 * (1 + (i % 3) * 0.3)) % 1) ** 1.2) * 1.55, s = scaleAt(d), y = d * gH, x = (riverX(d) + (u * 2 - 1) * riverW(d) * f * 0.8) * U, L = (6 + (i % 5) * 5) * s * (U / 540), tw = Math.sin(t * 1.7 + i * 2.4);
      if (tw < -0.2) continue; g.globalAlpha = 0.16 + 0.4 * tw * (1 - D * 0.7) * (tw > 0 ? 1 : 0); g.strokeStyle = css(i % 4 ? mix(sky[2][1], [255, 255, 255], 0.35) : P.glow); g.lineWidth = Math.max(0.6, 1.7 * s); g.beginPath(); g.moveTo(x - L, y); g.quadraticCurveTo(x, y - 1.5 * s, x + L, y); g.stroke();
    }
    g.restore(); g.globalAlpha = 0.35; g.strokeStyle = css(mix(sky[2][1], [255, 255, 255], 0.3)); g.lineWidth = 1; path(); g.stroke(); g.globalAlpha = 1;
  }
  private fauna(D: number, inv: number): [number, () => void][] {
    const { g, cur, t, phase: P } = this, U = this.U(), hy = this.cam.horizon * this.H, out: [number, () => void][] = [], calm = clamp(1 - inv * 2.4) * clamp(1.5 - D * 3.4);
    if (calm <= 0.02) return out;
    const add = (need: number, sx: number, d: number, k: number, flip: boolean, f: () => void) => {
      const v = smooth((cur.practice * 0.65 + cur.lecture * 0.35 - need) / 0.06) * calm; if (v <= 0.01) return;
      out.push([d, () => { const s = scaleAt(d), x = this.W / 2 + sx * U - this.cam.pan * U * s, y = hy + d * GH * U, z = (U * s * k) / 100; if (x < -80 || x > this.W + 80) return; this.shade(g, x, y, 42 * z, s, 0.6 * v); g.save(); g.globalAlpha = v; g.translate(x, y); g.scale(flip ? -z : z, z); f(); g.restore(); }]);
    };
    const r = rng(hash(this.goal.day)), o = (r() - 0.5) * 0.06, gz = (p: number) => smooth(Math.sin(t * 0.21 + p) * 1.6 + 0.5);
    add(0.46, -0.2 + o, 0.33, 0.25, false, () => deer(g, t, gz(0), 0, P, true)); add(0.62, -0.1 + o, 0.26, 0.22, true, () => deer(g, t + 3, gz(2.2), 0, P, false));
    add(0.24, 0.19 - o, 0.62, 0.2, false, () => rabbit(g, t, smooth(Math.sin(t * 0.3) * 4 - 3), P)); add(0.3, 0.28 - o, 0.68, 0.17, true, () => rabbit(g, t + 2, 0, P));
    add(0.8, 0.21 + o, 0.44, 0.2, false, () => fox(g, t, P));
    return out.sort((a, b) => a[0] - b[0]);
  }
  private flock(g: G, U: number, hy: number, t: number, a: number) {
    if (this.phase.night > 0.9 || a <= 0) return; const n = 3 + Math.round(this.cur.lecture * 8), span = this.W + 260, x0 = ((t * 15) % span) - 130; g.globalAlpha = clamp(a) * 0.75; const c = css(mix(this.phase.sky[0][1], [20, 28, 34], 0.7));
    for (let i = 0; i < n; i++) { const k = (i + 1) >> 1, s = i % 2 ? 1 : -1; g.save(); g.translate(x0 - k * 21 + Math.sin(t * 0.7 + i) * 4, hy - U * 0.42 + s * k * 9 + Math.sin(t * 0.5 + i * 2) * 4); g.scale(0.55, 0.55); bird(g, t * 6 + i * 1.3, c); g.restore(); } g.globalAlpha = 1;
  }
  private light(g: G, U: number, hy: number, t: number, D: number, inv: number) {
    const P = this.phase, k = (P.name === 'night' ? 0.3 : P.name === 'dusk' ? 0.55 : 1) * (1 - D * 0.65) * (1 - inv * 0.85); if (k < 0.04) return;
    const ox = this.W / 2 + P.orb.x * Math.min(this.W, U * 0.9) - U * 0.34, oy = hy - U * 0.95; g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) { // each shaft is a few nested wedges, so its edges stay soft
      const a0 = 0.66 + i * 0.15 + Math.sin(t * 0.06 + i) * 0.02, w = 0.034 + (i % 3) * 0.014, L = U * 1.75, al = (0.05 + 0.035 * Math.sin(t * 0.33 + i * 1.9)) * k; if (al < 0.008) continue;
      const q = g.createRadialGradient(ox, oy, U * 0.45, ox, oy, L); q.addColorStop(0, css(P.glow, 0)); q.addColorStop(0.35, css(P.glow, al)); q.addColorStop(0.7, css(P.glow, al * 0.6)); q.addColorStop(1, css(P.glow, 0)); g.fillStyle = q;
      for (const f of [1.6, 1.15, 0.75, 0.4]) { g.beginPath(); g.moveTo(ox + Math.cos(a0 - w * f) * U * 0.4, oy + Math.sin(a0 - w * f) * U * 0.4); g.lineTo(ox + Math.cos(a0 - w * f) * L, oy + Math.sin(a0 - w * f) * L); g.lineTo(ox + Math.cos(a0 + w * f) * L, oy + Math.sin(a0 + w * f) * L); g.lineTo(ox + Math.cos(a0 + w * f) * U * 0.4, oy + Math.sin(a0 + w * f) * U * 0.4); g.globalAlpha = 0.42; g.fill(); }
    }
    g.globalAlpha = 1;
    const q = g.createRadialGradient(ox, oy, 0, ox, oy, U * 1.2); q.addColorStop(0, css(P.glow, 0.24 * k)); q.addColorStop(1, css(P.glow, 0)); g.fillStyle = q; g.fillRect(0, 0, this.W, this.H); g.globalCompositeOperation = 'source-over';
  }
  private front(g: G, U: number, t: number, D: number, inv: number) { // out-of-focus foreground
    const v = 0.35 + 0.65 * this.cur.practice, st: State = D > 0.6 ? 'withered' : 'healthy', base = Math.min(this.H, this.cam.horizon * this.H + 1.32 * GH * U);
    const items: [Ground, number, number, number][] = [['fern', -0.44, 0.46, 0], ['grass', -0.25, 0.3, 1], ['grass', 0.27, 0.32, 0], ['fern', 0.47, 0.5, 1], ['grass', -0.72, 0.4, 1], ['fern', 0.8, 0.5, 0]];
    for (const [sp, x, z, vv] of items) { const s = this.sprite({ kind: 'ground', sp, v: vv } as Plant, st); if (!s) continue; const X = this.W / 2 + clamp(x * U, -this.W * 0.62, this.W * 0.62) - this.cam.pan * U * 1.5 * 0.4; this.put(g, s, X, base + U * 0.07, U * z * (0.6 + 0.4 * v), Math.sin(t * 0.8 + x * 5) * 0.04 * (1 + inv), 0.92, false, 1, 2); } g.globalAlpha = 1;
  }
  private bloom(x: number, y: number, h: number) { for (let i = 0; i < 12; i++) this.parts.push({ x: x + (Math.random() - 0.5) * h * 0.7, y: y - Math.random() * h, vx: (Math.random() - 0.5) * 14, vy: -8 - Math.random() * 22, life: -Math.random() * 0.4, max: 1.4 + Math.random(), r: 1 + Math.random() * 1.6, k: 'spark', c: Math.random() < 0.5 ? '#ffe9a8' : '#cfeb97' }); }
  private motes(g: G, U: number, hy: number, t: number, dt: number, D: number, inv: number) {
    const P = this.phase, W = this.W, calm = (1 - inv) * clamp(1 - D * 1.3), n = this.reduced ? 10 : 34;
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) { // pollen by day, fireflies by night
      const a = i * 2.399, fx = ((i * 0.618) % 1) * W + Math.sin(t * 0.23 + a) * 34, fy = hy + (((i * 0.381) % 1) - 0.25) * U * 0.62 + Math.cos(t * 0.31 + a * 2) * 24, pulse = Math.sin(t * (P.night > 0.3 ? 1.1 : 0.5) + a * 3);
      const al = clamp(pulse) * calm * (P.night > 0.3 ? 0.95 : 0.42) * (P.night > 0.3 ? 0.3 + 0.7 * this.cur.practice : 1); if (al < 0.03) continue;
      const R = P.night > 0.3 ? 7 + (i % 3) * 2.5 : 2.6; this.spark(g, fx, fy, R, P.night > 0.3 ? 1 : 0, al);
    }
    g.globalCompositeOperation = 'source-over';
    const leafy = this.biome.trees[0] === 'cherry' ? '#f6c3cf' : this.season === 'autumn' || this.biome.trees[0] === 'maple' ? '#d98b35' : '';
    if (!this.reduced && leafy && calm > 0.3 && this.parts.length < 120 && Math.random() < dt * 5 * this.cur.lecture) this.parts.push({ x: Math.random() * W, y: hy - U * 0.4, vx: 12 + Math.random() * 14, vy: 20 + Math.random() * 18, life: 0, max: 9, r: 2.4 + Math.random() * 1.6, k: 'leaf', c: css(grade(hex(leafy), 0.8, P)) });
    if (!this.reduced && D > 0.25 && this.parts.length < 120 && Math.random() < dt * 14 * D) this.parts.push({ x: Math.random() * W, y: hy + Math.random() * U * 0.5, vx: 9 + Math.random() * 12, vy: -9 - Math.random() * 14, life: 0, max: 6, r: 0.8 + Math.random() * 1.4, k: 'ash', c: Math.random() < 0.14 ? '#f0955a' : '#a99d8e' });
    const B = clamp(this.cur.practice * 1.3 - 0.15) * calm; if (P.night < 0.9 && B > 0) for (let i = 0; i < Math.round(7 * B); i++) { const x = W / 2 + Math.sin(t * 0.17 + i * 2.1) * W * 0.4 + Math.sin(t * 1.3 + i) * 13, y = hy + U * (0.16 + (i % 4) * 0.07) + Math.sin(t * 0.9 + i * 1.7) * 22; g.save(); g.translate(x, y); g.rotate(Math.sin(t + i) * 0.4); const z = 0.5 + (i % 3) * 0.14; g.scale(z, z); butterfly(g, t + i * 0.37, [hex('#f3b13c'), hex('#8fb7ee'), hex('#f7efdc'), hex('#e58a5a')][i % 4], P); g.restore(); }
    this.parts = this.parts.filter((p) => {
      p.life += dt; if (p.life > p.max) return false; if (p.life < 0) return true;
      p.x += (p.vx + Math.sin(t * 2 + p.r * 9) * 9) * dt; p.y += p.vy * dt; const a = Math.sin((p.life / p.max) * 3.14);
      if (p.k === 'spark') { g.globalCompositeOperation = 'lighter'; this.spark(g, p.x, p.y, p.r * 4.2, 1, a); g.globalCompositeOperation = 'source-over'; } else { g.globalAlpha = a * 0.85; g.fillStyle = p.c; g.beginPath(); g.ellipse(p.x, p.y, p.r, p.r * (p.k === 'leaf' ? 0.5 + 0.4 * Math.sin(t * 3 + p.r * 7) ** 2 : 1), t + p.r * 5, 0, 7); g.fill(); g.globalAlpha = 1; } return true;
    });
  }
  private dot: HTMLCanvasElement[] = [];
  private spark(g: G, x: number, y: number, r: number, kind: number, a: number) {
    if (!this.dot.length) for (const c of [[255, 246, 214], [255, 222, 130]] as [number, number, number][]) { const [q, k] = canvas(48, 48), f = k.createRadialGradient(24, 24, 0, 24, 24, 24); f.addColorStop(0, css([255, 255, 240])); f.addColorStop(0.14, css(c, 0.9)); f.addColorStop(0.4, css(c, 0.22)); f.addColorStop(1, css(c, 0)); k.fillStyle = f; k.fillRect(0, 0, 48, 48); this.dot.push(q); }
    g.globalAlpha = a; g.drawImage(this.dot[kind], x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  }
  private beast(g: G, b: Beast, U: number) {
    const [x, y, s] = this.beastAt(b), move = b.flee > 0 || this.cur.invasion < Math.min(0.5, this.goal.invasion) || this.goal.invasion < 0.1 ? 1 : 0.35, z = (U * s * (b.k === 'stalker' ? 0.31 : 0.135) * b.size) / 100; if (x < -120 || x > this.W + 120) return;
    this.shade(g, x, y, z * (b.k === 'stalker' ? 46 : 34), s, 0.8); g.save(); g.globalAlpha = 1; g.translate(x, y); const face = b.flee > 0 ? -b.from : b.from; g.scale(face < 0 ? -z : z, z); if (b.k === 'stalker') stalker(g, this.t + b.seed, move, b.seed); else beetle(g, this.t + b.seed, move, b.seed); g.restore();
  }
  private swarm(g: G, U: number, hy: number, t: number, inv: number) {
    for (let i = 0; i < 7; i++) eyes(g, this.W / 2 + (((i * 0.618) % 1) - 0.5) * this.W * 0.94, hy - U * (0.005 + ((i * 0.37) % 1) * 0.05), U * 0.006, t, i * 1.9, inv * 0.8);
    g.fillStyle = css([24, 14, 26], 0.8 * inv); g.beginPath();
    for (let i = 0; i < 80; i++) { const a = t * (0.5 + (i % 5) * 0.13) + i * 1.7, R = U * (0.04 + ((i * 0.618) % 1) * 0.2), x = this.W * (0.5 + 0.2 * Math.sin(t * 0.16)) + Math.cos(a) * R * 1.5 + Math.sin(a * 2.3 + i) * 8, y = hy - U * 0.2 + Math.sin(a * 1.3 + i) * R * 0.6, w = 2.6 * Math.abs(Math.sin(t * 17 + i)) + 0.7; g.moveTo(x + w, y); g.ellipse(x, y, w, 1.2, a, 0, 7); } g.fill();
  }
  private drawWave(g: G, U: number, hy: number) {
    const w = this.wave, R = U * 1.5 * smooth(w), x = this.W / 2, y = hy + U * 0.25, a = (1 - w) ** 1.2; g.globalCompositeOperation = 'lighter';
    const q = g.createRadialGradient(x, y, Math.max(0, R * 0.55), x, y, R + 1); q.addColorStop(0, 'rgba(255,214,120,0)'); q.addColorStop(0.82, css([255, 214, 120], 0.5 * a)); q.addColorStop(1, 'rgba(255,214,120,0)'); g.fillStyle = q; g.fillRect(0, 0, this.W, this.H); g.globalCompositeOperation = 'source-over';
  }
}

import { RGB, Phase, hex, mix, css, grade, clamp } from './color';
type G = CanvasRenderingContext2D;

function shape(g: G, pts: number[], fill: string | CanvasGradient) { // closed smooth curve through points
  const n = pts.length / 2, P = (i: number): [number, number] => [pts[((i + n) % n) * 2], pts[((i + n) % n) * 2 + 1]];
  g.fillStyle = fill; g.beginPath(); g.moveTo(...P(0));
  for (let i = 0; i < n; i++) { const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); }
  g.fill();
}
function leg(g: G, x: number, y: number, up: number, low: number, a: number, b: number, w: number, col: string) {
  const kx = x + Math.sin(a) * up, ky = y + Math.cos(a) * up, fx = kx + Math.sin(b) * low, fy = ky + Math.cos(b) * low;
  g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.stroke();
  g.lineWidth = w * 0.58; g.beginPath(); g.moveTo(kx, ky); g.lineTo(fx, fy); g.stroke();
}

/** Deer, about 100 units tall, feet at 0,0, facing left. graze 0..1 lowers the head. */
export function deer(g: G, t: number, graze: number, walk: number, p: Phase, stag: boolean) {
  const lit = css(grade(hex('#a98158'), 0.9, p)), mid = css(grade(hex('#7c593a'), 0.45, p)), dk = css(grade(hex('#4a3020'), 0.1, p)), wh = css(grade(hex('#efe3cc'), 0.9, p));
  const w = (k: number) => Math.sin(t * 5 + k) * 0.35 * walk;
  for (const [x, k] of [[-19, 2], [25, 4.2]]) leg(g, x + 3, -44, 22, 23, w(k), w(k) * 0.4 + (x > 0 ? -0.12 : 0.05), 6, dk);
  const gr = g.createLinearGradient(0, -72, 0, -38); gr.addColorStop(0, lit); gr.addColorStop(0.55, mid); gr.addColorStop(1, dk);
  shape(g, [-27, -62, -12, -68, 12, -66, 31, -67, 37, -56, 31, -42, 10, -39, -14, -40, -29, -48], gr);
  for (const [x, k] of [[-21, 0], [29, 2.6]]) leg(g, x, -46, 23, 24, w(k), w(k) * 0.4 + (x > 0 ? -0.14 : 0.04), 7.2, mid);
  shape(g, [34, -64, 41, -60, 40, -50, 35, -53], wh);
  const hx = -41 - graze * 10, hy = -86 + graze * 72;
  g.strokeStyle = mid; g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.moveTo(-24, -56); g.quadraticCurveTo(-36, -70 + graze * 30, hx + 3, hy + 3); g.stroke();
  g.strokeStyle = lit; g.lineWidth = 5; g.beginPath(); g.moveTo(-28, -61); g.quadraticCurveTo(-40, -74 + graze * 30, hx, hy + 1); g.stroke();
  g.save(); g.translate(hx, hy); g.rotate(-0.25 - graze * 0.55);
  if (stag) { g.strokeStyle = css(grade(hex('#d9c39a'), 0.8, p)); for (const s of [-1, 1]) { g.lineWidth = 2; g.beginPath(); g.moveTo(1, -4); g.quadraticCurveTo(10 + s * 5, -16, 4 + s * 8, -32); g.moveTo(7 + s * 4, -14); g.lineTo(-4 + s * 4, -24); g.moveTo(7 + s * 6, -23); g.lineTo(15 + s * 5, -32); g.stroke(); } }
  shape(g, [6, -4, 14, -9 + Math.sin(t * 2) * 1.5, 15, -5, 8, 0], mid); shape(g, [5, -5, 0, -7, -10, -2, -17, 3, -15, 6, -5, 6, 5, 5], lit);
  g.fillStyle = dk; g.beginPath(); g.arc(-2, -1.6, 1.3, 0, 7); g.arc(-16, 3.5, 1.6, 0, 7); g.fill(); g.restore();
}
export function rabbit(g: G, t: number, hop: number, p: Phase) {
  const a = css(grade(hex('#b09a7c'), 0.9, p)), b = css(grade(hex('#6e5b46'), 0.3, p)), y = -Math.abs(Math.sin(t * 6)) * 9 * hop;
  g.save(); g.translate(0, y); const q = g.createLinearGradient(0, -24, 0, 0); q.addColorStop(0, a); q.addColorStop(1, b);
  shape(g, [-8, -14, 4, -21, 16, -16, 18, -4, 8, 0, -8, 0, -12, -6], q);
  g.fillStyle = css(grade([245, 240, 228], 1, p)); g.beginPath(); g.arc(18, -8, 4, 0, 7); g.fill();
  const tw = Math.sin(t * 1.7) > 0.93 ? 0.2 : 0; for (const [x, r] of [[-9, -0.1], [-5, 0.25 + tw]]) { g.save(); g.translate(x, -21); g.rotate(r); shape(g, [-2, 0, -3, -10, 0, -17, 3, -9, 2, 0], x < -6 ? a : b); g.restore(); }
  shape(g, [-4, -22, -11, -23, -18, -16, -15, -11, -5, -11, -1, -16], a); g.fillStyle = css(grade(hex('#1c130d'), 0, p)); g.beginPath(); g.arc(-11, -17.5, 1.4, 0, 7); g.fill(); g.restore();
}
export function fox(g: G, t: number, p: Phase) {
  const a = css(grade(hex('#e0873f'), 0.95, p)), b = css(grade(hex('#96431c'), 0.35, p)), k = css(grade(hex('#2a1a14'), 0.1, p)), w = css(grade(hex('#f3e8d6'), 0.95, p));
  const s = Math.sin(t * 1.2) * 4, q = g.createLinearGradient(0, -34, 0, -10); q.addColorStop(0, a); q.addColorStop(1, b);
  shape(g, [20, -22, 34, -20 + s, 52, -8 + s, 58, -2 + s, 44, -2 + s, 28, -10], q); shape(g, [50, -9 + s, 60, -1 + s, 49, -2 + s], w);
  for (const x of [-10, 17]) leg(g, x + 3, -18, 9, 9, 0.05, 0, 4, k);
  shape(g, [-16, -29, 4, -31, 22, -28, 24, -18, 8, -14, -12, -15], q); for (const x of [-12, 19]) leg(g, x, -18, 9, 9, 0, 0, 4.6, k);
  g.save(); g.translate(-18, -32); g.rotate(Math.sin(t * 0.6) * 0.12); shape(g, [5, -6, 9, -17, 0, -10], b); shape(g, [-1, -8, -3, -18, -8, -8], a); shape(g, [8, 0, 4, -9, -6, -9, -11, -2, -20, 4, -10, 7, 2, 7], a); shape(g, [2, 7, -8, 2, -19, 4, -10, 8], w);
  g.fillStyle = k; g.beginPath(); g.arc(-7, -2.5, 1.3, 0, 7); g.arc(-19, 4, 1.7, 0, 7); g.fill(); g.restore();
}
export function bird(g: G, flap: number, col: string) {
  const u = Math.sin(flap) * 7; g.strokeStyle = col; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-11, -u); g.quadraticCurveTo(-5, -u * 0.6 - 3, 0, 0); g.quadraticCurveTo(5, -u * 0.6 - 3, 11, -u); g.stroke();
}
export function butterfly(g: G, t: number, c: RGB, p: Phase) {
  const w = 0.25 + Math.abs(Math.sin(t * 9)) * 0.75;
  for (const s of [-1, 1]) { g.save(); g.scale(s * w, 1); shape(g, [0, 0, 5, -8, 11, -8, 10, -1, 3, 2], css(grade(c, 1, p))); shape(g, [0, 1, 7, 2, 7, 8, 2, 7], css(grade(mix(c, [60, 30, 20], 0.35), 0.8, p))); g.restore(); }
  g.strokeStyle = '#1a1410'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, -4); g.lineTo(0, 6); g.stroke();
}

/* ---- invaders: the Hollow. Dark bodies, ember seams, thorn crowns. ---- */
const INK = hex('#140d18'), RIM = hex('#b98ac0'), EMBER = hex('#ff8a3c');
function glow(g: G, x: number, y: number, r: number, c: RGB, a: number) {
  const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, css(c, a)); q.addColorStop(0.35, css(c, a * 0.35)); q.addColorStop(1, css(c, 0)); g.globalCompositeOperation = 'lighter'; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over';
}
/** Thorn stalker, about 120 units tall, facing left. */
export function stalker(g: G, t: number, walk: number, seed: number) {
  const ink = css(INK), back = css(mix(INK, RIM, 0.28)), w = (k: number) => Math.sin(t * 3.4 + k) * 0.42 * walk;
  for (const [x, k] of [[-24, 1.8], [30, 4.4]]) leg(g, x + 5, -52, 27, 30, w(k) - 0.12, w(k) * 0.5 + 0.22, 7, back);
  const breathe = Math.sin(t * 1.6 + seed) * 1.5;
  const q = g.createLinearGradient(0, -92, 0, -42); q.addColorStop(0, css(RIM)); q.addColorStop(0.16, css(mix(INK, RIM, 0.35))); q.addColorStop(0.5, ink);
  shape(g, [-36, -74, -24, -90 - breathe, -6, -82, 14, -78, 36, -72, 44, -58, 34, -47, 8, -52, -16, -44, -35, -54], q);
  for (let i = 0; i < 9; i++) { const x = -26 + i * 8, h = 9 + ((i * 7 + seed) % 5) * 3; g.fillStyle = css(mix(INK, RIM, 0.45)); g.beginPath(); g.moveTo(x - 3, -82 + i * 1.4); g.lineTo(x + 5, -84 - h + i * 1.2); g.lineTo(x + 4, -79 + i * 1.4); g.fill(); }
  g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(42, -62); g.bezierCurveTo(62, -62, 66, -40 + breathe * 3, 80, -46 + breathe * 4); g.stroke();
  for (const [x, k] of [[-28, 0], [36, 2.8]]) leg(g, x, -54, 28, 31, w(k) - 0.1, w(k) * 0.5 + 0.2, 8.5, ink);
  g.save(); g.translate(-47, -80 + breathe); g.rotate(Math.sin(t * 0.9 + seed) * 0.08);
  g.strokeStyle = css(mix(INK, RIM, 0.5)); g.lineCap = 'round';
  for (const s of [-1, 1]) { g.lineWidth = 3; g.beginPath(); g.moveTo(3, -8); g.bezierCurveTo(8 + s * 10, -22, -2 + s * 16, -34, 4 + s * 22, -50); g.stroke(); g.lineWidth = 2; g.beginPath(); g.moveTo(6 + s * 8, -22); g.lineTo(-6 + s * 8, -34); g.moveTo(3 + s * 14, -33); g.lineTo(14 + s * 12, -42); g.stroke(); }
  shape(g, [12, -8, 0, -12, -14, -4, -29, 6, -26, 11, -12, 10, 2, 14, 15, 10], q); g.restore();
  const a = 0.75 + Math.sin(t * 2.3 + seed) * 0.2; g.fillStyle = css([255, 214, 150], 1); g.beginPath(); g.ellipse(-55, -82 + breathe, 3, 1.7, 0.4, 0, 7); g.fill(); glow(g, -55, -82 + breathe, 24, EMBER, a);
  for (let i = 0; i < 4; i++) glow(g, -10 + i * 11, -68 + (i % 2) * 5, 7, EMBER, 0.3 * a);
}
/** Blight beetle seen from a low three-quarter view, about 60 units long, facing left. */
export function beetle(g: G, t: number, walk: number, seed: number) {
  for (let i = 0; i < 6; i++) { const sd = i % 2 ? 1 : -1, row = i >> 1, ph = Math.sin(t * 13 + ((row + (i % 2)) % 2) * 3.14) * walk, x = -10 + row * 11, kx = x + (row - 1) * 5 + ph * 4, up = sd < 0 ? -20 : -13; g.strokeStyle = sd < 0 ? css(mix(INK, RIM, 0.3)) : css(INK); g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, -11); g.lineTo(kx, up); g.lineTo(kx + (row - 1) * 7 + ph * 5, sd < 0 ? -5 : 2); g.stroke(); }
  const q = g.createRadialGradient(-2, -26, 2, 6, -12, 32); q.addColorStop(0, '#a989a8'); q.addColorStop(0.25, '#584060'); q.addColorStop(0.75, css(INK)); q.addColorStop(1, '#08050a');
  shape(g, [-12, -16, -4, -27, 12, -29, 27, -20, 30, -9, 18, -4, -2, -4, -13, -8], q);
  g.strokeStyle = css(EMBER, 0.75 + Math.sin(t * 3 + seed) * 0.2); g.lineWidth = 1.3; g.beginPath(); g.moveTo(-11, -15); g.quadraticCurveTo(8, -23, 30, -11); g.moveTo(4, -28); g.quadraticCurveTo(9, -16, 5, -5); g.moveTo(16, -27); g.quadraticCurveTo(22, -16, 18, -5); g.stroke();
  shape(g, [-11, -18, -20, -16, -25, -10, -20, -5, -11, -6], css(mix(INK, RIM, 0.2)));
  g.strokeStyle = css(INK); g.lineWidth = 2.6; g.beginPath(); g.moveTo(-23, -8); g.quadraticCurveTo(-34, -7, -32, 1); g.moveTo(-23, -12); g.quadraticCurveTo(-37, -14, -38, -5); g.stroke();
  g.fillStyle = '#ffd9a0'; g.beginPath(); g.arc(-20, -12, 1.7, 0, 7); g.fill(); glow(g, -20, -12, 11, EMBER, 0.75); glow(g, 8, -18, 20, EMBER, 0.16);
}
export function eyes(g: G, x: number, y: number, s: number, t: number, seed: number, a: number) {
  const blink = clamp(Math.abs(Math.sin(t * 0.7 + seed)) * 9, 0.05, 1);
  for (const d of [-1, 1]) { g.fillStyle = css([255, 205, 140], a); g.beginPath(); g.ellipse(x + d * s, y, s * 0.42, s * 0.24 * blink, d * 0.3, 0, 7); g.fill(); }
  glow(g, x, y, s * 5, EMBER, 0.4 * a * blink);
}

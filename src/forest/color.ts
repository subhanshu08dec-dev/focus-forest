export type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };

export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}

export type PhaseName = 'dawn' | 'day' | 'golden' | 'dusk' | 'night';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export interface Phase {
  name: PhaseName;
  sky: [number, RGB][];
  haze: RGB;
  amb: RGB;   // multiplies shaded colour (255 = unchanged)
  sun: RGB;   // multiplies lit colour
  lift: RGB;  // added light on highlights
  glow: RGB;
  orb: { x: number; y: number; r: number; color: RGB };
  night: number;
}
const P = (name: PhaseName, sky: [number, string][], haze: string, amb: string, sun: string, lift: string, glow: string, orb: [number, number, number, string], night: number): Phase => ({
  name, sky: sky.map(([s, c]) => [s, hex(c)]), haze: hex(haze), amb: hex(amb), sun: hex(sun), lift: hex(lift), glow: hex(glow),
  orb: { x: orb[0], y: orb[1], r: orb[2], color: hex(orb[3]) }, night,
});
export const PHASES: Record<PhaseName, Phase> = {
  dawn: P('dawn', [[0, '#5d7f96'], [0.45, '#b9b7ae'], [0.78, '#f0c79c'], [1, '#f7dcb4']], '#d9c9b0', '#8ea2a6', '#ffe7c4', '#2a1c08', '#ffd9a0', [-0.24, 0.5, 0.034, '#fff6e2'], 0),
  day: P('day', [[0, '#4d93ad'], [0.5, '#93c1c6'], [0.85, '#d3e2cf'], [1, '#f0eccb']], '#c6dcc0', '#b8ccc2', '#fffbe0', '#262206', '#fff3c4', [-0.26, 0.6, 0.032, '#fffdf2'], 0),
  golden: P('golden', [[0, '#47708a'], [0.4, '#b79c84'], [0.75, '#f2b469'], [1, '#fbd793']], '#e2b981', '#9a8a86', '#ffd79a', '#3a2205', '#ffc571', [-0.2, 0.5, 0.04, '#fff3d4'], 0),
  dusk: P('dusk', [[0, '#1d2f4b'], [0.4, '#4a4f6d'], [0.75, '#a86f66'], [1, '#dd9a6b']], '#80697a', '#5c6788', '#c79b95', '#1d0f0c', '#f0a070', [-0.32, 0.06, 0.05, '#ffd2a0'], 0.45),
  night: P('night', [[0, '#071426'], [0.45, '#10294060'.slice(0, 7)], [0.8, '#1f4557'], [1, '#34636b']], '#2b5560', '#2f4a66', '#8fb6bf', '#061018', '#9fd0d6', [0.2, 0.66, 0.034, '#eef4e6'], 1),
};
export function phaseAt(hour: number): PhaseName {
  if (hour >= 5 && hour < 7.5) return 'dawn';
  if (hour >= 7.5 && hour < 16) return 'day';
  if (hour >= 16 && hour < 18.25) return 'golden';
  if (hour >= 18.25 && hour < 19.5) return 'dusk';
  return 'night';
}
export function seasonOf(month: number): Season {
  return month < 2 || month === 11 ? 'winter' : month < 5 ? 'spring' : month < 8 ? 'summer' : 'autumn';
}
/** Light a base colour for the current phase. lit: 0 = deep shade, 1 = full sun. */
export function grade(c: RGB, lit: number, p: Phase): RGB {
  if (p.night) { const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; c = mix(c, [l, l, l], p.night * 0.42); }
  const m = mix(p.amb, p.sun, clamp(lit));
  const k = clamp(lit) * clamp(lit);
  return [
    clamp((c[0] * m[0]) / 255 + p.lift[0] * k, 0, 255),
    clamp((c[1] * m[1]) / 255 + p.lift[1] * k, 0, 255),
    clamp((c[2] * m[2]) / 255 + p.lift[2] * k, 0, 255),
  ];
}

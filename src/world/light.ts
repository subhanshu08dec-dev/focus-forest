import { hex, mix3, V3 } from './geo';
import { lerp, clamp } from './rand';
export interface Light { dir: V3; sun: V3; sky: V3; gnd: V3; fog: V3; night: number; ray: number; exp: number }
const K = (h: number, el: number, az: number, sun: string, si: number, sky: string, ki: number, gnd: string, fog: string, night: number, ray: number, exp: number) => ({ h, el, az, sun: hex(sun).map((v) => v ** 2.2 * si) as V3, sky: hex(sky).map((v) => v ** 2.2 * ki) as V3, gnd: hex(gnd).map((v) => v ** 2.2 * ki) as V3, fog: hex(fog).map((v) => v ** 2.2) as V3, night, ray, exp });
const KEYS = [
  K(0, 48, -2.5, '#b4ccff', 1.9, '#6684bf', 1.0, '#3a4c5c', '#22365a', 1, 0.1, 1.05),
  K(4.6, 40, -2.5, '#b4ccff', 1.7, '#6e8abb', 0.95, '#3c4c5a', '#2a3f60', 1, 0.1, 1.05),
  K(6, 17, -2.2, '#ffc489', 2.9, '#a9b7d6', 0.6, '#8d7458', '#e6c8a4', 0.1, 0.8, 1),
  K(8, 34, -2.3, '#ffe2ae', 3.7, '#b9d3ee', 0.72, '#8f8058', '#dfe0c0', 0, 0.9, 1),
  K(12, 54, -2.5, '#fff3d6', 3.9, '#c3dcf5', 0.8, '#94885e', '#d5e0c8', 0, 0.55, 1),
  K(16, 36, -2.4, '#ffe0a4', 3.8, '#bcd0e6', 0.72, '#93805a', '#e3d9b0', 0, 0.9, 1),
  K(17.8, 17, -2.2, '#ffbf82', 3.3, '#b3aecb', 0.68, '#8a6f58', '#ecc39a', 0.1, 1, 1),
  K(19, 12, -2.2, '#ffb091', 1.5, '#8a8fc0', 0.72, '#5c5870', '#8a6f86', 0.6, 0.35, 1.05),
  K(20.2, 46, -2.5, '#b4ccff', 1.9, '#6684bf', 1.0, '#3a4c5c', '#22365a', 1, 0.1, 1.05),
  K(24, 48, -2.5, '#b4ccff', 1.9, '#6684bf', 1.0, '#3a4c5c', '#22365a', 1, 0.1, 1.05),
];
export function lightAt(hour: number, menace: number): Light {
  let i = 0; while (i + 2 < KEYS.length && KEYS[i + 1].h <= hour) i++; const a = KEYS[i], b = KEYS[i + 1], t = clamp((hour - a.h) / (b.h - a.h)), q = lerp(a.el, b.el, t) * 0.01745, z = lerp(a.az, b.az, t), M = (x: V3, y: V3, m: string, k: number) => mix3(mix3(x, y, t), hex(m).map((v) => v ** 2.2 * k) as V3, menace * 0.5);
  return { dir: [Math.sin(z) * Math.cos(q), Math.sin(q), Math.cos(z) * Math.cos(q)], sun: M(a.sun, b.sun, '#d9a6b4', 1.7), sky: M(a.sky, b.sky, '#8a6aa8', 0.6), gnd: M(a.gnd, b.gnd, '#5a3a4a', 0.5), fog: M(a.fog, b.fog, '#5f3f5c', 1), night: lerp(a.night, b.night, t), ray: lerp(a.ray, b.ray, t) * (1 - menace * 0.8), exp: lerp(a.exp, b.exp, t) };
}

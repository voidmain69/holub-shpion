// Постріли й вибухи: рух із гри, а клуби — з рваними краями, і їх зносить вітром.
import * as THREE from 'three/webgpu';
import { attribute, smoothstep, texture, uv, varying, vec3, float, mix } from 'three/tsl';
import { Shots as Base } from 'base:shots.js';
import { live, wx, U } from './weather.js';
import { noise } from './sdf.js';
import { N } from './night.js';
let tex; export function smoke() { if (tex) return tex; const N = 128, d = new Uint8Array(N * N * 4), fb = (x, y) => noise(x, y, 3) * 0.55 + noise(x * 2.1, y * 2.1, 7) * 0.3 + noise(x * 4.3, y * 4.3, 1) * 0.18 + noise(x * 9, y * 9, 5) * 0.08; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1, r = Math.hypot(x, y), n = fb(x * 2.3 + 5, y * 2.3 + 5), a = Math.max(0, Math.min(1, (0.86 - r + n * 0.75) * 1.5)) * Math.max(0, 1 - r ** 6), l = 0.72 + n * 0.55 + (fb(x * 2.3 + 5.12, y * 2.3 + 5.16) - n) * 1.6; d.set([l * 255, l * 255, l * 255].map((v) => Math.max(60, Math.min(255, v))), (j * N + i) * 4); d[(j * N + i) * 4 + 3] = a * a * (3 - 2 * a) * 255; } tex = new THREE.DataTexture(d, N, N); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; return tex; }
export { LOOK } from 'base:shots.js';
export class Shots extends Base {
  constructor(...a) { super(...a); live.w && (live.w.shots = this); const m = this.m.material, f = varying(attribute('fade', 'float')), t = texture(smoke(), uv()), soft = smoothstep(0.15, 1, uv().sub(0.5).length().mul(2)).oneMinus(), glow = f.lessThan(0); m.opacityNode = glow.select(soft, t.a).mul(f.abs()); m.colorNode = glow.select(vec3(2.6), vec3(t.r.mul(mix(float(1), float(0.78), U.over)).mul(N.night.mul(-0.8).add(1)))); m.needsUpdate = true; }
  update(dt) { const x = wx.vx * dt * 0.45, z = wx.vz * dt * 0.45; for (const L of [this.s, this.b]) for (const p of L) if (!p.glow && p.t > 0.15) { const k = Math.min(1, p.t); p.x += x * k; p.z += z * k; } super.update(dt); }
}

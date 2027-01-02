// Автоекспозиція: око звикає до темного провулка й до відкритого неба. Міряємо кадр до тональної кривої,
// тож власна поправка на вимір не впливає й яскравість не гойдається.
import * as THREE from 'three/webgpu';
import { float, luminance, texture, uv, vec2, vec4 } from 'three/tsl';
import { wx } from './weather.js';

const W = 32, H = 16, EVERY = 160;
export class Meter {
  constructor(r, src) {
    this.r = r; this.k = 1; this.to = 1; this.at = 0; this.t = performance.now(); this.busy = false; this.rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    let s = float(0); for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) s = s.add(luminance(texture(src, uv().add(vec2((x - 1) / 3 / W, (y - 1) / 3 / H))).rgb).clamp(0.0005, 8).log2()); const m = new THREE.NodeMaterial(); m.fragmentNode = vec4(s.div(9), 0, 0, 1); m.depthTest = m.depthWrite = false; this.q = new THREE.QuadMesh(m);
    this.w = []; let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (x + 0.5) / W * 2 - 1, b = (y + 0.5) / H * 2 - 1, k = Math.exp(-1.6 * (a * a + b * b)); this.w.push(k); n += k; } this.w = this.w.map((k) => k / n);
  }
  step() { // до світла звикаємо швидше, ніж до темряви
    const n = performance.now(), dt = Math.min(0.1, (n - this.t) / 1000); this.t = n; const a = Math.log2(this.k), b = Math.log2(this.to); this.k = 2 ** (a + (b - a) * (1 - Math.exp(-(b < a ? 3.2 : 1.3) * dt))); return this.k;
  }
  read() {
    const n = performance.now(); if (this.busy || n < this.at) return; this.at = n + EVERY; this.busy = true; const r = this.r; r.setRenderTarget(this.rt); this.q.render(r); r.setRenderTarget(null);
    r.readRenderTargetPixelsAsync(this.rt, 0, 0, W, H).then((d) => { const half = d instanceof Uint16Array, row = Math.round(d.length / H); let s = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = d[y * row + x * 4]; s += (half ? THREE.DataUtils.fromHalfFloat(v) : v) * this.w[y * W + x]; } if (Number.isFinite(s)) { this.ev = s; this.to = this.want(s); } this.busy = false; }, (e) => { console.warn('експозиція', e.message); this.at = Infinity; this.to = 1; });
  }
  want(ev) { const ref = -2.5 - 2.1 * wx.night + 0.4 * wx.fog; return 2 ** Math.max(-0.6, Math.min(1, (ref - ev) * 0.7)); }
}

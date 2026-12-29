import * as THREE from 'three/webgpu';
import { attribute, uv, smoothstep, texture, varying } from 'three/tsl';
import { Q } from './view.js';
import { WEAPON_IDS } from '../../shared/config.js';

// Вигляд пострілу: дим, гільзи, іскри, уламки кольору поверхні. Усі м'які клуби — один InstancedMesh (один draw call).
const MAX = 140, BIG = 190, TW = new THREE.Quaternion(), ZZ = new THREE.Vector3(0, 0, 1), M = new THREE.Matrix4(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), D = new THREE.Vector3(), N = new THREE.Vector3(), R = new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a), few = (n) => Math.max(1, Math.round(n * Q.fx));
// smoke — скільки клубів, puff — їхній розмір, shell — [довжина, товщина, колір]
export const LOOK = {
  pistol: { flash: 0.85, smoke: 2, puff: 0.42, shell: [0.1, 0.045, 0xe0ab3e] }, smg: { flash: 0.95, smoke: 1, puff: 0.42, shell: [0.1, 0.045, 0xe0ab3e] },
  shotgun: { flash: 1.7, smoke: 5, puff: 0.7, shell: [0.17, 0.075, 0xd0402c] }, rifle: { flash: 1.2, smoke: 2, puff: 0.48, shell: [0.15, 0.045, 0xe0ab3e] }, sniper: { flash: 1.9, smoke: 5, puff: 0.7, shell: [0.22, 0.06, 0xe0ab3e] },
};
const ramp = (...c) => c.map((h) => new THREE.Color(h)), FIRE = ramp(0xfff3b0, 0xffc23d, 0xff7a1c, 0xc23a12, 0x4a2a22, 0x2e2b2a), SMOKE = ramp(0x3a2a22, 0x2f2d2c, 0x45423f, 0x6b6762, 0x8b8782);
// клуб диму: купка м'яких куль, зведена в маленьку текстуру (A — густина, R — світлотінь); без файлів і без шуму в шейдері
function cloud() {
  const N = 64, px = new Uint8Array(N * N * 4), balls = [[0, 0, 0.62]]; for (let i = 0; i < 9; i++) { const a = i * 0.698 + Math.sin(i * 7) * 0.2; balls.push([Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.3 + 0.1 * Math.sin(i * 5)]); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1; let h = 0, sum = 0; for (const [bx, by, r] of balls) { const q = Math.max(0, 1 - ((x - bx) ** 2 + (y - by) ** 2) / (r * r)); h = Math.max(h, q); sum += q; } const a = Math.min(1, sum * 0.75), o = (j * N + i) * 4; px[o] = px[o + 1] = px[o + 2] = 190 + 65 * Math.sqrt(h); px[o + 3] = 255 * a * a * (3 - 2 * a); }
  const t = new THREE.DataTexture(px, N, N); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const shade = (c, k) => (Math.min(255, c[0] * k) << 16) | (Math.min(255, c[1] * k) << 8) | Math.min(255, c[2] * k) | 0;

export class Shots {
  constructor(scene, fx, cam) {
    this.fx = fx; this.cam = cam; this.s = []; this.b = []; this.all = []; this.warm = 5; const g = new THREE.PlaneGeometry(1, 1); this.fade = new THREE.InstancedBufferAttribute(new Float32Array(MAX + BIG), 1); this.fade.setUsage(THREE.DynamicDrawUsage); g.setAttribute('fade', this.fade);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); // від'ємне значення fade — гладеньке сяйво, додатне — клуб із текстури
    const f = varying(attribute('fade', 'float')), t = texture(cloud(), uv()), soft = smoothstep(0.15, 1, uv().sub(0.5).length().mul(2)).oneMinus(); m.opacityNode = f.lessThan(0).select(soft, t.a).mul(f.abs()); m.colorNode = f.lessThan(0).select(1, t.r).toVec3();
    this.m = new THREE.InstancedMesh(g, m, MAX + BIG); this.m.frustumCulled = false; this.m.renderOrder = 6; this.m.count = 0; this.m.visible = false; this.m.setColorAt(0, C.set(0xffffff)); scene.add(this.m);
  }
  puff(x, y, z, vx, vy, vz, from, to, life, color, a, glow = false) { if (this.s.length >= MAX) this.s.shift(); this.s.push({ x, y, z, vx, vy, vz, from, to, l: life, c: color, a, t: 0, r: Math.random() * 6.28, glow }); }
  // постріл: p — кінець ствола, d — напрямок, right — куди вилітає гільза, own — свій голуб (дим прозоріший, щоб не заважав цілитись)
  fire(p, d, right, w, { silent, own, floor }) {
    const k = LOOK[WEAPON_IDS[w]], far = p.distanceTo(this.cam.position); if (far > 90) return;
    if (!silent) this.puff(p.x + d.x * 0.15, p.y + d.y * 0.15, p.z + d.z * 0.15, 0, 0, 0, k.flash * 1.5, k.flash * 2.1, 0.07, 0xffb648, 0.6, true);
    for (let i = 0, n = few(k.smoke); i < n; i++) { const v = rnd(0.8, 3.4); this.puff(p.x, p.y, p.z, d.x * v + rnd(-0.3, 0.3), d.y * v + rnd(0.2, 0.6), d.z * v + rnd(-0.3, 0.3), 0.1, k.puff * rnd(0.8, 1.5), rnd(0.6, 1.1), 0xe9e9e6, own ? 0.42 : 0.55); }
    if (far < 35) { const [len, th, color] = k.shell, v = rnd(1.8, 3); this.fx.piece({ x: p.x - d.x * 0.45, y: p.y - d.y * 0.45 + 0.05, z: p.z - d.z * 0.45, vx: right.x * v - d.x * 0.6, vy: own ? rnd(0.4, 1.2) : rnd(2.4, 3.6), vz: right.z * v - d.z * 0.6, c: color, s: own ? 0.75 : 1, k: [th, th, len], l: 1.8, g: 15, bf: floor }); }
  }
  // влучання в поверхню; light — менше частинок (дріб)
  hit(p, from, city, phys, light) {
    const { x, y, z } = p; D.subVectors(p, from).normalize(); if (phys.ray(x - D.x * 0.2, y - D.y * 0.2, z - D.z * 0.2, D.x, D.y, D.z, 0.5) < 0.5) N.copy(phys.n); else N.copy(D).negate();
    const c = city.colorAt(x, y, z), far = p.distanceTo(this.cam.position), soft = N.y > 0.6 && c[1] > c[0] * 1.08 && c[1] > c[2] * 1.25; // трава й земля не іскрять
    this.fx.splat(x + N.x * 0.03, y + N.y * 0.03, z + N.z * 0.03, N, light ? 0.07 : 0.1, shade(c, 0.32)); if (far > 95) return; const big = 1 + far / 28; // здалеку уламки більші, щоб влучання було видно
    const px = x + N.x * 0.06, py = y + N.y * 0.06, pz = z + N.z * 0.06, fl = far < 40 ? phys.floor(px, py + 0.02, pz) : null;
    for (let i = 0, n = few(light ? 2 : 6); i < n; i++) { const v = rnd(1.5, 5); this.fx.piece({ x: px, y: py, z: pz, vx: N.x * v + rnd(-1.8, 1.8), vy: N.y * v + rnd(0, 2.8), vz: N.z * v + rnd(-1.8, 1.8), c: shade(c, rnd(0.65, 1.1)), s: rnd(0.05, 0.13) * big, l: rnd(0.6, 1.2), g: 16, bf: fl }); }
    if (!light || Math.random() < 0.4) this.puff(px, py, pz, N.x * 1.1, N.y * 1.1 + 0.3, N.z * 1.1, 0.15 * big, rnd(0.7, 1.1) * big, rnd(0.4, 0.7), shade(c.map((q) => q * 0.5 + 105), 1), 0.55);
    if (!soft) { R.copy(D).addScaledVector(N, -2 * D.dot(N)); this.sparks(px, py, pz, R, light ? 1 : 4); }
  }
  sparks(x, y, z, r, n) { for (let i = 0, q = few(n); i < q; i++) { const v = rnd(5, 13); this.fx.piece({ x, y, z, vx: r.x * v + rnd(-3, 3), vy: r.y * v + rnd(-1, 4), vz: r.z * v + rnd(-3, 3), c: Math.random() < 0.5 ? 0xfff0b0 : 0xffb53a, s: 0.032, st: 0.035, l: rnd(0.14, 0.32), g: 20 }); } }
  // пил з-під лап: кільце клубів, k — сила удару об землю 0..1
  dust(x, y, z, k, c) { if (this.cam.position.distanceTo(V.set(x, y, z)) > 55) return; const n = few(5 + k * 6), col = shade(c.map((q) => q * 0.45 + 125), 1), a0 = rnd(0, 6.28); for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, v = rnd(1.4, 2.4) * (0.7 + k); this.puff(x + Math.cos(a) * 0.25, y + 0.12, z + Math.sin(a) * 0.25, Math.cos(a) * v, rnd(0.3, 0.8), Math.sin(a) * v, 0.18, rnd(0.6, 0.95) * (0.7 + k * 0.6), rnd(0.5, 0.9), col, 0.65); } }
  metal(p, from) { D.subVectors(from, p).normalize(); this.sparks(p.x, p.y, p.z, D, 9); this.puff(p.x, p.y, p.z, 0, 0.6, 0, 0.3, 1.2, 0.5, 0x6a6c70, 0.5); }
  flesh(p, from, colors) { D.subVectors(p, from).normalize(); this.fx.feathers(p.x, p.y, p.z, 5, colors); this.puff(p.x, p.y, p.z, D.x * 1.5, 0.5, D.z * 1.5, 0.25, 0.9, 0.35, 0xffffff, 0.6); }
  // вибух: спалах → вогняні клуби, що чорніють у дим → стовп диму → пил по землі → тління у вирві; fl — висота землі
  blast(x, y, z, fl) {
    const low = y - fl < 4, fat = Q.fx < 1 ? 1.25 : 1, big = (o) => { if (this.b.length >= BIG) this.b.shift(); this.b.push({ vx: 0, vy: 0, vz: 0, t: 0, drag: 2.6, rise: 1.2, a: 0.9, big: true, r: rnd(0, 6.28), fl, ...o, from: o.from * fat, to: o.to * fat }); }, gy = low ? fl + 1 : y;
    big({ x, y: gy + 1, z, from: 9, to: 20, l: 0.16, c: 0xfff4cf, a: 1, glow: true }); big({ x, y: gy + 1, z, from: 15, to: 24, l: 0.45, c: 0xff9a35, a: 0.55, glow: true });
    for (let i = 0, n = few(26); i < n; i++) { const a = rnd(0, 6.28), v = rnd(3, 15), k = low ? rnd(0.1, 1) : rnd(-0.9, 1); big({ x, y: gy, z, vx: Math.cos(a) * v, vy: k * 13, vz: Math.sin(a) * v, from: 1.6, to: rnd(3.4, 5.4), l: rnd(0.7, 1.25), ramp: FIRE, a: 0.95 }); }
    for (let i = 0, n = few(24); i < n; i++) { const a = rnd(0, 6.28), v = rnd(0.5, 4.5), h = i / n; big({ x: x + Math.cos(a), y: gy + h * 2, z: z + Math.sin(a), vx: Math.cos(a) * v, vy: 3 + h * 13, vz: Math.sin(a) * v, from: 2.2, to: rnd(5, 8), l: rnd(2.4, 4.4), t: -rnd(0.12, 0.45), ramp: SMOKE, a: 0.72, drag: 1.7 }); }
    if (low) {
      for (let i = 0, n = few(20); i < n; i++) { const a = (i + Math.random()) / n * 6.283, v = rnd(20, 32); big({ x, y: fl + 0.5, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, from: 1, to: rnd(3, 4.4), l: rnd(0.8, 1.4), c: 0xb8aa94, a: 0.5, rise: 0.3 }); }
      for (let i = 0, n = few(16); i < n; i++) { const d = 0.5 + i / n * 4.5, fire = i % 2 === 0 && d < 3.5; big({ x: x + rnd(-1.3, 1.3), y: fl + 0.3, z: z + rnd(-1.3, 1.3), vy: fire ? 1.2 : 2, from: 0.5, to: fire ? 1.5 : rnd(2, 3), l: fire ? 0.8 : rnd(1.5, 2.4), t: -d, ramp: fire ? FIRE : null, c: 0x55524e, a: fire ? 0.9 : 0.45, drag: 0.6 }); }
    }
    for (let i = 0, n = few(34); i < n; i++) { const a = rnd(0, 6.28), v = rnd(6, 22); this.fx.piece({ x, y: gy, z, vx: Math.cos(a) * v, vy: rnd(3, 18), vz: Math.sin(a) * v, c: Math.random() < 0.5 ? 0xffd27a : 0xff8a2a, s: 0.09, st: 0.05, l: rnd(0.6, 1.5), g: 18, bf: fl }); }
    for (let i = 0, n = few(20); i < n; i++) { const a = rnd(0, 6.28), v = rnd(4, 16); this.fx.piece({ x, y: gy, z, vx: Math.cos(a) * v, vy: rnd(5, 16), vz: Math.sin(a) * v, c: [0x8a8f94, 0x5c6166, 0x2f3134][i % 3], s: rnd(0.12, 0.34), l: rnd(1.2, 2.4), g: 24, bf: fl }); }
  }
  update(dt) {
    let n = 0; const e = this.cam.position, live = (p) => (p.t += dt) < p.l; this.s = this.s.filter(live); this.b = this.b.filter(live); const all = this.all; all.length = 0;
    for (const L of [this.b, this.s]) for (const p of L) {
      if (p.t < 0) continue; const f = Math.exp(-(p.drag ?? 3.5) * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * f + (p.rise ?? 0.9) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size = p.from + (p.to - p.from) * Math.sqrt(p.t / p.l);
      if (p.big && !p.glow) p.y = Math.max(p.y, p.fl + p.size * 0.3); p.d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z); all.push(p);
    }
    if (this.b.length) all.sort((a, b) => b.d - a.d); // великі клуби напівпрозорі: малюємо від дальніх до ближніх
    for (const p of all) {
      const k = p.t / p.l, s = p.size, a = p.a * (p.big && !p.glow ? Math.min(1, k * 12) * Math.min(1, (1 - k) * 1.7) : 1 - k) * Math.max(0, Math.min(1, p.big ? (p.d - 0.5 - s * 0.12) / (s * 0.45) : (p.d - 0.6) / 1.2)); if (a < 0.012) continue;
      this.fade.array[n] = p.glow ? -a : a; TW.setFromAxisAngle(ZZ, p.r + (p.big ? p.t * 0.25 : 0)).premultiply(this.cam.quaternion); this.m.setMatrixAt(n, M.compose(V.set(p.x, p.y, p.z), TW, S.set(s, s, s)));
      if (p.ramp) { const q = k * (p.ramp.length - 1), i = Math.min(p.ramp.length - 2, q | 0); C.copy(p.ramp[i]).lerp(p.ramp[i + 1], q - i); } else C.set(p.c); this.m.setColorAt(n++, C);
    }
    if (!n && this.warm > 0) { this.warm--; this.fade.array[0] = 0; this.m.setMatrixAt(0, M.makeScale(0, 0, 0)); n = 1; } // перші кадри: готуємо шейдер заздалегідь, щоб перший вибух не смикав картинку
    this.fx.flush(this.m, n); if (n) this.fade.needsUpdate = true;
  }
  clear() { this.s = []; this.b = []; }
}

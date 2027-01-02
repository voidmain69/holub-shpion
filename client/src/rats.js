// Щури на клієнті: вигнуте тільце, голова, чотири лапи й гнучкий хвіст. Усі щури малюються кількома викликами (InstancedMesh),
// тож ціла зграя коштує слабкому ПК стільки ж, скільки один. Анімація — за режимом від сервера й пройденим шляхом.
import * as THREE from 'three/webgpu';
import { charMat, merge, paint } from './geo.js';
import { play } from './sound.js';
import { RAT, RM } from '../../shared/config.js';

const { sin, cos, PI, max, min, exp, abs } = Math, lerp = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(sin(a), cos(a)), TAIL = 6, SEG = 0.13;
export const COAT = [0xb0a597, 0x8b8f98, 0x8a6a50]; // відтінок множиться на світлу заготовку
const ball = (x, y, z, rx, ry, rz, hex, fn, d = 1) => paint(new THREE.IcosahedronGeometry(1, d).scale(rx, ry, rz).translate(x, y, z), hex, fn), pink = 0xffb3ac;
const belly = (p, i, b) => (p.getY(i) < 0.16 ? [255, 246, 232] : b);
// заготовки дивляться в -Z, нуль тіла — на землі, нуль голови, лапи й ланки хвоста — у їхньому суглобі
export function shapes() {
  const body = merge([{ g: ball(0, 0.27, 0.15, 0.19, 0.2, 0.27, 0xe6e0d8, belly, 2) }, { g: ball(0, 0.24, -0.15, 0.145, 0.15, 0.22, 0xe6e0d8, belly, 2) }]);
  const snout = paint(new THREE.ConeGeometry(0.105, 0.3, 7).rotateX(-PI / 2).translate(0, -0.02, -0.16), 0xe6e0d8), L = [{ g: ball(0, 0.01, -0.02, 0.12, 0.12, 0.14, 0xe6e0d8) }, { g: snout }, { g: ball(0, -0.02, -0.31, 0.03, 0.026, 0.026, 0xff8f8a) }, { g: ball(0, -0.055, -0.262, 0.016, 0.028, 0.01, 0xfffdf0, null, 0) }];
  for (const s of [1, -1]) { L.push({ g: ball(s * 0.095, 0.13, 0.03, 0.075, 0.085, 0.022, 0xe6e0d8) }, { g: ball(s * 0.095, 0.13, 0.012, 0.052, 0.06, 0.016, pink) }, { g: ball(s * 0.078, 0.045, -0.12, 0.026, 0.03, 0.026, 0x14100f) }); for (const k of [-0.3, 0.1]) L.push({ g: paint(new THREE.BoxGeometry(0.15, 0.006, 0.006).rotateZ(k * s).rotateY(s * 0.35).translate(s * 0.1, -0.035 + k * 0.05, -0.25), 0xffffff) }); }
  const leg = merge([{ g: ball(0, -0.03, 0, 0.05, 0.09, 0.065, 0xd8d1c8) }, { g: paint(new THREE.CylinderGeometry(0.024, 0.02, 0.1, 5).translate(0, -0.12, 0), pink) }, { g: ball(0, -0.17, -0.035, 0.034, 0.018, 0.06, pink) }]);
  const tail = paint(new THREE.CylinderGeometry(0.72, 1, 1, 6, 1).rotateX(PI / 2).translate(0, 0, 0.5), pink); return { body, head: merge(L), leg, tail, mat: charMat };
}
const blob = () => new THREE.MeshBasicMaterial({ color: 0x20242c, transparent: true, opacity: 0.32, depthWrite: false });
const E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), M = new THREE.Matrix4(), W = new THREE.Matrix4(), A = new THREE.Matrix4(), C = new THREE.Color();
const mat = (o, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => o.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));

export class RatsView {
  constructor(scene, fx, shots, G = shapes(), shade = [new THREE.CircleGeometry(0.3, 12).rotateX(-PI / 2), blob()]) {
    this.fx = fx; this.shots = shots; this.coat = COAT; this.m = new Map(); this.gone = []; const cap = Math.ceil(RAT.max * 1.5) + 8, one = (g, m, n, order = 0) => { const o = new THREE.InstancedMesh(g, m, cap * n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.count = 0; o.renderOrder = order; o.userData[order ? 'blob' : 'cast'] = true; for (let i = 0; i < cap * n; i++) o.setColorAt(i, C.set(0xffffff)); scene.add(o); return o; };
    this.parts = { body: one(G.body, G.mat, 1), head: one(G.head, G.mat, 1), leg: one(G.leg, G.mat, 4), tail: one(G.tail, G.mat, TAIL), shade: one(shade[0], shade[1], 1, 1) }; this.shadeK = shade[2] ?? [1, 1.5]; this.cap = cap;
  }
  sync(state, now) {
    for (const [id, o] of this.m) if (!state.has(id)) { this.m.delete(id); if (!o.dying) this.gone.push(Object.assign(o, { dead: 9 })); }
    for (const [id, s] of state) { let o = this.m.get(id); if (!o) this.m.set(id, (o = { skin: s.skin, buf: [], cur: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, mode: s.mode }, ph: Math.random() * 6, t: Math.random() * 9, sp: 0, up: 0, bite: 0, size: 0, bend: 0 })); o.buf.push({ t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, mode: s.mode }); if (o.buf.length > 24) o.buf.shift(); }
  }
  update(dt, rt, phys) {
    const T = this.parts; for (const k in T) T[k].count = 0;
    for (const o of this.m.values()) {
      const L = o.buf, c = o.cur; let i = L.length - 1; while (i > 0 && L[i - 1].t > rt) i--; const q = L[i], a = L[max(0, i - 1)], k = q.t > a.t ? max(0, min(1.3, (rt - a.t) / (q.t - a.t))) : 1, ox = c.x, oz = c.z, oy = c.yaw;
      c.x = lerp(a.x, q.x, k); c.y = lerp(a.y, q.y, k); c.z = lerp(a.z, q.z, k); c.yaw = wrap(c.yaw + wrap(a.yaw + wrap(q.yaw - a.yaw) * k - c.yaw) * (1 - exp(-22 * dt))); const was = c.mode; c.mode = k > 0.5 ? q.mode : a.mode; if (c.mode === RM.BITE && was !== RM.BITE) o.bite = 1;
      const d = Math.hypot(c.x - ox, c.z - oz); if (d < 2) o.ph += d * (o.sp > 4 ? 5.2 : 11); o.sp = lerp(o.sp, min(10, d / max(dt, 0.001)), 0.25); o.bend = lerp(o.bend, max(-0.7, min(0.7, wrap(c.yaw - oy) / max(dt, 0.001) * 0.1)), 1 - exp(-8 * dt)); o.size = min(1, o.size + dt * 4); this.draw(o, dt);
    }
    this.gone = this.gone.filter((o) => { o.dead += dt; if (o.fly) { const c = o.cur, f = phys.floor(c.x, c.y + 0.6, c.z); o.fly.y -= 18 * dt; c.x += o.fly.x * dt; c.z += o.fly.z * dt; c.y += o.fly.y * dt; if (c.y < f) { c.y = f; o.fly.y *= -0.25; o.fly.x *= 0.5; o.fly.z *= 0.5; } } this.draw(o, dt); return o.dead < (o.dying ? 3.4 : 9.3); });
    for (const k in T) { const m = T[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  put(k, m) { const p = this.parts[k]; if (p.count >= p.instanceMatrix.count) return; p.setMatrixAt(p.count, m); if (k !== 'shade' && k !== 'tail') p.setColorAt(p.count, C); p.count++; }
  draw(o, dt) {
    const c = o.cur, t = (o.t += dt), dead = o.dying ? min(1, o.dead * 5) : 0, run = min(1, max(0, (o.sp - 3) / 3)), walk = min(1, o.sp / 1.2) * (1 - run); o.up = lerp(o.up, c.mode === RM.SIT && !o.dying ? 1 : 0, 1 - exp(-7 * dt)); o.bite = max(0, o.bite - dt * 3.4);
    const up = o.up * (0.75 + 0.25 * sin(t * 0.7)), lunge = sin(o.bite * PI), k = o.size * (o.dying ? 1 - max(0, o.dead - 2.8) / 0.6 : o.dead ? max(0, 1 - (o.dead - 9) / 0.3) : 1), hop = run * abs(sin(o.ph / 2)) * 0.11 + lunge * 0.16, pitch = run * cos(o.ph) * 0.2 - lunge * 0.25; // щур завбільшки з голуба без шиї
    C.set(this.coat[o.skin % this.coat.length]); mat(W, c.x, c.y + 0.06 + hop, c.z, 0, c.yaw, 0, max(0.001, k) * 1.12); if (dead) W.multiply(mat(A, 0, dead * 0.42, 0, 0, 0, dead * PI)); if (lunge) W.multiply(mat(A, 0, 0, -lunge * 0.35));
    // сидячи стає стовпчиком на задні лапи
    const B = this.B ??= new THREE.Matrix4(); mat(B, 0, 0.12, 0.2, up * 0.85 + pitch, 0, 0).multiply(mat(A, 0, -0.12, -0.2, 0, 0, 0)).premultiply(W); mat(A, 0, 0, 0, 0, 0, sin(o.ph) * walk * 0.05, 1, 1 + sin(t * 5) * 0.012 - run * 0.06, 1 + run * (0.08 + cos(o.ph) * 0.1)); this.put('body', M.multiplyMatrices(B, A));
    const nib = up * sin(t * 26) * 0.07 * (sin(t * 1.3) > -0.2 ? 1 : 0); mat(A, 0, 0.29, -0.31 - run * 0.03, -up * 0.75 + nib - pitch * 0.7 + lunge * 0.4 + sin(t * 1.9) * 0.07, o.bend * 0.7 + sin(t * 0.9) * 0.25 * (1 - run), dead * 0.4); this.put('head', M.multiplyMatrices(B, A));
    for (let i = 0; i < 4; i++) { const s = i & 1 ? 1 : -1, back = i > 1, w = o.ph + (run > 0.5 ? (back ? PI * 0.9 : 0) + (s > 0 ? 0.35 : 0) : (s > 0) === back ? 0 : PI), a = sin(w) * (run * 1.05 + walk * 0.6) + (back ? -up * 0.85 : up * 1.15 + sin(t * 26 + i) * up * 0.1) + dead * sin(t * 24 + i * 2) * 0.35 * max(0, 1 - (o.dead ?? 0) / 1.6); mat(A, s * (back ? 0.13 : 0.1), 0.17 + max(0, cos(w)) * walk * 0.03, back ? 0.2 : -0.2, a, s * -0.12, s * dead * 0.5, back ? 1.25 : 1.1); this.put('leg', M.multiplyMatrices(B, A)); }
    // хвіст: ланка за ланкою, хвиля біжить до кінчика, на повороті заносить
    const N = this.N ??= new THREE.Matrix4(); mat(N, 0, 0.2, 0.38, -0.12 + run * 0.25 - up * 0.25, 0, 0).premultiply(up > 0.5 ? W : B); for (let i = 0; i < TAIL; i++) { const r = 0.036 * (1 - i / TAIL * 0.85); N.multiply(mat(A, 0, 0, i ? SEG : 0, (run * 0.06 + (i > 2 ? 0.09 : -0.04)) * (1 - dead), sin(t * (2 + run * 9) - i * 0.8) * (0.16 + run * 0.12) * (1 - dead * 0.7) - o.bend * 0.35, 0)); this.put('tail', M.copy(N).multiply(mat(A, 0, 0, 0, 0, 0, 0, r, r, SEG * 1.06))); }
    mat(M, c.x, c.y + 0.035, c.z, 0, c.yaw, 0, max(0.001, k) * this.shadeK[0], 1, max(0.001, k) * this.shadeK[1]); this.put('shade', M);
  }
  tuft(x, y, z, n, skin) { for (let i = 0; i < n; i++) this.shots.puff(x, y, z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.06, 0.3, 0.6, this.coat[skin], 0.7); }
  wound(p) { let b = null, bd = 2; for (const o of [...this.m.values(), ...this.gone]) { const d = Math.hypot(o.cur.x - p.x, o.cur.y + 0.25 - p.y, o.cur.z - p.z); if (d < bd) { bd = d; b = o; } } if (b) this.tuft(p.x, p.y, p.z, 5, b.skin); }
  squeak(m, vol = 0.35, rate = 1) { const o = this.m.get(m.id); if (o) play('squeak', { vol, rate, at: o.cur, ref: 10, jitter: 0.15 }); }
  dead(m) { // лапами догори: від пострілу відлітає, від кішки падає на місці
    const o = this.m.get(m.id); if (!o) return; this.m.delete(m.id); const a = Math.random() * 6.28, v = m.cat ? 0.5 : 2.5; Object.assign(o, { dying: true, dead: 0.001, fly: { x: sin(a) * v, y: m.cat ? 2 : 4.5, z: cos(a) * v } }); this.gone.push(o); if (this.gone.length > 8) this.gone.shift(); play('squeak', { vol: 0.5, rate: 0.75, at: o.cur, ref: 14 }); this.tuft(o.cur.x, o.cur.y + 0.3, o.cur.z, 8, o.skin);
  }
  clear() { this.m.clear(); this.gone = []; for (const k in this.parts) { this.parts[k].count = 0; this.parts[k].visible = false; } }
  dispose() { this.clear(); for (const k in this.parts) { this.parts[k].removeFromParent(); this.parts[k].dispose(); } }
}

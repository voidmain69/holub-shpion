// Кішки на клієнті: лоуполі-модель із гнучким хребтом і анімація за режимом, який надсилає сервер.
// Тіло — кільця-кістки вздовж сплайна (спина справді вигинається), лапи — зворотна кінематика, стопи не ковзають: фаза кроку йде від пройденого шляху.
import * as THREE from 'three/webgpu';
import { B, V, xf, pack, skinned, makeSkeleton, solve } from './hero.js';
import { ik, place } from './birds.js';
import { rgb, charMat } from './geo.js';
import { play } from './sound.js';
import { CM } from '../../shared/config.js';

const { sin, cos, PI, max, min, abs, exp } = Math, lerp = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(sin(a), cos(a)), cl = (v, a, b) => max(a, min(b, v)), sm = (k) => k * k * (3 - 2 * k), fr = (v) => v - Math.floor(v);
const COAT = [
  { base: 0xe8923f, dark: 0xb9602a, belly: 0xfdeacb, paw: 0xfff6e6, eye: 0x9ad84a, name: 'рудий' }, { base: 0x969ca6, dark: 0x5d636e, belly: 0xe8eaec, paw: 0xf4f5f6, eye: 0xf4c63c, name: 'сірий' },
  { base: 0x343842, dark: 0x282b33, belly: 0xf7f4ee, paw: 0xffffff, eye: 0xa6e64c, name: 'чорно-білий' }, { base: 0xf6ecd9, dark: 0xe08a3c, belly: 0xffffff, paw: 0xffffff, eye: 0x5cc0e6, patch: 0x3c3a40, name: 'триколірний' },
];
const NR = 14, N = 12, TS = 7, RX = [0.1, 0.2, 0.265, 0.29, 0.29, 0.28, 0.28, 0.29, 0.305, 0.3, 0.27, 0.235, 0.21, 0.2], RY = [0.12, 0.23, 0.3, 0.33, 0.32, 0.31, 0.31, 0.33, 0.36, 0.37, 0.34, 0.29, 0.25, 0.23];
const LEG = { u: 0.42, f: 0.42, t: 0.42, s: 0.42, m: 0.27 }, SIDE = [['L', -1], ['R', 1]];
function makeRig() {
  const root = new THREE.Object3D(), b = { root }, all = [], bone = (n, p = root, x = 0, y = 0, z = 0) => { const o = (b[n] = new THREE.Bone()); o.position.set(x, y, z); o.rotation.order = 'YXZ'; p.add(o); all.push(o); return o; };
  for (let i = 0; i < NR; i++) bone('r' + i).matrixAutoUpdate = false; bone('head'); bone('jaw', b.head, 0, -0.1, -0.12); for (const [q, s] of SIDE) { bone('ear' + q, b.head, s * 0.165, 0.2, -0.03); bone('lid' + q, b.head).matrixAutoUpdate = false; }
  for (let i = 0; i < TS; i++) bone('t' + i, i ? b['t' + (i - 1)] : root, 0, 0, i ? 0.17 : 0); for (const [q] of SIDE) for (const n of ['u', 'f', 'p', 't', 's', 'm', 'h']) bone(n + q); b.all = all; return b;
}
const ORD = makeRig(), IX = Object.fromEntries(Object.entries(ORD).filter(([, o]) => o.isBone).map(([n, o]) => [n, ORD.all.indexOf(o)])), EYE = (s) => xf(s * 0.142, 0.055, -0.262, -0.12, -s * 0.5, 0);
const geos = [];
function catGeo(k) {
  if (geos[k]) return geos[k]; const c = COAT[k], L = [], E = (n, b) => L.push([IX[n], b]), spot = (i, j) => (c.patch ? ((i * 7 + j * 3 + (i >> 1) * 5) % 11 < 3 ? c.dark : (i * 5 + j * 2) % 13 < 3 ? c.patch : c.base) : i % 3 === 1 ? c.dark : c.base);
  const pt = (j) => V(sin(j / N * PI * 2), cos(j / N * PI * 2), 0);
  for (let i = 0; i + 1 < NR; i++) for (let j = 0; j < N; j++) { const a = abs((j + 0.5) / N - 0.5) * 2, low = a < (i > 8 ? 0.4 : 0.24), q = new B(), C = q.shade(low ? c.belly : a < 0.45 ? c.base : spot(i, j), 0.04); q.put([pt(j), pt(j + 1), pt(j + 1), pt(j)], C); q.bones = [i, i, i + 1, i + 1].map((r) => IX['r' + r]); L.push([0, q]); }
  E('r0', new B().put(Array.from({ length: N }, (_, j) => pt(j)), rgb(c.base)));
  // голова: широкі щоки, коротка морда, великі очі
  const H = new B().loft([[0.17, 0, 0.13, 0.13], [0.09, 0.03, 0.25, 0.215], [-0.04, 0.04, 0.305, 0.25], [-0.17, 0.02, 0.28, 0.225], [-0.27, -0.02, 0.185, 0.16], [-0.32, -0.04, 0.09, 0.09]], 12, (m) => (m.y < -0.09 || (m.z < -0.24 && m.y < 0.0) ? c.belly : c.patch ? (m.x > 0.08 && m.y > 0 ? c.dark : m.x < -0.12 && m.y > 0.05 ? c.patch : c.base) : m.y > 0.17 && abs(m.x) < 0.17 && m.z < 0.02 ? (abs(m.x) < 0.06 ? c.base : c.dark) : abs(m.x) > 0.24 && m.z > -0.1 ? c.dark : c.base));
  if (k === 2) H.tri(V(0, 0.16, -0.262), V(0.055, -0.03, -0.325), V(-0.055, -0.03, -0.325), c.belly, 0);
  for (const s of [1, -1]) {
    H.add(new B().loft([[0.06, 0, 0.05, 0.045], [0, 0, 0.082, 0.066], [-0.05, -0.004, 0.05, 0.042]], 8, c.belly).move(xf(s * 0.06, -0.085, -0.315))); const m = EYE(s), disc = (r, ry, z, col, n = 10, x = 0, y = 0) => new B().put(Array.from({ length: n }, (_, i) => V(x + cos(i / n * PI * 2) * r, y + sin(i / n * PI * 2) * ry, z)), rgb(col)).move(m);
    H.add(disc(0.092, 0.092, -0.012, 0x1c1e22)).add(disc(0.078, 0.078, -0.02, c.eye)).add(disc(0.03, 0.066, -0.027, 0x0c0d10, 8)).add(disc(0.018, 0.018, -0.034, 0xffffff, 5, 0.025, 0.032));
    E(s > 0 ? 'lidR' : 'lidL', new B().put([V(-0.05, 0, -0.036), V(0.05, 0, -0.036), V(0.09, -0.06, -0.037), V(0.09, -0.14, -0.037), V(0.05, -0.2, -0.036), V(-0.05, -0.2, -0.036), V(-0.09, -0.14, -0.037), V(-0.09, -0.06, -0.037)], rgb(c.patch && s < 0 ? c.patch : k === 2 ? 0x4a505c : c.dark)));
    for (let i = 0; i < 3; i++) H.quad(V(s * 0.1, -0.075 - i * 0.022, -0.33), V(s * 0.1, -0.083 - i * 0.022, -0.33), V(s * 0.4, -0.053 - i * 0.055, -0.25), V(s * 0.4, -0.049 - i * 0.055, -0.25), 0xffffff, 0);
    const w = 0.105, a = V(-w, 0, 0.03), d = V(w, 0, 0.03), f = V(s * 0.02, -0.02, -0.075), t = V(s * 0.055, 0.25, 0.01), col = c.patch ? (s > 0 ? c.dark : c.patch) : c.base; E(s > 0 ? 'earR' : 'earL', new B().tri(a, d, t, col).tri(a, f, t, col).tri(f, d, t, col).tri(V(-w * 0.62, 0.035, -0.024), V(w * 0.62, 0.035, -0.024), V(s * 0.045, 0.19, -0.014), 0xf0a3a3, 0));
  }
  H.box(0, -0.035, -0.358, 0.07, 0.042, 0.03, 0xee8b92); E('head', H); const J = new B().loft([[0.02, 0, 0.09, 0.05], [-0.1, -0.02, 0.085, 0.045], [-0.19, -0.02, 0.05, 0.03]], 8, c.belly); J.quad(V(-0.05, 0.028, -0.02), V(0.05, 0.028, -0.02), V(0.035, 0.022, -0.17), V(-0.035, 0.022, -0.17), 0xe06a76, 0); E('jaw', J);
  for (const s of [1, -1]) H.tri(V(s * 0.05 - 0.014, -0.12, -0.33), V(s * 0.05 + 0.014, -0.12, -0.33), V(s * 0.05, -0.18, -0.325), 0xffffff, 0);
  for (let i = 0; i < TS; i++) E('t' + i, new B().tube([V(0, 0, -0.02), V(0, 0, 0.19)], [0.075 - i * 0.005, 0.07 - i * 0.005], 7, i === TS - 1 && k !== 3 ? (k === 2 ? c.belly : c.dark) : i % 2 && !c.patch ? c.dark : c.patch && i > 3 ? c.patch : c.base));
  const T = (rs, col) => new B().loft(rs.map(([z, r, y = 0, e = r]) => [z, y, r, e]), 8, col), paw = (h) => new B().loft([[0.1, -0.005, 0.055, 0.05], [0.03, 0, 0.088, 0.062], [-0.07, -0.004, 0.1, 0.06], [-0.15, -0.015, 0.07, 0.044]], 8, c.paw).add(new B().box(0.034, -0.006, -0.163, 0.006, 0.05, 0.03, 0xb9a99a)).add(new B().box(-0.034, -0.006, -0.163, 0.006, 0.05, 0.03, 0xb9a99a));
  for (const [q, s] of SIDE) {
    const st = c.patch ? (s > 0 ? c.dark : c.base) : c.base; E('u' + q, T([[-0.08, 0.1, 0, 0.15], [0.06, 0.13, 0, 0.18], [0.24, 0.1, 0, 0.12], [0.42, 0.082]], st)); E('f' + q, T([[-0.01, 0.084], [0.14, 0.08], [0.15, 0.081], [0.24, 0.074], [0.36, 0.068], [0.42, 0.07]], (m) => (m.z > 0.24 ? c.paw : m.z > 0.14 && !c.patch ? c.dark : st))); E('p' + q, paw()); E('h' + q, paw());
    E('t' + q, 0 || new B()); L.pop(); L.push([IX['t' + q], T([[-0.1, 0.12, 0, 0.17], [0.06, 0.16, 0, 0.23], [0.25, 0.13, 0, 0.16], [0.42, 0.085]], (m) => (m.z > 0.1 && m.z < 0.2 && !c.patch ? c.dark : st))]);
    L.push([IX['s' + q], T([[-0.02, 0.09], [0.14, 0.09], [0.32, 0.062], [0.43, 0.058]], st)]); L.push([IX['m' + q], T([[-0.03, 0.055], [0.05, 0.062], [0.27, 0.058]], k === 2 ? c.base : c.paw)]);
  }
  return (geos[k] = pack(L));
}
// Пози: hy/hz — таз, my — прогин спини, cy/cz — груди, ey/ez — голова, hp — нахил голови, ear — вуха притиснуті, tl/tc — хвіст (підйом, загин), lid — примружені очі
const POSE = {
  stand: { hy: 0.98, hz: 0, my: 0, cy: 0.98, cz: 0, ey: 1.32, ez: -1.0, hp: 0, ear: 0, tl: 1.15, tc: 0.12, lid: 0.12, wrap: 0 },
  walk: { hy: 0.96, hz: 0, my: -0.02, cy: 0.95, cz: 0, ey: 1.24, ez: -1.05, hp: 0, ear: 0, tl: 0.9, tc: 0.16, lid: 0.15, wrap: 0 },
  stalk: { hy: 0.66, hz: 0.04, my: -0.06, cy: 0.52, cz: -0.04, ey: 0.68, ez: -1.2, hp: 0.05, ear: 0.45, tl: -0.32, tc: 0.07, lid: 0.42, wrap: 0 },
  ready: { hy: 0.74, hz: -0.06, my: 0.02, cy: 0.4, cz: -0.02, ey: 0.56, ez: -1.1, hp: -0.05, ear: 0.2, tl: 0.05, tc: 0.12, lid: 0, wrap: 0 },
  run: { hy: 0.9, hz: 0, my: 0, cy: 0.88, cz: 0, ey: 1.06, ez: -1.22, hp: 0.05, ear: 0.7, tl: 0.12, tc: 0.02, lid: 0.25, wrap: 0 },
  jump: { hy: 0.92, hz: 0.06, my: 0.05, cy: 0.96, cz: -0.12, ey: 1.12, ez: -1.3, hp: 0.05, ear: 0.5, tl: 0.1, tc: 0.02, lid: 0, wrap: 0 },
  swipe: { hy: 0.8, hz: 0.02, my: 0.05, cy: 1.02, cz: 0.0, ey: 1.28, ez: -0.98, hp: -0.15, ear: 1, tl: 0.5, tc: 0.14, lid: 0.3, wrap: 0 },
  sit: { hy: 0.37, hz: -0.02, my: 0.14, cy: 0.98, cz: 0.12, ey: 1.5, ez: -0.52, hp: 0, ear: 0, tl: -0.12, tc: 0, lid: 0.2, wrap: 1 },
  dead: { hy: 0.9, hz: 0.05, my: 0, cy: 0.9, cz: -0.05, ey: 1.0, ez: -1.1, hp: 0.25, ear: 0.6, tl: 0, tc: 0.05, lid: 1, wrap: 0 },
};
const KEYS = Object.keys(POSE.stand), BYMODE = ['sit', 'walk', 'stalk', 'ready', 'run', 'jump', 'swipe'], a1 = V(0, 0, 0), a2 = V(0, 0, 0), a3 = V(0, 0, 0), a4 = V(0, 0, 0), kn = V(0, 0, 0), Xv = V(0, 0, 0), Yv = V(0, 0, 0), Zv = V(0, 0, 0), POLE = V(0, 0, 0), LM = new THREE.Matrix4();
let blobG, blobM;
export class CatView {
  constructor(skin = 0) {
    this.b = makeRig(); this.g = new THREE.Group(); this.skin = skin; const m = skinned(catGeo(skin), charMat, makeSkeleton(this.b)); m.boundingSphere = new THREE.Sphere(V(0, 0.8, 0), 2.4); this.g.add(m); this.g.rotation.order = 'YXZ'; this.lidM = [EYE(-1), EYE(1)];
    blobG ??= new THREE.CircleGeometry(0.62, 16).rotateX(-PI / 2).scale(0.75, 1, 1.75); blobM ??= new THREE.MeshBasicMaterial({ color: 0x1a2028, transparent: true, opacity: 0.32, depthWrite: false }); this.blob = new THREE.Mesh(blobG, blobM);
    this.P = { ...POSE.sit }; this.t = Math.random() * 20; this.ph = 0; this.sp = 0; this.w = { move: 0, gal: 0, air: 0, sit: 1, tread: 0 }; this.mode = 0; this.mt = 9; this.hurt = 0; this.look = 0; this.ctl = Array.from({ length: 6 }, () => V(0, 0, 0)); this.F = { L: V(0, 0, 0), R: V(0, 0, 0), l: V(0, 0, 0), r: V(0, 0, 0) };
  }
  add(sc) { this.g.userData.cast = this.blob.userData.blob = true; sc.add(this.g, this.blob); return this; }
  remove() { this.g.removeFromParent(); this.blob.removeFromParent(); this.g.children[0].skeleton.dispose(); }
  update(c, dt, sp, vy, floor) {
    this.t += dt; this.mt += dt; this.hurt = max(0, this.hurt - dt * 3); if (c.mode !== this.mode) { this.mode = c.mode; this.mt = 0; } this.sp = lerp(this.sp, sp, 1 - exp(-12 * dt)); sp = this.sp; const { P, w, t, b } = this, M = c.mode, dead = this.dead != null;
    const run = M === CM.RUN, name = dead ? 'dead' : M === CM.WALK && sp < 0.3 ? 'stand' : BYMODE[M], T = POSE[name], k = 1 - exp(-dt * (M >= CM.JUMP ? 22 : M === CM.RUN ? 14 : 8)); for (const q of KEYS) P[q] = lerp(P[q], T[q], k);
    const W = { move: M === CM.JUMP || M === CM.SIT || dead ? 0 : min(1, sp / 0.7), gal: cl((sp - 5.5) / 3, 0, 1), air: M === CM.JUMP ? 1 : 0, sit: M === CM.SIT && !dead ? 1 : 0, tread: M === CM.READY ? 1 : 0 }; for (const q in w) w[q] = lerp(w[q], W[q], 1 - exp(-dt * (q === 'air' ? 24 : 12)));
    const stalk = M === CM.STALK, G = w.gal, step = lerp(stalk ? 0.95 : 1.45, 3.9, G), duty = lerp(stalk ? 0.72 : 0.62, 0.36, G); this.ph = fr(this.ph + sp * dt / step); const ph = this.ph * PI * 2;
    // тулуб: у ході м'яко похитується, у галопі спина стискається й розпрямляється
    const flex = sin(ph) * G * w.move, hip = this.ctl, bob = w.move * (1 - G) * sin(ph * 2) * 0.018 + G * w.move * sin(ph + 0.8) * 0.09, breath = sin(t * 2.2) * 0.008, wig = w.tread * sin(t * 15) * 0.07, air = w.air * cl(vy * 0.035, -0.32, 0.32), sway = w.move * (1 - G) * sin(ph) * 0.035, kick = this.hurt * 0.12;
    const hy = P.hy + bob - air + kick, cy = P.cy + bob * 0.6 + air + breath, hz = 0.5 + P.hz - flex * 0.2, cz = -0.42 + P.cz - flex * 0.1; const tilt = cl((P.cy - P.hy) * 0.9, -0.4, 0.75);
    hip[1].set(wig + sway, hy, hz); hip[0].set(wig * 1.4 + sway, hy - 0.02 - tilt * 0.24, hz + 0.3 - tilt * 0.16); hip[3].set(-sway * 0.6, cy, cz); hip[2].set((wig - sway) * 0.3, (hy + cy) / 2 + P.my + flex * 0.17 + kick, (hz + cz) / 2 + (w.sit * 0.12)); const slow = M === CM.SIT, lick = slow && !dead && fr(t / 11) > 0.62 ? 1 : 0; this.lk = lerp(this.lk ?? 0, lick, 1 - exp(-5 * dt)); this.look = lerp(this.look, slow && !lick ? sin(t * 0.55) * 0.7 * (abs(sin(t * 0.21)) > 0.4 ? 1 : 0.2) : 0, 1 - exp(-4 * dt));
    const ey = P.ey + bob * 0.3 + air * 1.3 + breath - this.lk * 0.16 + this.lk * sin(t * 9) * 0.03, ez = P.ez - flex * 0.12, nod = w.move * (1 - G) * sin(ph * 2 + 1) * 0.02; hip[5].set(this.look * -0.05, ey + nod, ez); hip[4].set(0, lerp(cy, ey, 0.5) + 0.03, lerp(cz, ez, 0.56));
    for (let i = 0; i < NR; i++) this.ring(i, i / (NR - 1) * 4.75);
    const h = b.head; h.position.copy(hip[5]); h.rotation.set(-P.hp - air * 0.4 - this.lk * 0.45, this.look, this.lk * 0.25 + this.hurt * 0.2); const open = max(this.hurt, M === CM.SWIPE || (M === CM.JUMP && !dead) ? 0.8 : 0, this.yowl ?? 0, this.lk * 0.3); this.yowl = max(0, (this.yowl ?? 0) - dt * 1.6); b.jaw.rotation.x = open * 0.55; for (const [q, s] of SIDE) { const e = b['ear' + q], tw = fr(t * 0.23 + (s > 0 ? 0.5 : 0)) > 0.96 ? sin(t * 40) * 0.25 : 0; e.rotation.set(max(P.ear, this.hurt) * 0.95, -s * P.ear * 0.5, -s * (0.16 + P.ear * 0.55) + tw); }
    const blink = dead ? 1 : fr(t / 3.7) > 0.965 ? 1 : max(P.lid, this.lk * 0.8, this.hurt * 0.6); SIDE.forEach(([q], i) => b['lid' + q].matrix.copy(this.lidM[i]).multiply(LM.makeScale(1, max(0.02, blink * 0.95), 1).setPosition(0, 0.098, 0)));
    const base = b.t0; base.position.copy(hip[0]); for (let i = 0; i < TS; i++) { const o = b['t' + i], tip = i / TS, f = M === CM.READY || stalk ? sin(t * 9 - i * 0.7) * 0.32 * tip * tip : sin(t * 2.1 - i * 0.55) * 0.12; o.rotation.set((i ? -P.tc * (i > 3 ? -1.4 : 1) : -P.tl) + (i ? flex * 0.09 : 0), f * (1 - w.sit * 0.6) + P.wrap * (i ? 0.5 : 0.35), 0); }
    this.legs(P, w, t, duty, step, cy, cz, hy, hz, wig, vy); const g = this.g; g.position.set(c.x, c.y, c.z); g.rotation.set(0, c.yaw, 0); if (dead) this.lie(dt); solve(b); this.blob.visible = c.y - floor < 6; this.blob.position.set(c.x, floor + 0.05, c.z); this.blob.rotation.y = c.yaw;
  }
  ring(i, u) { // точка й напрям на сплайні через контрольні точки
    const C = this.ctl, j = min(4, Math.floor(u)), k = u - j, p0 = C[max(0, j - 1)], p1 = C[j], p2 = C[j + 1], p3 = C[min(5, j + 2)], k2 = k * k, k3 = k2 * k, f = (q) => 0.5 * (2 * p1[q] + (p2[q] - p0[q]) * k + (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * k2 + (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * k3), d = (q) => 0.5 * (p2[q] - p0[q] + 2 * (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * k + 3 * (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * k2);
    Zv.set(-d('x'), -d('y'), -d('z')).normalize(); Yv.set(0, 1, 0).addScaledVector(Zv, -Zv.y); if (Yv.lengthSq() < 0.03) Yv.set(0, 0, 1).addScaledVector(Zv, -Zv.z); Yv.normalize(); Xv.crossVectors(Yv, Zv); this.b['r' + i].matrix.makeBasis(Xv.multiplyScalar(RX[i]), Yv.multiplyScalar(RY[i]), Zv).setPosition(f('x'), f('y'), f('z'));
  }
  legs(P, w, t, duty, step, cy, cz, hy, hz, wig, vy) {
    const G = w.gal > 0.5, A = step * duty / 2, b = this.b, mv = w.move, sw = this.mode === CM.SWIPE ? min(1, this.mt / 0.3) : -1, low = cl((0.95 - hy) / 0.5, 0, 1);
    for (const [q, s] of SIDE) for (const fore of [true, false]) {
      const off = G ? (fore ? (s > 0 ? 0.5 : 0.6) : s > 0 ? 0 : 0.1) : fore ? (s > 0 ? 0.75 : 0.25) : s > 0 ? 0.5 : 0, p = fr(this.ph + off), F = this.F[fore ? q : q.toLowerCase()]; let dz, up = 0, toe = 0; const amp = min(A, fore ? 0.62 : 0.66); if (p < duty) dz = amp * (p / duty * 2 - 1); else { const k = (p - duty) / (1 - duty); dz = amp * (1 - 2 * sm(k)); up = sin(k * PI) * lerp(0.16, 0.34, w.gal); toe = sin(k * PI) * 0.7; }
      F.set(s * lerp(fore ? 0.15 : 0.17, 0.12, w.gal), 0.062 + up * mv, (fore ? -0.5 : 0.52) + dz * mv + (this.P.wrap * (fore ? 0.2 : -0.22))); if (w.sit > 0.01 && !fore) F.x = lerp(F.x, s * 0.24, w.sit); if (low > 0 && fore) F.z -= 0.12 * low * (1 - w.sit); if (!fore && w.tread > 0) F.y += max(0, sin(t * 15 + (s > 0 ? PI : 0))) * 0.06 * w.tread;
      if (w.air > 0.01) { const down = cl(-vy / 9, 0, 1); a1.set(s * 0.15, fore ? cy - lerp(0.28, 0.62, down) : hy - 0.42, fore ? cz - 0.62 : hz + lerp(0.62, 0.1, down)); F.lerp(a1, w.air); toe = lerp(toe, fore ? -0.35 : 0.9, w.air); }
      if (fore && s > 0 && sw >= 0) { if (sw < 0.35) a1.set(0.3, 1.25, -0.72); else { const k = sm(cl((sw - 0.35) / 0.45, 0, 1)); a1.set(lerp(0.3, -0.24, k), lerp(1.25, 0.5, k), lerp(-0.72, -1.05, k) - sin(k * PI) * 0.25); } F.lerp(a1, sw < 0.35 ? sm(sw / 0.35) : 1); toe = -0.6; }
      if (fore && s > 0 && this.lk > 0.01) { a1.set(0.07, 1.16 + sin(t * 9) * 0.045, -0.72); F.lerp(a1, this.lk); toe = lerp(toe, 1.1, this.lk); }
      if (this.dead != null) { F.set(s * 0.16, 0.2, (fore ? -0.75 : 0.8) + s * 0.1); toe = 0.7; }
      const foot = b[(fore ? 'p' : 'h') + q]; foot.position.copy(F); foot.rotation.set(-toe, 0, 0);
      if (fore) { a1.set(s * 0.17, cy - 0.08, cz - 0.02); a2.set(F.x, F.y + 0.03, F.z + 0.04); ik(a1, a2, LEG.u, LEG.f, POLE.set(s * 0.12, 0, 1), kn); place(b['u' + q], a1, kn, LEG.u); place(b['f' + q], kn, a2, LEG.f); }
      else { a1.set(s * 0.16 + wig, hy - 0.04, hz + 0.02); const e = lerp(0.35, 1.25, cl(max(low * 0.8, w.sit, toe * 0.5, dz * mv * 0.8), 0, 1)); a2.set(F.x, F.y + 0.02, F.z + 0.05); a3.set(F.x, F.y + cos(e) * LEG.m, F.z + 0.05 + sin(e) * LEG.m); ik(a1, a3, LEG.t, LEG.s, POLE.set(s * (0.15 + w.sit * 0.5), 0.1, -1), kn); place(b['t' + q], a1, kn, LEG.t); place(b['s' + q], kn, a3, LEG.s); place(b['m' + q], a3, a2, LEG.m); }
    }
  }
  lie(dt) { this.dead += dt; const k = min(1, this.dead / 0.45), e = 1 - (1 - k) ** 2; this.g.rotation.z = e * 1.5; this.g.position.y += sin(k * PI) * 0.5 + e * 0.24; }
}

export class CatsView {
  constructor(scene, fx, shots) { this.scene = scene; this.fx = fx; this.shots = shots; this.m = new Map(); this.gone = []; }
  sync(state, now) {
    for (const [id, o] of this.m) if (!state.has(id)) { if (!o.dying) o.v.remove(); this.m.delete(id); }
    for (const [id, s] of state) { let o = this.m.get(id); if (!o) { o = { v: new CatView(s.skin).add(this.scene), buf: [], cur: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, mode: s.mode }, vy: 0, sp: 0, meow: 6 + Math.random() * 12, hiss: 0 }; this.m.set(id, o); } o.hp = s.hp; o.buf.push({ t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, mode: s.mode }); if (o.buf.length > 24) o.buf.shift(); }
  }
  update(dt, rt, phys, eye) {
    for (const o of this.m.values()) {
      const L = o.buf, c = o.cur; let i = L.length - 1; while (i > 0 && L[i - 1].t > rt) i--; const q = L[i], a = L[max(0, i - 1)], k = q.t > a.t ? cl((rt - a.t) / (q.t - a.t), 0, 1.4) : 1, ox = c.x, oy = c.y, oz = c.z; c.x = lerp(a.x, q.x, k); c.y = lerp(a.y, q.y, k); c.z = lerp(a.z, q.z, k); c.yaw = wrap(c.yaw + wrap(a.yaw + wrap(q.yaw - a.yaw) * k - c.yaw) * (1 - exp(-20 * dt))); c.mode = k > 0.5 ? q.mode : a.mode;
      const d = max(dt, 0.001); o.sp = lerp(o.sp, min(16, Math.hypot(c.x - ox, c.z - oz) / d), 0.3); o.vy = lerp(o.vy, cl((c.y - oy) / d, -20, 20), 0.4); const far = Math.hypot(c.x - eye.x, c.z - eye.z); o.acc = (o.acc ?? 0) + dt; if ((o.n = (o.n ?? 0) + 1) % (far > 90 ? 4 : far > 45 ? 2 : 1)) continue; const f = phys.floor(c.x, c.y + 0.5, c.z); o.v.update(c, o.acc, o.sp, o.vy, f); o.hiss -= o.acc;
      if (c.mode === CM.JUMP && o.was !== CM.JUMP) play('swing', { vol: 0.4, rate: 0.7, at: c }); if (o.was === CM.JUMP && c.mode !== CM.JUMP) { play('land', { vol: 0.35, rate: 0.9, at: c }); this.shots.puff(c.x, c.y + 0.15, c.z, 0, 0.6, 0, 0.4, 1.3, 0.5, 0xc9c1b0, 0.4); } if (c.mode === CM.READY && o.was !== CM.READY) play('growl', { vol: 0.55, at: c, ref: 16 }); o.was = c.mode;
      if (c.mode <= CM.WALK && (o.meow -= o.acc) < 0) { o.meow = 14 + Math.random() * 16; o.v.yowl = 0.6; play(Math.random() < 0.5 ? 'meow1' : 'meow2', { vol: 0.4, at: c, ref: 14, jitter: 0.1 }); } o.acc = 0;
    }
    this.gone = this.gone.filter((o) => { o.v.update(o.cur, dt, 0, 0, o.cur.y); if (o.v.dead < 4) return true; for (let i = 0; i < 8; i++) this.shots.puff(o.cur.x + Math.random() - 0.5, o.cur.y + 0.4, o.cur.z + Math.random() - 0.5, 0, 1.4, 0, 0.5, 1.5, 0.7, 0xffffff, 0.6); o.v.remove(); return false; });
  }
  near(p) { let b = null, bd = 3; for (const o of this.m.values()) { const d = Math.hypot(o.cur.x - p.x, o.cur.y + 0.8 - p.y, o.cur.z - p.z); if (d < bd) { bd = d; b = o; } } return b; }
  wound(p) { const o = this.near(p); if (!o) return; o.v.hurt = 1; const c = COAT[o.v.skin]; this.fx.feathers(p.x, p.y, p.z, 5, [c.base, c.dark, c.belly]); if (o.hiss <= 0) { o.hiss = 1.6; play('hiss', { vol: 0.6, at: o.cur, ref: 16 }); } }
  growl(m) { const o = this.m.get(m.id); if (o) { o.v.yowl = 0.8; play('growl', { vol: 0.7, at: o.cur, ref: 18, rate: 1.1 }); } }
  claw(m) { play('swing', { vol: 0.6, rate: 1.3, at: m }); play('hurt', { vol: 0.3, at: m, rate: 1.2 }); for (let i = -1; i <= 1; i++) this.fx.piece({ x: m.x + i * 0.12, y: m.y + 1.1, z: m.z, vx: -3, vy: -5, vz: i, c: 0xffffff, s: 0.05, st: 0.07, l: 0.16, g: 0 }); }
  dead(m, phys) { const o = this.m.get(m.id); if (!o) return; o.dying = true; o.v.dead = 0; o.cur.y = phys.floor(o.cur.x, o.cur.y + 0.6, o.cur.z); this.gone.push(o); this.m.delete(m.id); play('yowl', { vol: 0.75, at: o.cur, ref: 20 }); const c = COAT[o.v.skin]; this.fx.feathers(o.cur.x, o.cur.y + 0.8, o.cur.z, 14, [c.base, c.dark, c.belly], o.cur.y); }
  clear() { for (const o of [...this.m.values(), ...this.gone]) o.v.remove(); this.m.clear(); this.gone = []; }
}

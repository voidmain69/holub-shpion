import * as THREE from 'three/webgpu';
import { rgb } from './geo.js';
// Модель голуба-агента. Уся пташка — одна геометрія, кожна вершина прив'язана до однієї кістки,
// тож відеокарта малює її за 2 виклики, а не за сотню. Вперед — це -Z.
export const V = (x, y, z) => new THREE.Vector3(x, y, z); const lerp = (a, b, k) => a + (b - a) * k, sm = (k) => k * k * (3 - 2 * k), { sin, cos, PI, max, min, abs } = Math;

// окрас: пір'я, піджак, краватка (вона ж стрічка на капелюсі)
const PAL = [
  { body: 0x8d9bad, belly: 0xa9b4c2, head: 0x5a687c, neck: [0x2f9478, 0x3fae86, 0x8a5aa8, 0x6d4690], wing: 0xb4bfcb, bar: 0x2b313c, tip: 0x454e5c, beak: 0x3a3d45, suit: 0x2b3242, lapel: 0x414b62, tie: 0xc23a33 },
  { body: 0xebe8e1, belly: 0xffffff, head: 0xf4f1ea, neck: [0xc3d9e0, 0xdbe7ec, 0xe6cfe0, 0xd3bfda], wing: 0xf8f6f1, bar: 0xaab0be, tip: 0xc6c9d2, beak: 0xe08f78, suit: 0x2c3a63, lapel: 0x43558a, tie: 0x35a0d8 },
  { body: 0xb9683c, belly: 0xe8cdb0, head: 0x8c4526, neck: [0xc9793f, 0xd8955a, 0xa34e48, 0x8c4438], wing: 0xdca070, bar: 0x6e3420, tip: 0x7a3a24, beak: 0x4a3a34, suit: 0x23443c, lapel: 0x356457, tie: 0xf0b83c },
  { body: 0x4a515c, belly: 0x646b78, head: 0x333842, neck: [0x3c76a6, 0x5090bf, 0x6353a4, 0x4d4285], wing: 0x626a77, bar: 0x1d2026, tip: 0x262a32, beak: 0x23252b, suit: 0xe9e3d6, lapel: 0xcfc6b4, tie: 0xe0484f },
  { body: 0xa993c6, belly: 0xd9ccea, head: 0x7d64a3, neck: [0xd08fc0, 0xe5abd6, 0x6f8fd0, 0x5a76b8], wing: 0xcfbee6, bar: 0x5a4680, tip: 0x6a5592, beak: 0x4b4060, suit: 0x3b3054, lapel: 0x57487a, tie: 0xff86b4 },
  { body: 0xd3b98f, belly: 0xf3e6cc, head: 0xb3956a, neck: [0x72b394, 0x8fcbaa, 0xdc9c88, 0xc7836f], wing: 0xe8d7b4, bar: 0x7a6140, tip: 0x8f7550, beak: 0x5b4a36, suit: 0x55402f, lapel: 0x765a42, tie: 0x3a8fd0 },
];
const FOOT = 0xe8604a, SHIRT = 0xf3f4f6, EYE = 0xff8a2a;

export class B { // збирач трикутників: однакові вершини однієї площини склеює
  constructor() { this.p = []; this.c = []; this.i = []; this.n = 0; }
  shade(col, j) { const k = 1 + (((this.n++ * 7919) % 13) / 13 - 0.5) * j * 2; return rgb(col).map((v) => min(255, v * k * 1.12 + 4)); }
  put(vs, C) { const o = this.p.length / 3; for (const q of vs) { this.p.push(q.x, q.y, q.z); this.c.push(...C); } for (let i = 2; i < vs.length; i++) this.i.push(o, o + i - 1, o + i); return this; }
  tri(a, b, c, col, j = 0.05) { return this.put([a, b, c], this.shade(col, j)); }
  quad(a, b, c, d, col, j = 0.05) { return this.put([a, b, c, d], this.shade(col, j)); }
  loft(rings, n, col) { // тіло обертання вздовж осі; rings: [z, y, rx, ry]
    const P = rings.map(([z, y, rx, ry]) => Array.from({ length: n }, (_, k) => { const a = k / n * PI * 2; return V(sin(a) * rx, y + cos(a) * ry, z); })), f = (m) => (typeof col === 'function' ? col(m) : col);
    for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < n; k++) { const a = P[i][k], b = P[i][(k + 1) % n], c = P[i + 1][k], d = P[i + 1][(k + 1) % n], K = f(V((a.x + b.x + c.x + d.x) / 4, (a.y + b.y + c.y + d.y) / 4, (a.z + b.z + c.z + d.z) / 4)); if ((i + k) % 2) this.quad(a, b, d, c, K); else this.quad(b, d, c, a, K); }
    for (const [q, r] of [[P[0], rings[0]], [P.at(-1), rings.at(-1)]]) { const m = V(0, r[1], r[0]), K = f(m); for (let k = 0; k < n; k++) this.tri(q[k], q[(k + 1) % n], m, K); } return this;
  }
  tube(pts, rad, n, col) {
    const R = pts.map((p, i) => { const d = V(0, 0, 0).subVectors(pts[min(i + 1, pts.length - 1)], pts[max(0, i - 1)]).normalize(), u = abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), s = u.cross(d).normalize(), t = d.clone().cross(s); return Array.from({ length: n }, (_, k) => { const a = k / n * PI * 2; return p.clone().addScaledVector(s, cos(a) * rad[i]).addScaledVector(t, sin(a) * rad[i]); }); });
    for (let i = 0; i + 1 < R.length; i++) for (let k = 0; k < n; k++) this.quad(R[i][k], R[i][(k + 1) % n], R[i + 1][(k + 1) % n], R[i + 1][k], col); this.put(R[0], this.shade(col, 0.05)); return rad.at(-1) > 0.005 ? this.put(R.at(-1), this.shade(col, 0.05)) : this;
  }
  feather(at, dir, side, len, w, cols, lift = 0.012) { // дві площини з ребром посередині; cols — від кореня до кінчика
    const up = V(0, 0, 0).crossVectors(side, dir).normalize(), m = cols.length, W = (k) => w * (k < 0.7 ? lerp(0.45, 1, sm(k / 0.7)) : Math.sqrt(max(0, 1 - ((k - 0.7) / 0.3) ** 2 * 0.86))), q = (k, s, h) => at.clone().addScaledVector(dir, k * len).addScaledVector(side, s * W(k) / 2).addScaledVector(up, h);
    for (let i = 0; i < m; i++) { const a = i / m, b = (i + 1) / m; for (const s of [1, -1]) this.quad(q(a, 0, lift), q(b, 0, i === m - 1 ? 0 : lift), q(b, s, 0), q(a, s, 0), cols[i], 0.03); } return this;
  }
  box(x, y, z, w, h, d, col) { const P = (a, b, c) => V(x + a * w / 2, y + b * h / 2, z + c * d / 2); for (const q of [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]]) this.quad(...q.map((e) => P(...e)), col); return this; }
  move(m) { const q = V(0, 0, 0); for (let i = 0; i < this.p.length; i += 3) { q.fromArray(this.p, i).applyMatrix4(m).toArray(this.p, i); } return this; }
  add(o) { const n = this.p.length / 3; this.p.push(...o.p); this.c.push(...o.c); for (const i of o.i) this.i.push(i + n); return this; }
}
export const xf = (px, py, pz, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
const upright = (o) => o.move(xf(0, 0, 0, PI / 2)); // вісь лофта дивиться вниз: z → -y


// ---------- герої ----------
// bw/bl — ширина й довжина тулуба, hs — голова, leg — ноги, nr — товщина шиї, limb — товщина лап і рук, wing — крила, size — загальний масштаб
export const BUILD = [
  { kind: 'agent', bw: 1, bl: 1, hs: 1, leg: 1, nr: 1, limb: 1, wing: 1, neck: 0.142, size: 1.1 },
  { kind: 'boss', bw: 1.34, bl: 1.02, hs: 0.95, leg: 0.8, nr: 1.4, limb: 1.4, wing: 1.08, neck: 0.19, size: 1.16 },
  { kind: 'ace', bw: 0.84, bl: 1.1, hs: 0.95, leg: 1.14, nr: 0.86, limb: 0.86, wing: 1.25, neck: 0.142, size: 1.04 },
  { kind: 'mini', bw: 0.92, bl: 0.76, hs: 1.7, leg: 0.68, nr: 1.02, limb: 0.95, wing: 0.86, neck: 0.158, size: 1.18 },
];
const dim = (h, k) => rgb(h).reduce((n, v) => n * 256 + (min(255, v * k) | 0), 0), WHITE = 0xf2ece2, LEATHER = 0x7a4a2c, BRASS = 0xc79a3c;
let H0 = BUILD[0], R; // герой, якого зараз будуємо, і кільця його тулуба
const RING0 = [[0.46, 0.05, 0.04, 0.035], [0.37, 0.03, 0.12, 0.09], [0.23, 0, 0.2, 0.17], [0.07, -0.02, 0.265, 0.235], [-0.1, -0.03, 0.295, 0.27], [-0.25, -0.02, 0.28, 0.255], [-0.37, 0.01, 0.22, 0.2], [-0.45, 0.04, 0.15, 0.14]];
function setup(h) { H0 = h; R = RING0.map(([z, y, a, b]) => [z * h.bl, y, a * h.bw, b * lerp(1, h.bw, 0.75)]); }
function rad(z) { if (z >= R[0][0]) return [0.02, 0.05, 0.02]; for (let i = 0; i + 1 < R.length; i++) if (z <= R[i][0] && z >= R[i + 1][0]) { const k = (R[i][0] - z) / (R[i][0] - R[i + 1][0]); return [lerp(R[i][2], R[i + 1][2], k), lerp(R[i][1], R[i + 1][1], k), lerp(R[i][3], R[i + 1][3], k)]; } return [R.at(-1)[2], R.at(-1)[1], R.at(-1)[3]]; }

// ---------- кістки ----------
const SIDE = ['L', 'R'], sgn = { L: -1, R: 1 }, TOES = [[-0.5, 0.115], [0, 0.145], [0.5, 0.115], [PI, 0.075]];
export const RINGS = 7, ROWS = 6; const WL = [0.17, 0.29, 0.24];
export function makeRig(h = BUILD[0]) {
  const root = new THREE.Object3D(), b = { root }, all = []; const bone = (n, parent = root, x = 0, y = 0, z = 0) => { const o = (b[n] = new THREE.Bone()); o.position.set(x, y, z); o.rotation.order = 'YXZ'; parent.add(o); all.push(o); return o; };
  bone('torso'); bone('head'); bone('lid', b.head); bone('fold', b.torso); bone('tail', b.torso, 0, 0.05, 0.4 * h.bl); for (let i = 0; i < 7; i++) bone('t' + i, b.tail, 0, 0.014 - abs(i - 3) * 0.007, 0);
  for (let i = 0; i < RINGS; i++) bone('n' + i).matrixAutoUpdate = false;
  for (const q of SIDE) {
    const s = sgn[q]; bone('w0' + q, b.torso, s * 0.17 * h.bw, 0.12, -0.2 * h.bl); bone('w1' + q, b['w0' + q], s * WL[0] * h.wing); bone('w2' + q, b['w1' + q], s * WL[1] * h.wing);
    bone('thigh' + q); bone('shin' + q); bone('foot' + q); TOES.forEach(([a], i) => { const t = bone('a' + i + q, b['foot' + q], sin(a) * 0.015, 0.02, -cos(a) * 0.015); t.rotation.y = -a; bone('b' + i + q, t, 0, 0, -TOES[i][1] * 0.6 * lerp(1, h.limb, 0.5)); });
    bone('upper' + q); bone('fore' + q); bone('grip' + q); bone('open' + q);
  }
  if (h.kind === 'ace') for (let i = 0; i < ROWS * 2; i++) bone('s' + i).matrixAutoUpdate = false; // шарф
  b.all = all; return b;
}
const ORDER = makeRig(BUILD[2]), INDEX = new Map(Object.entries(ORDER).filter(([, o]) => o.isBone).map(([n, o]) => [n, ORDER.all.indexOf(o)]));
const IDENT = ORDER.all.map(() => new THREE.Matrix4()), BALL = new THREE.Sphere(V(0, 0.7, 0), 1.7);
export function skinned(g, m, skeleton) { const o = new THREE.SkinnedMesh(g, m); o.bindMode = THREE.DetachedBindMode; o.bind(skeleton, new THREE.Matrix4()); o.boundingSphere = BALL; return o; }
export function makeSkeleton(rig) { // кістки вже в координатах моделі, тому множити на обернені матриці не треба — просто копіюємо
  const s = new THREE.Skeleton(rig.all, IDENT.slice(0, rig.all.length)); s.update = function () { const M = this.boneMatrices, L = this.bones; for (let i = 0; i < L.length; i++) { const e = L[i].matrixWorld.elements; for (let j = 0, o = i * 16; j < 16; j++) M[o + j] = e[j]; } if (this.boneTexture) this.boneTexture.needsUpdate = true; }; return s;
}
export function solve(rig) { // світові матриці кісток; батько завжди стоїть у списку раніше за дитину
  for (const o of rig.all) { const top = o.parent === rig.root, M = top ? o.matrixWorld : o.matrix; if (o.matrixAutoUpdate) M.compose(o.position, o.quaternion, o.scale); else if (top) M.copy(o.matrix); if (!top) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); }
}

// ---------- частини ----------
function hand(s, col, grip) {
  const b = new B(), q = lerp(1, H0.limb, 0.5); b.loft([[-0.03, 0, 0.022 * q, 0.035 * q], [0.005, 0, 0.034 * q, 0.05 * q], [0.04, 0, 0.026 * q, 0.04 * q]], 7, col);
  for (let i = 0; i < 3; i++) { const y = (0.034 - i * 0.036) * q; if (grip) b.tube([V(0, y, -0.015), V(0.004 * s, y, -0.062), V(-s * 0.045, y, -0.08), V(-s * 0.075, y, -0.05)], [0.02 * q, 0.019 * q, 0.017 * q, 0.006], 5, col); else b.feather(V(0, y, -0.02), V(-s * 0.15, (1 - i) * 0.35, -1).normalize(), V(0, 1, 0), 0.13, 0.042, [col, col]); }
  return b.tube(grip ? [V(0, 0.04, 0.01), V(-s * 0.035, 0.055, -0.01), V(-s * 0.06, 0.05, -0.05)] : [V(0, 0.04, 0.01), V(-s * 0.03, 0.075, -0.02), V(-s * 0.04, 0.1, -0.04)], [0.018, 0.016, 0.006], 5, col);
}
function folded(s, c) { // складене крило: три яруси пір'я із зубчастим краєм, дві темні смуги й махові над хвостом
  const b = new B(), l = H0.bl, at = (z, a, off) => { const [rx, y, ry] = rad(min(z, 0.3) * l), sq = z > 0.3 ? 1 - (z - 0.3) * 0.9 : 1; return V(s * sin(a) * (rx * sq + off), y + cos(a) * (ry * sq + off), z * l); };
  const tier = (z0, z1, a0, a1, n, m, off, col, tooth) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const P = (i, j) => at(lerp(z0, z1, i / n) + (i === n && !(j % 2) ? tooth : 0), lerp(lerp(a0, a1, j / m), (a0 + a1) / 2 - 0.1, (i / n) ** 2 * 0.45), off * (i === 0 ? 0.2 : 1) * (j === 0 || j === m ? 0.5 : 1)); b.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), col(i / n)); } };
  for (let i = 0; i < 4; i++) b.feather(at(0.22 + i * 0.03, 0.95 - i * 0.12, 0.03), V(-s * (0.12 + i * 0.03), 0.02 + i * 0.015, 1).normalize(), V(s * 0.45, 0.85, 0).normalize(), (0.42 - i * 0.035) * l, 0.095, [c.tip, c.tip, c.bar]);
  tier(-0.2, 0.42, 0.32, 1.95, 7, 6, 0.036, (k) => (k > 0.8 ? c.tip : k > 0.62 ? c.bar : c.wing), 0.05); tier(-0.26, 0.2, 0.36, 1.9, 5, 6, 0.056, (k) => (k > 0.72 ? c.bar : c.wing), 0.045); tier(-0.31, 0.02, 0.42, 1.8, 3, 6, 0.074, () => c.body, 0.04); return b;
}
function openWing(s, c) {
  const L = WL, b = [new B(), new B(), new B()], X = V(s, 0, 0);
  const slab = (q, x1, c0, c1, th) => { const P = (x, z, y) => V(s * x, y, z); for (const y of [1, -1]) q.quad(P(0, -0.05, 0), P(x1, -0.05, 0), P(x1, 0.02, y * th), P(0, 0.02, y * th), c.body).quad(P(0, 0.02, y * th), P(x1, 0.02, y * th), P(x1, c1, 0), P(0, c0, 0), y > 0 ? c.wing : c.belly); };
  slab(b[0], L[0], 0.2, 0.19, 0.035); slab(b[1], L[1], 0.19, 0.13, 0.03); slab(b[2], L[2] * 0.8, 0.13, 0.05, 0.022);
  for (let i = 0; i < 3; i++) b[0].feather(V(s * L[0] * (i + 0.4) / 3, -0.006, 0.08), V(-s * 0.06, 0, 1).normalize(), X, 0.36, 0.1, [c.wing, c.wing, c.bar, c.wing, c.tip]);
  for (let i = 0; i < 6; i++) b[1].feather(V(s * L[1] * (i + 0.3) / 6, -0.004 - (i % 2) * 0.006, 0.07), V(s * i * 0.025, 0, 1).normalize(), X, 0.38, 0.085, [c.wing, c.wing, c.bar, c.wing, c.bar]).feather(V(s * L[1] * (i + 0.5) / 6, 0.018, 0.03), V(s * 0.05, 0, 1).normalize(), X, 0.19, 0.085, [c.body, c.body, c.bar]);
  for (let i = 0; i < 8; i++) { const a = lerp(0.14, 1.32, (i / 7) ** 1.15); b[2].feather(V(s * L[2] * (0.1 + i * 0.11), -0.003 - (i % 2) * 0.005, 0.05 - i * 0.008), V(s * sin(a), 0, cos(a)), V(s * cos(a), 0, -sin(a)), 0.4 + 0.2 * sin(i / 7 * 2.5), 0.08, [c.wing, c.wing, c.tip, c.bar]); }
  b[2].feather(V(s * 0.02, 0.012, -0.03), V(s, 0, 0.12).normalize(), V(0, 0, 1), 0.13, 0.05, [c.wing, c.tip]); for (const q of b) q.move(new THREE.Matrix4().makeScale(H0.wing, 1, H0.wing)); return b;
}
const thick = (r, k) => r.map(([z, y, a, b]) => [z, y, a * k, b * k]);
function collar(b, r, h, z, col) { for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, d = (i + 1) / 12 * PI * 2, gap = (a) => abs(((a / PI) % 2) - 1) < 0.12; if (gap(a) && gap(d)) continue; const P = (a, k) => V(sin(a) * r * (1 + k * 0.12), 0.045 + cos(a) * r * (1 + k * 0.12), z + (k ? 0.045 : -h)); b.quad(P(a, 0), P(d, 0), P(d, 1), P(a, 1), col); } return b; }
function strap(b, a0, a1, z0, z1, w, col) { for (const s of [1, -1]) { let q = null; for (let i = 0; i <= 8; i++) { const a = lerp(a0, a1, i / 8), z = lerp(z0, z1, i / 8) * H0.bl, [rx, y, ry] = rad(z), P = (d) => V(s * sin(a) * (rx + 0.012), y + cos(a) * (ry + 0.012), z + d), p = [P(-w), P(w)]; if (q) b.quad(q[0], p[0], p[1], q[1], col); q = p; } } return b; }
function tailor(E, c) { // комір, краватка, вилоги
  const cl = new B();
  for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, d = (i + 1) / 12 * PI * 2, gap = (a) => abs(((a / PI) % 2) - 1) < 0.12; if (gap(a) && gap(d)) continue; const P = (a, k) => V(sin(a) * 0.155 * (1 + k * 0.12), 0.045 + cos(a) * 0.155 * (1 + k * 0.12), -0.41 + (k ? 0.045 : -0.02)); cl.quad(P(a, 0), P(d, 0), P(d, 1), P(a, 1), SHIRT); }
  const tieD = rgb(c.tie).reduce((n, v) => n * 256 + (v * 0.78 | 0), 0); cl.quad(V(-0.02, -0.14, -0.45), V(0.02, -0.14, -0.45), V(0.034, -0.262, -0.33), V(-0.034, -0.262, -0.33), c.tie).quad(V(-0.034, -0.262, -0.33), V(0.034, -0.262, -0.33), V(0.04, -0.33, -0.19), V(-0.04, -0.33, -0.19), c.tie).tri(V(-0.04, -0.33, -0.19), V(0.04, -0.33, -0.19), V(0, -0.34, -0.12), tieD);
  for (const s of [1, -1]) cl.quad(V(s * 0.1, -0.09, -0.44), V(s * 0.165, -0.1, -0.39), V(s * 0.14, -0.262, -0.24), V(s * 0.03, -0.312, -0.1), c.lapel); E('torso', cl);
}
function tracksuit(E, c) { // комір і золотий ланцюг
  const b = collar(new B(), 0.205, 0.02, -0.4 * H0.bl, c.tie), n = 16; for (let i = 0; i < n; i++) { const a = lerp(-2.3, 2.3, i / (n - 1)), r = 0.262, k = cos(a / 2.3 * PI / 2); b.box(sin(a) * r, 0.02 - cos(a) * r - k * 0.035, -0.37 * H0.bl + (1 - k) * 0.05 + 0.02, 0.036, 0.032, 0.032, 0xf0b92e); }
  E('torso', b.loft([[-0.42, -0.29, 0.02, 0.02], [-0.4, -0.29, 0.05, 0.05], [-0.38, -0.29, 0.05, 0.05]], 8, 0xf6cb45));
}
function pilot(E, c) { // хутряний комір, ремені, тубус із донесенням і шарф
  const b = new B(), P = (i, k) => { const a = i / 14 * PI * 2, q = k / 5 * PI * 2, r = 0.056 * (i % 2 ? 1.12 : 0.9), R = 0.148 + cos(q) * r; return V(sin(a) * R, 0.045 + cos(a) * R, -0.4 * H0.bl + sin(q) * r); }; for (let i = 0; i < 14; i++) for (let k = 0; k < 5; k++) b.quad(P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1), (i + k) % 2 ? 0xfff1d6 : 0xf3dfba);
  strap(b, 0.35, 2.9, -0.3, -0.12, 0.022, 0x4c3122).box(0, -0.3, -0.13 * H0.bl, 0.07, 0.03, 0.07, BRASS); b.add(new B().loft([[-0.11, 0, 0.03, 0.03], [-0.1, 0, 0.045, 0.045], [0.1, 0, 0.045, 0.045], [0.11, 0, 0.03, 0.03]], 8, (m) => (abs(m.z) > 0.075 ? BRASS : 0x3f7f9e)).move(xf(0, 0.25, -0.12 * H0.bl, 0, PI / 2))); E('torso', b);
  for (let q = 0; q < 2; q++) for (let i = 0; i + 1 < ROWS; i++) { const f = new B().put([V(-0.045, 0.012, 0), V(0.045, -0.012, 0), V(0.045, -0.012, 0), V(-0.045, 0.012, 0)], rgb(dim(c.tie, (q ? 0.86 : 1) * (i % 2 ? 0.94 : 1.06)))), n = q * ROWS + i; f.bones = [n, n, n + 1, n + 1].map((r) => INDEX.get('s' + r)); E('torso', f); }
}
function holster(E) { E('torso', strap(new B(), 0.2, 2.6, -0.34, -0.06, 0.02, 0xb06a34)); }
function build(c, h) {
  setup(h); const { kind, bw: W, bl: Lb, limb: K } = h, wear = kind === 'boss' ? c.tie : c.suit, fur = { body: c.body, belly: c.belly };
  const sets = { body: [], fold: [], open: [] }, E = (bone, b, set = 'body') => sets[set].push([INDEX.get(bone), b]);
  // тулуб: піджак, спортивка, гольф або своє пір'я
  const suit = (m) => {
    const low = m.y < -0.02, z = m.z / Lb, w = m.x / W; if (kind === 'boss' && z < 0.1) return low && abs(w) < 0.045 ? dim(wear, 0.7) : z < -0.33 || (m.y > 0.02 && m.y < 0.15 && abs(w) > 0.12) ? WHITE : wear;
    if (kind === 'mini' && z < 0.02) return wear; if (kind === 'ace') return low && z > -0.4 ? c.belly : c.body; if (kind === 'agent' && m.z < 0.14) return low && m.z < -0.06 && abs(m.x) < (-m.z - 0.03) * 0.42 ? SHIRT : c.suit; return low ? c.belly : c.body; };
  E('torso', new B().loft(R, 12, suit)); if (kind === 'agent') tailor(E, c); else if (kind === 'boss') tracksuit(E, c); else if (kind === 'ace') pilot(E, c); else holster(E);
  for (let i = 0; i < 7; i++) E('t' + i, new B().feather(V(0, 0, 0), V(0, 0, 1), V(1, 0, 0), 0.36 - abs(i - 3) * 0.012, 0.1, [c.body, c.wing, c.bar, c.tip]));
  // шия: кільця-кістки, між ними натягнуті грані з відливом
  const N = 10, ring = (j) => [sin(j / N * PI * 2), cos(j / N * PI * 2), 0]; for (let i = 0; i + 1 < RINGS; i++) for (let k = 0; k < N; k++) { const col = kind === 'mini' && i < 3 ? wear : i === RINGS - 2 ? c.head : i >= 3 ? c.neck[(k + i) % 2] : c.neck[2 + (k + i) % 2], C = rgb(col).map((v) => v * (k < 2 || k > N - 3 ? 0.9 : 1)), q = new B(); q.put([V(...ring(k)), V(...ring(k + 1)), V(...ring(k + 1)), V(...ring(k))], C); q.bones = [i, i, i + 1, i + 1].map((r) => INDEX.get('n' + r)); sets.body.push([0, q]); }
  // голова, дзьоб, очі
  const H = new B().loft([[0.13, 0, 0.03, 0.03], [0.1, 0, 0.085, 0.085], [0.03, 0.012, 0.122, 0.12], [-0.05, 0.012, 0.118, 0.114], [-0.11, -0.004, 0.086, 0.082], [-0.145, -0.018, 0.045, 0.046]], 11, c.head);
  H.tube([V(0, -0.012, -0.12), V(0, -0.012, -0.18), V(0, -0.024, -0.225), V(0, -0.052, -0.243)], [0.036, 0.027, 0.017, 0.002], 6, c.beak).tube([V(0, -0.036, -0.12), V(0, -0.038, -0.17), V(0, -0.04, -0.2)], [0.027, 0.018, 0.003], 5, c.beak);
  const lid = new B(); for (const q of [1, -1]) {
    H.add(new B().loft([[-0.165, 0.014, 0.008, 0.008], [-0.148, 0.018, 0.018, 0.015], [-0.12, 0.014, 0.012, 0.01]], 5, 0xf2efe9).move(xf(q * 0.014, 0, 0))); const big = kind === 'mini', er = big ? 0.054 : 0.037, m = big ? xf(q * 0.103, 0.022, -0.062, 0, -q * 1.05) : xf(q * 0.106, 0.022, -0.05, 0, -q * 1.2), disc = (r, z, col, n = 9, dx = 0, dy = 0) => new B().put(Array.from({ length: n }, (_, i) => V(dx + cos(i / n * PI * 2) * r, dy + sin(i / n * PI * 2) * r, z)), rgb(col)).move(m);
    H.add(disc(er * 1.28, -0.002, 0xe9e4dc)).add(disc(er, -0.01, EYE)).add(disc(er * 0.56, -0.016, 0x0e0f13, 7)).add(disc(er * 0.2, -0.022, 0xffffff, 4, er * 0.22, er * 0.25)); lid.add(disc(er * 1.32, -0.027, c.head));
    if (kind === 'boss') H.add(new B().box(0, er * 1.35, -0.016, er * 2.5, 0.017, 0.02, 0x1d2027).move(xf(0, 0, 0, 0, 0, q * 0.38)).move(m)); if (kind !== 'agent') continue; // сердиті брови
    // темні окуляри
    H.quad(V(q * 0.152, 0.056, 0), V(q * 0.152, -0.018, -0.012), V(q * 0.1, -0.022, -0.13), V(q * 0.098, 0.056, -0.128), 0x101218, 0).quad(V(q * 0.152, 0.056, 0), V(q * 0.098, 0.056, -0.128), V(q * 0.07, 0.05, -0.1), V(q * 0.12, 0.05, 0), 0x3a4152, 0).box(q * 0.138, 0.044, 0.045, 0.012, 0.014, 0.1, 0x101218).quad(V(q * 0.098, 0.056, -0.128), V(q * 0.1, -0.02, -0.13), V(q * 0.05, -0.004, -0.158), V(q * 0.034, 0.05, -0.156), 0x101218, 0).quad(V(q * 0.146, 0.044, -0.017), V(q * 0.142, 0.03, -0.03), V(q * 0.124, 0.03, -0.077), V(q * 0.128, 0.044, -0.064), 0x6f7f9c, 0);
  } if (kind === 'agent') H.box(0, 0.046, -0.155, 0.08, 0.012, 0.012, 0x101218); if (kind === 'boss') H.box(0.075, -0.02, -0.112, 0.012, 0.02, 0.06, 0xe8c9a0);
  if (kind === 'mini') H.box(0.122, -0.02, 0.028, 0.026, 0.045, 0.04, 0x2b3047).tube([V(0.13, -0.03, 0.015), V(0.128, -0.062, -0.06), V(0.09, -0.07, -0.12)], [0.006, 0.006, 0.01], 4, 0x2b3047); E('head', H); E('lid', lid);
  for (const q of SIDE) {
    const s = sgn[q], F = lerp(1, K, 0.5); E('fold', folded(s, c), 'fold'); openWing(s, c).forEach((b, i) => E('w' + i + q, b, 'open'));
    E('thigh' + q, new B().loft(thick([[-0.03, 0, 0.05, 0.05], [0.03, 0, 0.1, 0.11], [0.12, 0, 0.082, 0.09], [0.2, 0, 0.042, 0.045], [0.225, 0, 0.034, 0.034]], K), 8, (m) => (kind === 'agent' ? (m.z > 0.19 ? SHIRT : wear) : kind === 'boss' ? (abs(m.x) > 0.08 ? WHITE : wear) : m.z > 0.14 ? c.belly : c.body)));
    E('shin' + q, new B().loft(thick([[0, 0, 0.034, 0.034], [0.03, 0, 0.026, 0.028], [0.06, 0, 0.03, 0.031], [0.09, 0, 0.024, 0.026], [0.12, 0, 0.029, 0.03], [0.15, 0, 0.024, 0.026], [0.185, 0, 0.032, 0.032]], lerp(1, K, 0.6)), 6, kind === 'ace' && s > 0 ? (m) => (m.z > 0.05 && m.z < 0.1 ? 0x3aa0c8 : FOOT) : FOOT));
    E('foot' + q, new B().loft([[-0.03, 0.022, 0.026 * F, 0.018], [0, 0.026, 0.034 * F, 0.024], [0.03, 0.022, 0.024 * F, 0.018]], 7, FOOT));
    TOES.forEach(([, n0], i) => { const n = n0 * F; E('a' + i + q, new B().tube([V(0, 0, 0), V(0, 0.012, -n * 0.45), V(0, 0, -n * 0.62)], [0.02 * F, 0.018 * F, 0.019 * F], 5, FOOT)); E('b' + i + q, new B().tube([V(0, 0, 0), V(0, 0.004, -n * 0.4)], [0.018 * F, 0.013 * F], 5, FOOT).tube([V(0, 0.004, -n * 0.38), V(0, 0.002, -n * 0.55), V(0, -0.016, -n * 0.68)], [0.012, 0.009, 0.001], 4, 0x33291f)); });
    E('upper' + q, new B().loft(thick([[-0.02, 0, 0.05, 0.05], [0.04, 0, 0.075, 0.075], [0.13, 0, 0.06, 0.062], [0.24, 0, 0.05, 0.05]], K), 8, (m) => (kind === 'ace' ? c.body : kind === 'boss' && m.x * s > 0.055 ? WHITE : wear))); E('fore' + q, new B().loft(thick([[-0.015, 0, 0.052, 0.052], [0.07, 0, 0.054, 0.054], [0.17, 0, 0.04, 0.04], [0.2, 0, 0.045, 0.045], [0.22, 0, 0.04, 0.04]], K), 8, (m) => (m.z > 0.18 ? { agent: SHIRT, boss: WHITE, ace: LEATHER, mini: c.tie }[kind] : kind === 'ace' ? c.wing : wear)));
    const hc = kind === 'ace' ? LEATHER : c.tip; E('grip' + q, hand(s, hc, true)); E('open' + q, hand(s, hc, false));
  }
  const out = {}; for (const k in sets) out[k] = pack(sets[k]); return out;
}
export function pack(list) { // [[кістка, B]] → одна геометрія для скелета
    const P = [], C = [], S = [], I = []; for (const [bone, b] of list) { const o = P.length / 3; for (const v of b.p) P.push(v); for (let i = 0; i < b.c.length; i += 3) C.push(b.c[i], b.c[i + 1], b.c[i + 2], 255); for (let i = 0; i < b.p.length / 3; i++) S.push(b.bones ? b.bones[i] : bone, 0, 0, 0); for (const i of b.i) I.push(i + o); }
    const g = new THREE.BufferGeometry(), n = P.length / 3, W = new Float32Array(n * 4); for (let i = 0; i < n; i++) W[i * 4] = 1; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(C), 4, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(S), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1)); g.boundingSphere = BALL; return g;
}
const plain = (b) => { const n = b.p.length / 3, C = new Uint8Array(n * 4), g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) C.set([b.c[i * 3], b.c[i * 3 + 1], b.c[i * 3 + 2], 255], i * 4); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.p), 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.i), 1)); g.computeBoundingSphere(); return g; };
const done = new Map(), memo = (k, f) => done.get(k) ?? (done.set(k, f()), done.get(k));
export const heroGeo = (skin, hero = 0) => memo('h' + skin + '.' + hero, () => build(PAL[skin], BUILD[hero]));
// фірмовий головний убір кожного героя
export const headgear = (skin, hero) => memo('f' + skin + '.' + hero, () => [fedora, flatCap, aviator, tuft][hero](PAL[skin]));
function flatCap() { const b = upright(new B().loft([[-0.055, 0, 0.13, 0.135], [-0.115, 0, 0.142, 0.15], [-0.15, 0, 0.1, 0.11]], 10, (m) => (Math.floor((m.x + 1) * 14) % 2 ? 0x5d5142 : 0x6e6250))); return plain(b.quad(V(-0.1, 0.07, -0.1), V(0.1, 0.07, -0.1), V(0.07, 0.045, -0.2), V(-0.07, 0.045, -0.2), 0x4a4136).move(xf(0, 0.012, 0))); }
function aviator() { // шолом льотчика й окуляри на лобі
  const g = upright(new B().loft([[0.03, 0, 0.11, 0.105], [-0.03, 0, 0.13, 0.133], [-0.1, 0, 0.112, 0.118], [-0.137, 0, 0.055, 0.06]], 10, LEATHER)).move(xf(0, 0, 0.028, 0.28)), Q = (i, y) => V(sin(i / 12 * PI * 2) * 0.131, y - cos(i / 12 * PI * 2) * 0.018, 0.012 - cos(i / 12 * PI * 2) * 0.13);
  for (const s of [1, -1]) g.add(new B().loft([[-0.085, 0.105, 0.03, 0.026], [-0.115, 0.1, 0.045, 0.037], [-0.135, 0.096, 0.038, 0.03]], 8, (m) => (m.z < -0.128 ? 0x7fd6f2 : BRASS)).move(xf(s * 0.047, 0, 0))); for (let i = 0; i < 12; i++) g.quad(Q(i, 0.062), Q(i + 1, 0.062), Q(i + 1, 0.09), Q(i, 0.09), 0x33261c); return plain(g);
}
function tuft(c) { // чубчик і окуляри, підняті на лоба
  const g = new B(); for (const s of [1, -1]) g.quad(V(s * 0.012, 0.085, -0.112), V(s * 0.088, 0.078, -0.09), V(s * 0.08, 0.122, -0.058), V(s * 0.014, 0.13, -0.075), 0x12131a, 0).quad(V(s * 0.088, 0.078, -0.09), V(s * 0.08, 0.122, -0.058), V(s * 0.082, 0.115, -0.05), V(s * 0.09, 0.075, -0.08), 0x2c2f3c, 0).tube([V(s * 0.088, 0.095, -0.075), V(s * 0.122, 0.055, 0.01), V(s * 0.112, 0.04, 0.06)], [0.006, 0.006, 0.004], 4, 0x12131a);
  g.box(0, 0.108, -0.098, 0.04, 0.01, 0.012, 0x12131a); for (let i = -1; i <= 1; i++) g.feather(V(0, 0.115, 0.03), V(i * 0.35, 1, 0.55 + abs(i) * 0.2).normalize(), V(1, -i * 0.35, 0).normalize(), 0.1, 0.045, [c.head, c.wing]); return plain(g);
}
function fedora(c) {
  const b = upright(new B().loft([[-0.09, 0, 0.125, 0.135], [-0.16, 0, 0.12, 0.13], [-0.215, 0, 0.09, 0.115], [-0.205, 0, 0.03, 0.06]], 11, (m) => (m.z > -0.13 ? c.tie : c.suit))); const n = 14;
  for (let i = 0; i < n; i++) { const P = (r, i, y) => V(sin(i / n * PI * 2) * r, y, cos(i / n * PI * 2) * r); b.quad(P(0.1, i, 0.092), P(0.1, i + 1, 0.092), P(0.205, i + 1, 0.098), P(0.205, i, 0.098), c.suit); } return plain(b.move(xf(0, 0, 0.015, 0.1, 0, -0.09)));
}
export const armour = (hero = 0) => memo('vest' + hero, () => { // бронежилет облягає тулуб поверх одягу
  setup(BUILD[hero]); const b = new B(), n = 14, Z = [-0.4, -0.31, -0.2, -0.09, 0.02, 0.08].map((z) => z * H0.bl), P = (i, k) => { const [rx, y, ry] = rad(Z[i]), a = k / n * PI * 2, o = 0.03 + 0.015 * sin(i / 5 * PI); return V(sin(a) * (rx + o), y + cos(a) * (ry + o), Z[i]); };
  for (let i = 0; i < 5; i++) for (let k = 0; k < n; k++) b.quad(P(i, k), P(i, k + 1), P(i + 1, k + 1), P(i + 1, k), i === 2 ? 0xc8402f : i === 0 || i === 4 ? 0x7d8894 : 0xaab4bd); const [, vy, vr] = rad(-0.13 * H0.bl); for (const x of [-0.09, 0, 0.09]) b.box(x, vy - vr - 0.01, -0.13 * H0.bl, 0.07, 0.07, 0.09, 0x5f6b78); return plain(b);
});

// Реалістична кішка: повадки й скелет — з гри, тіло — модель THE CAT'S BODY (ippolitagalloeft, CC-BY), посаджена на цей скелет, плюс хутро із шарів.
import * as THREE from 'three/webgpu';
import { attribute, float, hash, mix as tmix, mx_noise_float, smoothstep, texture, uv, vec3 } from 'three/tsl';
import { CatView as Base, CatsView as BaseView } from 'base:cats.js';
import { Q } from './view.js';
import { CM } from '../../../shared/config.js';
import { softBlob } from './people.js';
import { ell, cap, weights, hex, ss } from './sdf.js';

const { max, min, abs } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), BALL = new THREE.Sphere(V(0, 0.8, 0), 2.4);
let src; export const loadCat = (gltf) => { gltf.scene.traverse((o) => { if (o.isMesh) src = o; }); src.material.map.anisotropy = 4; };
// опорні точки на моделі: хребет (як контрольні точки гри), лапи, хвіст
const SPINE = [[1.05, 0.76], [0.95, 0.5], [0.9, 0], [0.92, -0.5], [1.08, -0.85], [1.2, -1.15]], X = 0.2;
const LIMB = { u: [[0.9, -0.58], [0.52, -0.57], 0.42], f: [[0.52, -0.57], [0.1, -0.63], 0.42], t: [[0.88, 0.55], [0.56, 0.42], 0.42], s: [[0.56, 0.42], [0.3, 0.72], 0.42], m: [[0.3, 0.72], [0.08, 0.47], 0.27] }, PAW = { p: [0.062, -0.67], h: [0.062, 0.42] };
const TAIL = [[1.05, 0.76], [1.2, 0.87], [1.32, 0.97], [1.46, 1.07], [1.59, 1.16], [1.71, 1.24], [1.81, 1.31], [1.9, 1.37]], EAR = [0.14, 1.31, -1.1], JAW = [0, 1.06, -1.12];
let rest; const LEG = /^[uftsm][LR]$/, sx = V(), sy = V();
// лапа не прокручується навколо себе: поперечна вісь завжди дивиться вбік
const side = (m, z) => { const l = z.length(); z.divideScalar(l); sx.set(1, 0, 0).addScaledVector(z, -z.x).normalize(); sy.crossVectors(z, sx); const p = m.elements, x = p[12], y = p[13], w = p[14]; return m.makeBasis(sx, sy, z.multiplyScalar(l)).setPosition(x, y, w); };
function tune(b) { for (const [q, s] of [['L', -1], ['R', 1]]) b['ear' + q].position.set(s * EAR[0], EAR[1] - SPINE[5][0], EAR[2] - SPINE[5][1]); b.jaw.position.set(0, JAW[1] - SPINE[5][0], JAW[2] - SPINE[5][1]); }
function bind() { // для кожної кістки — та сама система координат, але на моделі; різницю довжин бере на себе розтяг уздовж кістки
  if (rest) return rest; const v = new Base(0), b = v.b; tune(b); for (let i = 0; i < 150; i++) v.update({ x: 0, y: 0, z: 0, yaw: 0, mode: CM.WALK }, 1 / 60, 0, 0, 0);
  const all = b.all, name = all.map((o) => Object.keys(b).find((k) => b[k] === o)), M = all.map((o) => o.matrixWorld.clone()), B = [], L = [], ix = Object.fromEntries(name.map((n, i) => [n, i])), pos = (m) => V().setFromMatrixPosition(m), prim = (n, p) => L.push({ ...p, i: ix[n] });
  SPINE.forEach(([y, z], i) => v.ctl[i].set(0, y, z)); for (let i = 0; i < 14; i++) v.ring(i, i / 13 * 4.75); const rings = Array.from({ length: 14 }, (_, i) => b['r' + i].matrix.clone()); v.remove();
  for (let i = 0; i < 14; i++) { const a = max(0, i - 1), c = min(13, i + 1), k = pos(rings[a]).distanceTo(pos(rings[c])) / pos(M[ix['r' + a]]).distanceTo(pos(M[ix['r' + c]])); B[ix['r' + i]] = rings[i].clone().scale(V(1, 1, k)); const p = pos(rings[i]), w = i > 10 ? 0.15 : 0.19; prim('r' + i, ell(p.x, p.y, p.z, w, i > 10 ? 0.17 : 0.27, 0.12)); }
  const seg = (n, a, c, len) => { const m = M[ix[n]], d = c.clone().sub(a), z = V().setFromMatrixColumn(m, 2).normalize(), q = new THREE.Quaternion().setFromUnitVectors(z, d.clone().normalize()), R = LEG.test(n) ? side(new THREE.Matrix4().setPosition(a), d.clone().normalize()) : new THREE.Matrix4().extractRotation(m).premultiply(new THREE.Matrix4().makeRotationFromQuaternion(q)); B[ix[n]] = R.scale(V(1, 1, d.length() / len)).setPosition(a); };
  const free = (n, p) => { B[ix[n]] = new THREE.Matrix4().extractRotation(M[ix[n]]).setPosition(p); };
  for (const [q, s] of [['L', -1], ['R', 1]]) {
    for (const k in LIMB) { const [a, c, len] = LIMB[k], A = V(s * X, ...a), C = V(s * X, ...c); seg(k + q, A, C, len); const r = { u: [0.1, 0.09], f: [0.085, 0.06], t: [0.14, 0.12], s: [0.11, 0.06], m: [0.06, 0.055] }[k]; prim(k + q, cap(A.toArray(), C.toArray(), ...r)); }
    for (const k in PAW) { const p = V(s * X, ...PAW[k]); free(k + q, p); prim(k + q, ell(p.x, p.y, p.z - 0.03, 0.085, 0.05, 0.11)); } free('ear' + q, V(s * EAR[0], EAR[1], EAR[2])); free('lid' + q, V(0, 1.2, -1.15)); }
  for (let i = 0; i < 7; i++) { const A = V(0, ...TAIL[i]), C = V(0, ...TAIL[i + 1]); seg('t' + i, A, C, 0.17); prim('t' + i, cap(A.toArray(), C.toArray(), 0.08, 0.07)); }
  free('head', V(0, ...SPINE[5])); free('jaw', V(...JAW)); prim('head', ell(0, 1.2, -1.17, 0.2, 0.19, 0.19)); return (rest = { inv: B.map((m) => m.clone().invert()), L, ix, name });
}
const FUR = (b) => (b[0] === 'r' ? 0.045 : b === 'head' ? 0.016 : /^t\d/.test(b) ? 0.04 : /^[ut][LR]$/.test(b) ? 0.032 : /^[fs][LR]$/.test(b) ? 0.016 : 0.006);
let geos; function build() {
  if (geos) return geos; const { L, ix, name } = bind(), g0 = src.geometry, flat = (a) => { const o = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) o[i * a.itemSize + k] = a.getComponent(i, k); return o; }, P = flat(g0.attributes.position), N = flat(g0.attributes.normal), U = flat(g0.attributes.uv), I0 = g0.index.array, n = P.length / 3, SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), fur = new Float32Array(n), eye = new Float32Array(n), dir = [];
  const root = new Int32Array(n).map((_, i) => i), key = new Map(), top = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }; for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((c) => Math.round(P[i * 3 + c] * 2000)).join(); if (key.has(k)) root[i] = key.get(k); else key.set(k, i); } for (let i = 0; i < I0.length; i += 3) { const a = top(I0[i]); root[top(I0[i + 1])] = a; root[top(I0[i + 2])] = a; } const cnt = new Map(); for (let i = 0; i < n; i++) cnt.set(top(i), (cnt.get(top(i)) ?? 0) + 1); // дрібні окремі шматки — вуса
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], w = new Map(), bump = (b, v) => w.set(ix[b], (w.get(ix[b]) ?? 0) + v), bits = cnt.get(top(i)) < 200 && y > 0.9 && z < -0.9;
    if (bits) bump('head', 1); else { weights(L, 24, x, y, z).forEach((v, j) => { const nm = name[L[j].i]; if (/[LR]$/.test(nm) && (nm.endsWith('L') ? x > 0.03 : x < -0.03)) return; if (/^t\d/.test(nm) && (z < 0.7 || abs(x) > 0.16)) return; if (nm === 'head') v *= ss(-0.88, -1.05, z); if (nm === 'r13' || nm === 'r12') v *= ss(-1.16, -1.02, z); w.set(L[j].i, (w.get(L[j].i) ?? 0) + v); });
      const e = ss(1.29, 1.35, y) * ss(-0.98, -1.03, z); if (e) { for (const k of w.keys()) w.set(k, w.get(k) * (1 - e)); bump(x < 0 ? 'earL' : 'earR', e * 3); } }
    const t = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4); let s = t.reduce((a, b) => a + b[1], 0); if (!(s > 1e-9)) { t.length = 0; t.push([ix.r7, 1]); s = 1; } t.forEach(([j, v], k) => { SI[i * 4 + k] = j; SW[i * 4 + k] = v / s; fur[i] += FUR(name[j]) * v / s; });
    if (bits) fur[i] = 0; eye[i] = max(0, 1 - Math.hypot(abs(x) - 0.09, y - 1.155, z + 1.25) / 0.05) > 0 ? 1 : 0; fur[i] *= ss(0.05, 0.12, Math.hypot(abs(x) - 0.09, y - 1.155, z + 1.25)) * ss(-1.33, -1.22, z); const leg = /^[ufptsmh][LR]$/.test(name[t[0][0]]); dir.push(leg ? [0, -1.1, 0.25] : [0, -0.25, 1]);
  }
  const make = (J) => { const p = new Float32Array(n * 3 * J.length), a = (s, S, T) => { const o = new T(n * s * J.length); J.forEach((_, j) => o.set(S, j * n * s)); return new THREE.BufferAttribute(o, s); }, la = new Float32Array(n * J.length), I = [], d = V(); J.forEach((q, j) => { const o = j * n; la.fill(q, o, o + n); for (let i = 0; i < n; i++) { d.fromArray(N, i * 3); d.x += dir[i][0] * q; d.y += dir[i][1] * q; d.z += dir[i][2] * q; d.normalize().multiplyScalar(fur[i] * q); p[(o + i) * 3] = P[i * 3] + d.x; p[(o + i) * 3 + 1] = P[i * 3 + 1] + d.y; p[(o + i) * 3 + 2] = P[i * 3 + 2] + d.z; } for (let i = 0; i < I0.length; i += 3) if (!q || (fur[I0[i]] > 0.004 && fur[I0[i + 1]] > 0.004 && fur[I0[i + 2]] > 0.004)) I.push(I0[i] + o, I0[i + 1] + o, I0[i + 2] + o); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', a(3, N, Float32Array)); g.setAttribute('uv', a(2, U, Float32Array)); g.setAttribute('skinIndex', a(4, SI, Uint16Array)); g.setAttribute('skinWeight', a(4, SW, Float32Array)); g.setAttribute('rest', a(3, P, Float32Array)); g.setAttribute('eye', a(1, eye, Float32Array)); g.setAttribute('layer', new THREE.BufferAttribute(la, 1)); g.setIndex(I); g.boundingSphere = BALL; return g; };
  return (geos = { skin: make([0]), fur: Q.fx < 1 ? null : make(Array.from({ length: 10 }, (_, i) => (i + 1) / 10)) });
}
// чотири забарвлення з однієї фототекстури: рудий, сірий смугастий, чорно-білий, триколірний
const mats = {}; function mat(k, skin) {
  const id = k + skin; if (mats[id]) return mats[id]; const m = (mats[id] = new THREE.MeshStandardNodeMaterial({ side: k === 'fur' ? THREE.DoubleSide : THREE.FrontSide })), r = attribute('rest', 'vec3'), t = texture(src.material.map, uv()), c = t.rgb, l = c.dot(vec3(0.3, 0.59, 0.11)), hi = c.r.max(c.g).max(c.b), white = smoothstep(0.55, 0.3, hi.sub(c.r.min(c.g).min(c.b)).div(hi.max(0.01))).mul(smoothstep(0.16, 0.34, l)), n = mx_noise_float(r.mul(2.6).add(4)), n2 = mx_noise_float(r.mul(2.3).add(11)), e = attribute('eye', 'float'), pink = float(0);
  const coat = [c, tmix(vec3(l, l.mul(0.93), l.mul(0.82)).mul(smoothstep(0.02, 0.32, l).mul(0.75).add(0.35)).mul(1.05), c.mul(0.9), white.mul(0.6)), tmix(vec3(l.mul(0.16).add(0.004)), vec3(l.mul(1.25), l.mul(1.2), l.mul(1.12)), white), tmix(tmix(vec3(0.78, 0.72, 0.63).mul(l.mul(0.7).add(0.62)), c, smoothstep(0.02, 0.1, n)), vec3(l.mul(0.18).add(0.006)), smoothstep(0.12, 0.2, n2))][skin];
  const col = tmix(coat, c, e.mul(skin ? 1 : 0)); m.roughnessNode = tmix(float(0.86), float(0.12), e);
  if (k === 'skin') { m.colorNode = col.mul(Q.fx < 1 ? 1 : tmix(float(0.78), float(1), e)); m.opacityNode = t.a; m.alphaTest = 0.4; return m; }
  const y = attribute('layer', 'float'), q = r.mul(135).floor(), h = hash(q.dot(vec3(1, 157, 113)).add(9000)), h2 = hash(q.dot(vec3(31, 7, 211)).add(7000)); m.alphaTest = 0.5; m.opacityNode = h.greaterThan(y.mul(0.95)).select(float(1), float(0)); m.colorNode = col.mul(y.mul(0.5).add(0.72)).mul(h2.mul(0.4).add(0.82)); return m;
}
const tmp = new THREE.Matrix4();
function skeleton(rig) { const { inv, name } = bind(), leg = name.map((n) => LEG.test(n)), fix = new THREE.Matrix4(), zv = V(), s = new THREE.Skeleton(rig.all, inv); s.update = function () { const B = this.boneMatrices, L = this.bones; for (let i = 0; i < L.length; i++) tmp.multiplyMatrices(leg[i] ? side(fix.copy(L[i].matrixWorld), zv.setFromMatrixColumn(fix, 2)) : L[i].matrixWorld, inv[i]).toArray(B, i * 16); if (this.boneTexture) this.boneTexture.needsUpdate = true; }; return s; }
export class CatView extends Base {
  constructor(skin = 0) {
    super(skin); const old = this.g.children[0]; old.removeFromParent(); old.skeleton.dispose(); tune(this.b); const G = build(), sk = skeleton(this.b), one = (g, m) => { const o = new THREE.SkinnedMesh(g, m); o.bindMode = THREE.DetachedBindMode; o.bind(sk, new THREE.Matrix4()); o.boundingSphere = BALL; this.g.add(o); return o; };
    one(G.skin, mat('skin', skin)); const [bg, bm] = softBlob(); this.blob.geometry = bg; this.blob.material = bm; this.blob.scale.set(0.62, 1, 1.25); if (G.fur) this.fur = one(G.fur, mat('fur', skin));
  }
}
export const warmCats = () => { build(); };
export class CatsView extends BaseView {
  constructor(scene, fx, shots) { const tuft = Object.create(fx); tuft.feathers = (x, y, z, n, col) => { for (let i = 0; i < n; i++) shots.puff(x, y, z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.08, 0.35, 0.7, hex(col[i % 3]).reduce((a, v) => (a << 8) | v * 0.8, 0), 0.7); }; super(scene, tuft, shots); }
  sync(state, now) { // нових заводимо самі, далі працює код гри
    for (const [id, s] of state) if (!this.m.has(id)) this.m.set(id, { v: new CatView(s.skin).add(this.scene), buf: [], cur: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, mode: s.mode }, vy: 0, sp: 0, meow: 6 + Math.random() * 12, hiss: 0 }); super.sync(state, now);
  }
  update(dt, rt, phys, eye) { super.update(dt, rt, phys, eye); for (const o of [...this.m.values(), ...this.gone]) if (o.v.fur) o.v.fur.visible = Math.hypot(o.cur.x - eye.x, o.cur.y - eye.y, o.cur.z - eye.z) < 26; }
}

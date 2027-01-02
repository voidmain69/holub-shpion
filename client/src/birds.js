import * as THREE from 'three/webgpu';
import { models } from './view.js';
import { solidMat, charMat, teamMat, box, paint, merge, mat4 } from './geo.js';
import { makeRig, makeSkeleton, skinned, heroGeo, headgear, armour, solve, BUILD, RINGS, ROWS } from './hero.js';
import { LOOK } from './shots.js';
import { WEAPON_IDS, hasMod, F, weaponStats, CLASSES } from '../../shared/config.js';

export const SKIN = [ // тіло, голова, шия (відлив), крила
  [0x93a0b0, 0x5d6b7c, 0x3d8f7c, 0x6f7c8c], [0xf1efe9, 0xf6f4ee, 0xd9dde4, 0xdedad2], [0xb9683c, 0x8c4526, 0xd08a52, 0x8f4a2a],
  [0x474d57, 0x31363f, 0x4a4a86, 0x363b44], [0xa993c6, 0x7d64a3, 0xd08fc0, 0x8a73ab], [0xd3b98f, 0xb3956a, 0xe3c9a0, 0xa98b62],
];
const cache = new Map(), memo = (k, f) => cache.get(k) ?? (cache.set(k, f()), cache.get(k));

export const gun = (w, mods) => memo('gun' + w + '.' + mods, () => {
  if (WEAPON_IDS[w] === 'beak') { const o = box(0.001, 0.001, 0.001, 0); o.tip = [0, 0, 0]; return o; } // порожні лапи
  const id = WEAPON_IDS[w], g = models[id], b = g.boundingBox, P = g.attributes.position; let my = 0, n = 0; for (let i = 0; i < P.count; i++) if (P.getZ(i) < b.min.z + 0.03) { my += P.getY(i); n++; } my /= n || 1;
  const parts = [{ g }], top = id === 'sniper' ? b.max.y * 0.9 : b.max.y; let tip = b.min.z;
  if (hasMod(mods, 'silencer')) { parts.push({ g: models.silencer, m: mat4(0, my, tip - 0.14, 0, 1.1) }); tip -= 0.28; }
  if (hasMod(mods, 'comp')) { parts.push({ g: box(0.08, 0.08, 0.12, 0xb8783a), m: mat4(0, my, tip - 0.05) }); tip -= 0.1; }
  if (hasMod(mods, 'reddot')) parts.push({ g: models.reflex, m: mat4(0, top + 0.03, 0) });
  if (hasMod(mods, 'scope')) parts.push({ g: models.scope, m: mat4(0, top + 0.03, 0, 0, 1.15) });
  if (hasMod(mods, 'extmag')) parts.push({ g: box(0.05, 0.2, 0.09, 0x2b2e33), m: mat4(0, b.min.y - 0.06, -0.04, 0, 1, 1, 1, 0.2) });
  if (hasMod(mods, 'quickmag')) parts.push({ g: box(0.06, 0.07, 0.1, 0xd9a13b), m: mat4(0, b.min.y - 0.01, -0.04) });
  if (hasMod(mods, 'laser')) parts.push({ g: box(0.04, 0.04, 0.12, 0xe0352b), m: mat4(0.04, my - 0.06, tip + 0.28) });
  if (hasMod(mods, 'gyro')) parts.push({ g: paint(new THREE.TorusGeometry(0.07, 0.018, 5, 10), 0x4fc3b0), m: mat4(0, my - 0.09, tip + 0.36) });
  const o = merge(parts); o.tip = [0, my, tip]; return o;
});
// Де тримати зброю: [руків'я], [друга рука] у координатах моделі
const GRIP = { beak: [[0, 0, 0], [0, 0, 0]], pistol: [[0, -0.1, 0.2], [0, -0.13, 0.15]], smg: [[0, -0.09, 0.14], [0, 0.04, -0.2]], shotgun: [[0, -0.05, 0.24], [0, -0.05, -0.28]], rifle: [[0, -0.06, 0.17], [0, 0.06, -0.3]], sniper: [[0, -0.05, 0.2], [0, 0, -0.24]] };
// Перезаряджання: шлях лівої руки. F — цівка, M — магазин, L — під магазином, B — підсумок на поясі, R — затвор
const MAG = { beak: [0, 0, 0], pistol: [0, -0.2, 0.22], smg: [0, -0.18, 0.05], shotgun: [0, -0.09, -0.02], rifle: [0, -0.17, 0], sniper: [0, -0.08, 0.04] };
const SWAP = [[0, 'F'], [0.13, 'M'], [0.26, 'L'], [0.4, 'B'], [0.5, 'B'], [0.64, 'L'], [0.74, 'M'], [0.84, 'R'], [0.91, 'R'], [1, 'F']];
const SHELLS = [[0, 'F'], [0.12, 'B'], [0.27, 'M'], [0.32, 'M'], [0.44, 'B'], [0.57, 'M'], [0.62, 'M'], [0.72, 'B'], [0.84, 'M'], [0.88, 'M'], [1, 'F']];
const clip = () => memo('clip', () => box(0.05, 0.2, 0.085, 0x2b2e33)), shell = () => memo('shell', () => merge([{ g: box(0.045, 0.045, 0.1, 0xc8402f) }, { g: box(0.048, 0.048, 0.03, 0xd9a13b, 0, 0, 0.05) }]));
// спалах: ядро, конус уперед і промені; дуло дивиться в -Z
const flare = () => memo('flash', () => { const ray = (len, w, c, m) => ({ g: paint(new THREE.OctahedronGeometry(1, 0), c), m: m.multiply(new THREE.Matrix4().makeScale(w, w, len)) }), p = [ray(0.42, 0.1, 0xffc23d, mat4(0, 0, -0.32)), ray(0.26, 0.075, 0xfffbe0, mat4(0, 0, -0.24)), ray(0.12, 0.12, 0xfff3b8, mat4(0, 0, -0.03))]; for (let i = 0; i < 5; i++) { const a = i * 1.2566; p.push(ray(0.17, 0.035, i % 2 ? 0xffa22e : 0xffd45e, new THREE.Matrix4().makeRotationZ(a).multiply(mat4(0, 0.17, -0.09, 0, 1, 1, 1, Math.PI / 2 - 0.45)))); } return merge(p); });
const { sin, cos, PI, max, min, abs, floor } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), lerp = (a, b, k) => a + (b - a) * k, cl = (v, a = 0, b = 1) => max(a, min(b, v)), sm = (k) => k * k * (3 - 2 * k), wrap = (a) => Math.atan2(sin(a), cos(a));
const mesh = (g, m = solidMat) => new THREE.Mesh(g, m);
const BACK = 0.08, ARM = [0.28, 0.27]; // зсув моделі назад, довжини рук
// капелюхи: [модель, масштаб, висота на голові]
const HAT = [null, null, ['hat2', 0.74, 0.085], ['hat3', 0.72, 0.085], ['hat1', 0.72, 0.085]];
let shadowG, shadowM;

// ---------- пози ----------
// h* — таз і тулуб, hh/hf — голова над і перед шиєю, l*/r* — лапи, w* — крила, g* — зброя, on — чи тримає ліва рука зброю
const BASE = { hy: 0.45, hz: 0.04, tp: 0.62, tr: 0, ty: 0, hh: 0.3, hf: 0.09, hx: 0, hp: 0, hw: 0, hr: 0, lx: 0.13, ly: 0, lz: -0.03, lp: 0, lc: 0, rx: 0.13, ry: 0, rz: -0.03, rp: 0, rc: 0, wo: 0, w0: 0, w1: 0, w2: 0, ws: 0, wf: 0, tf: 0.12, tl: 0.1, gx: 0.13, gy: 0.62, gz: -0.5, gp: 0, low: 0, on: 1, up: 0 };
const KEYS = Object.keys(BASE), copy = (to, from) => { for (let i = 0; i < KEYS.length; i++) to[KEYS[i]] = from[KEYS[i]]; };
const jerky = (t, seq, dur) => { const i = floor(t / dur), at = (n) => seq[((n % seq.length) + seq.length) % seq.length]; return lerp(at(i - 1), at(i), sm(cl((t / dur - i) * 6))); }; // птахи рухають головою ривками
const FOOT = [0, 0, 0, 0], gait = (p, stride, lift, duty) => { p = ((p % 1) + 1) % 1; if (p < duty) { FOOT[0] = lerp(-stride, stride, p / duty); FOOT[1] = FOOT[2] = FOOT[3] = 0; } else { const k = (p - duty) / (1 - duty); FOOT[0] = lerp(stride, -stride, sm(k)); FOOT[1] = sin(k * PI) * lift; FOOT[2] = -sin(k * PI) * 0.9 * (1 - k) + 0.35 * k * (1 - k); FOOT[3] = sin(k * PI); } return FOOT; };
const nod = (p) => { p = ((p % 1) + 1) % 1; return p < 0.62 ? lerp(-0.5, 0.5, p / 0.62) : lerp(0.5, -0.5, sm((p - 0.62) / 0.38)); }; // голова «висить» на місці, потім кивок уперед
// v: t — час, step — фаза кроку, wing — фаза змаху, sp — швидкість, mx/mz — напрямок руху відносно тіла, ready — наскільки піднята зброя, pitch, rel
function pose(name, v, a, h) { // h — будова героя: короткі ноги — коротший крок і нижчий таз
  copy(a, BASE); a.hy *= h.leg; const L7 = lerp(0.7, 1, h.leg), t = v.t, br = sin(t * 2.2), look = cl(v.rel, -1.2, 1.2);
  if (name === 'idle') { const q = 1 - v.ready; a.tp += br * 0.015; a.hh += br * 0.008; a.hw = look + jerky(t, [0, 0.55, 0.55, -0.2, -0.75, 0], 0.95) * q; a.hr = jerky(t, [0, 0.12, -0.18, 0, 0.1, 0], 0.95) * q; a.rz = 0.03; a.lz = -0.08; a.gy = a.hy + 0.12 + br * 0.006; a.low = -0.4; a.gz = -0.46; a.gx = 0.12; }
  else if (name === 'walk' || name === 'run') {
    const r = name === 'run', p = v.step, st = (r ? 0.27 : 0.18) * L7, li = r ? 0.19 : 0.1, du = r ? 0.46 : 0.6, s2 = sin(p * PI * 2), up = abs(sin(p * PI * 2 + 0.5));
    let q = gait(p, st, li, du); a.lz = q[0] * v.mz; a.lx = 0.11 + q[0] * v.mx; a.ly = q[1]; a.lp = q[2]; a.lc = q[3]; q = gait(p + 0.5, st, li, du); a.rz = q[0] * v.mz; a.rx = 0.11 - q[0] * v.mx; a.ry = q[1]; a.rp = q[2]; a.rc = q[3];
    a.hy += up * (r ? 0.07 : 0.022) - (r ? 0.03 : 0.015); a.tr = s2 * (r ? 0.07 : 0.1) - v.mx * 0.1; a.ty = s2 * 0.08; a.tp = r ? 0.4 : 0.56; a.hh = r ? 0.27 : 0.3; a.hf = (r ? 0.18 : 0.1) - nod(p * 2) * (r ? 0.07 : 0.13); a.hw = look; a.gy = a.hy + (r ? 0.14 : 0.17); a.low = r ? 0.45 : -0.18; a.gx = 0.14 + s2 * 0.02; a.gz = r ? -0.52 : -0.49; a.tl = 0.2 + up * 0.1;
  } else if (name === 'cover') { a.tp = 1.02; a.hy += 0.03; a.hz = 0.02; a.tl = 0.75; a.hh = 0.31; a.hf = 0.03; a.hw = cl(v.rel, -1.35, 1.35); a.gx = 0.15; a.gy = a.hy + 0.34; a.gz = -0.42; a.low = 1.15; a.lz = -0.07; a.rz = -0.1; a.lx = a.rx = 0.16; if (v.sp > 0.5) { const s = sin(v.step * PI * 2); a.lx += s * 0.08; a.rx -= s * 0.08; a.ly = max(0, cos(v.step * PI * 2)) * 0.07; a.ry = max(0, -cos(v.step * PI * 2)) * 0.07; } }
  else if (name === 'fly' || name === 'glide') { // що швидше летить, то рівніше лежить у повітрі; на місці висить майже сторч
    const g = name === 'glide', p = v.wing, s = sin(p), hov = g ? 0 : 1 - cl(v.sp / 9); a.hy = 0.62; a.tp = lerp(g ? 0.02 : 0.12, 0.62, hov) + v.pitch * lerp(0.5, 0.25, hov); a.tr = -v.mx * cl(v.sp / 14) * 0.35; a.hh = lerp(0.12, 0.27, hov); a.hf = lerp(0.24, 0.12, hov); a.hw = look; a.wo = 1; a.tf = g ? 0.75 : lerp(0.35, 0.8, hov) + 0.15 * cos(p); a.tl = g ? 0.05 : lerp(0.02, 0.35, hov);
    if (g) { a.w0 = 0.2 + sin(t * 5) * 0.02; a.w1 = -0.04; a.w2 = 0.12 + sin(t * 7) * 0.03; a.ws = -0.25; } else { a.w0 = 0.72 * s + 0.12; a.w1 = 0.5 * sin(p - 0.75); a.w2 = 0.62 * sin(p - 1.35); a.wf = max(0, cos(p)) * 0.75; a.ws = -0.12 * cos(p) - hov * 0.15; a.hy -= 0.045 * sin(p - 0.5); }
    const z = lerp(0.36, 0.16, hov) * L7; a.lx = a.rx = 0.09; a.ly = a.ry = a.hy - lerp(0.13, 0.3, hov) - v.pitch * 0.12; a.lz = a.rz = z; a.lp = a.rp = lerp(-2.5, -1.7, hov); a.lc = a.rc = 0.9; a.gx = 0.14; a.gy = a.hy - lerp(0.14, -0.08, hov); a.gz = -0.56; a.up = -0.1;
  } else if (name === 'slide') { a.hy = 0.23 + abs(sin(t * 23)) * 0.008; a.hz = 0.1; a.tp = 1.12; a.tl = 1.05; a.tf = 0.5; a.hh = 0.27; a.hf = 0.02; a.hp = 0.12; a.hw = look; a.hy += (h.bw - 1) * 0.12; a.lz = -0.56 * L7; a.rz = -0.44 * L7; a.ly = 0.09; a.ry = 0.2; a.lp = 1.15; a.rp = 0.95; a.lx = 0.17; a.rx = 0.15; a.tr = 0.09 + sin(t * 9) * 0.03; a.gx = 0.13; a.gy = 0.5; a.gz = -0.52; a.wo = 0.62; a.w0 = 0.5 + sin(t * 16) * 0.05; a.w1 = -0.35; a.w2 = 0.3 + sin(t * 16 + 1) * 0.08; a.ws = 0.6; }
  else if (name === 'sit') { const m = v.sp > 0.6 ? 1 : 0, s = sin(v.step * PI * 2) * m; a.hy = 0.23 * h.bw ** 0.4; a.tp = 0.98 + br * 0.015 + s * 0.05; a.tr = s * 0.08; a.tl = 0.98; a.hh = 0.29 + br * 0.008; a.hw = look + jerky(t, [0, -0.5, 0.4, 0], 1.3) * (1 - v.ready) * (1 - m); a.lz = -0.31 * L7 + s * 0.09; a.rz = -0.31 * L7 - s * 0.09; a.ly = a.ry = 0.06; a.lp = 0.95 + max(0, sin(t * 5)) * 0.25 * (1 - m); a.rp = 0.95; a.lx = a.rx = 0.17; a.gx = 0.11; a.gy = 0.43; a.gz = -0.47; a.low = 0.12; }
  else if (name === 'eat') { const d = 1 - abs(sin(t * 6.5)) * 0.5; a.tp = lerp(0.35, -0.28, d); a.hh = lerp(0.25, h.hs > 1.3 ? -0.08 : -0.27 - (h.leg - 1) * 0.6, d); a.hf = lerp(0.12, 0.17, d); a.hp = lerp(0, -0.95, d); a.tl = -0.05; a.gx = 0.3; a.gy = a.hy - 0.02; a.gz = -0.1; a.low = -0.7; a.on = 0; a.lz = -0.1; }
  const r = v.ready; if (r > 0 && name !== 'fly' && name !== 'glide' && name !== 'eat') { // зброя піднята до ока
    const low = name === 'sit' || name === 'slide'; a.low *= 1 - r; a.gy = lerp(a.gy, low ? a.hy + 0.36 : a.hy + (name === 'run' ? 0.26 : 0.35), r); a.gz = lerp(a.gz, -0.6, r); a.gx = lerp(a.gx, 0.09, r); if (!low && name !== 'cover') { a.hh = lerp(a.hh, 0.25, r); a.hf = lerp(a.hf, 0.16, r); a.hr = lerp(a.hr, 0.1, r); } if (name === 'idle') { a.lz = lerp(a.lz, -0.16, r); a.rz = lerp(a.rz, 0.13, r); a.lx = lerp(a.lx, 0.16, r); }
  }
  if (name !== 'eat' && name !== 'slide') a.hp += cl(v.pitch * 0.55, -0.6, 0.6); return a;
}
// Точки тіла (y, z), якими мертвий голуб може торкатися землі
const HULL = BUILD.map((h) => { const r = 0.27 * lerp(1, h.bw, 0.75), q = (y, z) => [y * h.size, z * h.size * h.bl + BACK]; return [q(0.48 + r, -0.13), q(0.6, 0.23), q(0.51 + 0.12 * h.hs, -0.75), q(0.27, -0.85), q(0.41, 0.78), q(0.05, -0.05), q(0.39 - r, -0.2)]; });
const LONG = { smg: 0.03, shotgun: 0.09, rifle: 0.09, sniper: 0.09 }; // довгу зброю тримає ближче до плеча

const t1 = V(), t2 = V(), t3 = V(), a5 = V(), a6 = V(), BM = new THREE.Matrix4(), EU = new THREE.Euler(), n0 = V(), nA = V(), nB = V(), n3 = V(), d0 = V(), d3 = V(), np = V(), nd = V(), nx = V(), ny = V(), ha = V(), hb = V(), hk = V(), pole = V(), CUP = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0))).premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -0.55)), Q1 = new THREE.Quaternion();
export function place(o, a, b, len) { o.position.copy(a); t1.subVectors(b, a); const l = t1.length(); o.scale.z = l / len; t1.normalize(); t2.set(0, 1, 0).addScaledVector(t1, -t1.y); if (t2.lengthSq() < 0.02) t2.set(0, 0, -1).addScaledVector(t1, t1.z); t2.normalize(); t3.crossVectors(t2, t1); o.quaternion.setFromRotationMatrix(BM.makeBasis(t3, t2, t1)); }
export function ik(a, b, l1, l2, p, out) { t1.subVectors(b, a); const L = max(0.05, t1.length()), k = max(1, L / (l1 + l2) / 0.998), u = l1 * k, f = l2 * k; t1.normalize(); const c = cl((u * u + L * L - f * f) / (2 * u * L), -1, 1), h = Math.sqrt(1 - c * c) * u; t2.copy(p).addScaledVector(t1, -p.dot(t1)).normalize(); return out.copy(a).addScaledVector(t1, c * u).addScaledVector(t2, h); }

export class BirdView {
  constructor(skin, hat, hero = 0) {
    this.cls = CLASSES[hero] ?? CLASSES[0]; const h = (this.h = BUILD[hero] ?? BUILD[0]), SIZE = h.size; this.hull = HULL[BUILD.indexOf(h)]; this.shoulder = V(0.2 * h.bw, -0.03, -0.29 * h.bl);
    this.g = new THREE.Group(); this.g.rotation.order = 'YXZ'; this.in = new THREE.Group(); this.in.scale.setScalar(SIZE); this.in.position.z = BACK; this.g.add(this.in);
    const r = (this.b = makeRig(h)), sk = makeSkeleton(r), G = heroGeo(skin, BUILD.indexOf(h)); this.bodyM = skinned(G.body, charMat, sk); this.foldM = skinned(G.fold, charMat, sk); this.openM = skinned(G.open, charMat, sk);
    this.onHead = new THREE.Group(); this.onBody = new THREE.Group(); for (const q of [this.onHead, this.onBody]) q.matrixAutoUpdate = false;
    this.hat = hat === 1 ? mesh(headgear(skin, BUILD.indexOf(h)), charMat) : HAT[hat] ? mesh(models[HAT[hat][0]], charMat) : null; if (HAT[hat]) { this.hat.scale.setScalar(HAT[hat][1]); this.hat.position.set(0, HAT[hat][2], 0.01); this.hat.rotation.x = 0.06; } if (this.hat) this.onHead.add(this.hat);
    this.helm = mesh(models.hardhat); this.helm.scale.set(0.76, 0.72, 0.8); this.helm.position.set(0, -0.045, 0.02); this.onHead.add(this.helm); this.vest = mesh(armour(BUILD.indexOf(h)), charMat); this.onBody.add(this.vest);
    this.gunP = new THREE.Group(); this.gunP.rotation.order = 'YXZ'; this.gunP.scale.setScalar(1 / SIZE); this.gun = mesh(models.pistol); this.gunP.add(this.gun); this.flash = mesh(flare(), memo('flashM', () => new THREE.MeshBasicMaterial({ vertexColors: true }))); this.flash.visible = false; this.gun.add(this.flash);
    this.clip = mesh(clip()); this.clip.visible = false; this.clip.scale.setScalar(1 / SIZE); this.in.add(this.bodyM, this.foldM, this.openM, this.onHead, this.onBody, this.gunP, this.clip);
    shadowG ??= new THREE.CircleGeometry(0.5, 14).rotateX(-PI / 2); shadowM ??= new THREE.MeshBasicMaterial({ color: 0x1a2028, transparent: true, opacity: 0.32, depthWrite: false }); this.sh = new THREE.Mesh(shadowG, shadowM); this.sh.renderOrder = 1;
    this.v = { t: Math.random() * 9, step: 0, wing: 0, sp: 0, mx: 0, mz: 1, ready: 0, pitch: 0, rel: 0 }; this.a = { ...BASE }; this.to = { ...BASE }; this.snap = { ...BASE }; this.name = 'idle'; this.mix = 1; this.sq = this.sqv = 0; this.kick = this.lit = this.hurt = this.swing = this.hot = 0; this.blaze = 1; this.key = ''; this.rl = -1; this.rw = 0; this.vy = 0; this.fell = null; this.last = null; this.acc = 0; this.tick = Math.random() * 4 | 0;
  }
  setTeam(t) { if (t === (this.team ?? 0)) return; this.team = t; const m = teamMat(t); for (const o of [this.bodyM, this.foldM, this.openM, this.vest]) o.material = m; if (this.hat) this.hat.material = m; }
  // b: {x,y,z,yaw,pitch,byaw,flags,weapon,mods}, speed — для кроків, floor — висота землі під голубом
  // every — далеких і невидимих голубів анімуємо не щокадру, а раз на кілька кадрів; рухаються вони все одно плавно
  update(b, dt, speed, floor, now, every = 1) {
    this.acc += dt; if (every > 1 && !this.fell && this.last && ++this.tick % every) { this.g.position.set(b.x, b.y, b.z); this.g.rotation.y = b.byaw; this.sh.position.set(b.x, floor + 0.05, b.z); this.beat = this.ejected = false; return; } dt = this.acc; this.acc = 0;
    const f = b.flags, v = this.v, k = 1 - Math.exp(-12 * dt), id = WEAPON_IDS[b.weapon]; if (this.fell) { this.fell = null; this.g.scale.setScalar(1); this.last = null; this.name = 'idle'; this.mix = 1; }
    const h9 = min(dt, 0.05); this.sqv += (-340 * this.sq - 15 * this.sqv) * h9; this.sq = cl(this.sq + this.sqv * h9, -0.3, 0.25); this.stretch();
    this.g.visible = !(f & F.PROT && (now * 7 | 0) % 2); this.g.position.set(b.x, b.y, b.z); this.g.rotation.set(0, b.byaw, 0);
    const key = b.weapon + '.' + b.mods; if (key !== this.key) { this.key = key; this.rl = -1; this.gun.geometry = gun(b.weapon, b.mods); }
    this.vest.visible = !!(f & F.ARMOR); this.helm.visible = !!(f & F.HELM); if (this.hat) this.hat.visible = !this.helm.visible;
    // напрямок руху відносно тіла: лапи крокують саме туди, куди голуб іде — вперед, боком чи назад
    const L = this.last; if (L && dt > 0) { const dx = b.x - L.x, dz = b.z - L.z, d = Math.hypot(dx, dz), c = cos(b.byaw), s = sin(b.byaw), q = 1 - Math.exp(-9 * dt); if (d > 0.002 && d < 3) { v.mx = lerp(v.mx, (dx * c - dz * s) / d, q); v.mz = lerp(v.mz, (dx * s + dz * c) / -d, q); } else if (speed < 0.3) { v.mx = lerp(v.mx, 0, q); v.mz = lerp(v.mz, 1, q); } this.vy = lerp(this.vy, cl((b.y - L.y) / dt, -30, 30), q); }
    if (L) { L.x = b.x; L.y = b.y; L.z = b.z; } else this.last = { x: b.x, y: b.y, z: b.z };
    const fly = !!(f & F.FLY), eat = !!(f & F.EAT), mv = speed > 0.6, run = speed > 7, glide = fly && !(f & (F.RUN | F.BOOST)) && speed > 5 && this.vy < (this.name === 'glide' ? -1 : -2.2), name = eat ? 'eat' : fly ? (glide ? 'glide' : 'fly') : f & F.SLIDE ? 'slide' : f & F.SIT ? 'sit' : f & F.COVER ? 'cover' : mv ? (run ? 'run' : 'walk') : 'idle';
    if (name !== this.name) { copy(this.snap, this.a); this.name = name; this.mix = 0; } this.mix = min(1, this.mix + dt * (name === 'slide' || fly ? 8 : 6));
    this.hot = max(0, this.hot - dt); v.t += dt; v.sp = lerp(v.sp, speed, k); v.pitch = b.pitch; v.rel = wrap(b.yaw - b.byaw); v.step += dt * min(run ? 4.3 : 3.2, max(1.1, speed * (run ? 0.42 : 0.7))); v.ready = lerp(v.ready, f & F.AIM || this.hot > 0 || (f & F.RELOAD && !(f & F.COVER)) ? 1 : 0, k);
    const was = v.wing; if (fly && !glide) v.wing += dt * (f & F.BOOST ? 32 : f & F.RUN ? 25 : 18); this.beat = Math.floor((was - 2.4) / 6.2832) !== Math.floor((v.wing - 2.4) / 6.2832); // мить, коли крила б'ють униз
    const a = this.a, to = pose(name, v, this.to, this.h), m = sm(this.mix); if (m < 1) for (let i = 0; i < KEYS.length; i++) { const q = KEYS[i]; a[q] = lerp(this.snap[q], to[q], m); } else copy(a, to);
    this.kick = max(0, this.kick - dt * 9); this.hurt = max(0, this.hurt - dt * 5); this.swing = max(0, this.swing - dt * 5); a.tr += sin(this.hurt * 9) * this.hurt * 0.3; a.tp += this.kick * 0.05 - this.swing * 0.55; a.hf += this.swing * 0.2; a.hh -= this.swing * 0.08; a.hp -= this.swing * 0.35; a.hz -= this.swing * 0.12;
    // зброя обертається навколо голуба за прицілом; у прикритті з опущеним прицілом — стволом угору
    const [grip, fore] = GRIP[id], turn = f & F.COVER && !(f & F.AIM) && this.hot <= 0 ? cl(v.rel, -1.1, 1.1) : v.rel, long = LONG[id] ?? 0, h = this.h, gz = a.gz * lerp(1, h.bl, 0.7) - (h.bw - 1) * 0.15 + long * 0.9, gx = (a.gx + long * 0.7) * lerp(1, h.bw, 0.5), cs = cos(turn), sn = sin(turn), lift = cl(b.pitch, -1, 1) * (fly ? 0 : 0.08);
    this.gunP.position.set(gx * cs + gz * sn, a.gy + lift, -gx * sn + gz * cs + a.hz - 0.04); this.gunP.rotation.set(b.pitch * (1 - min(1, abs(a.low))) + a.low + this.kick * 0.22, turn, 0);
    this.gun.visible = true; this.gun.position.set(-grip[0], -grip[1], -grip[2] + this.kick * 0.1); this.flash.visible = this.lit > 0; this.lit -= dt * 17; if (this.flash.visible) { this.flash.position.set(...this.gun.geometry.tip); this.flash.rotation.z = Math.random() * 6.28; this.flash.scale.setScalar(this.blaze * (0.8 + Math.random() * 0.4)); }
    // перезаряджання: зброя нахиляється магазином до лівої руки, рука міняє магазин (або докладає набої) і смикає затвор
    const rel0 = this.rl; let u = 0; if (f & F.RELOAD) { this.rl = this.rl < 0 ? 0 : this.rl + dt * 1000 / weaponStats(id, b.mods, this.cls).reload; u = min(0.999, this.rl); } else this.rl = -1;
    this.rw += ((f & F.RELOAD && u < 0.93 ? 1 : 0) - this.rw) * k; const pump = id === 'shotgun', path = pump ? SHELLS : SWAP; this.gunP.rotation.x += this.rw * 0.3; this.gunP.rotation.z = -this.rw * 0.55; if (!pump && u > 0.85 && u < 0.92) this.gun.position.z += 0.05;
    this.ejected = !pump && rel0 >= 0 && rel0 < 0.26 && this.rl >= 0.26; // цієї миті старий магазин випав
    this.body(); this.gunP.updateMatrix(); this.gun.updateMatrix(); this.hold(this.b.gripR, 1, grip, id); let off = a.on < 0.5 || id === 'beak';
    if (!off && this.rl >= 0) {
      let i = 1; while (path[i][0] < u) i++; const [t0, p0] = path[i - 1], [q1, p1] = path[i]; this.spot(p0, id, a5); this.spot(p1, id, a6); a5.lerp(a6, sm((u - t0) / (q1 - t0))); const h = this.b.gripL; h.position.copy(a5); h.quaternion.setFromEuler(EU.set(-0.5, -0.5, 0, 'YXZ')); this.arm(-1, h);
      this.clip.visible = pump ? path.some(([t, n], i) => n === 'B' && u >= t && u < path[i + 1][0]) : (u > 0.13 && u < 0.26) || (u > 0.45 && u < 0.74); if (this.clip.visible) { this.clip.geometry = pump ? shell() : clip(); this.clip.position.copy(a5); if (!pump) this.clip.position.y += 0.06; this.clip.rotation.copy(this.gunP.rotation); }
    } else { this.clip.visible = false; if (off) { const h = this.b.openL; h.position.set(-0.36 * lerp(1, this.h.bw, 0.6), a.hy - 0.05 + sin(v.t * 4) * 0.01, a.hz + 0.06); h.quaternion.setFromEuler(EU.set(-0.9, 0.5, 0, 'YXZ')); this.arm(-1, h); } else this.hold(this.b.gripL, -1, fore, id); }
    this.hands(false, off); this.finish(); this.sh.visible = this.g.visible && b.y - floor < 40; this.sh.position.set(b.x, floor + 0.05, b.z); this.sh.scale.setScalar(1 + (b.y - floor) * 0.035);
  }
  // пружність: k < 0 — присів від удару об землю, k > 0 — витягнувся на зльоті; об'єм лишається тим самим
  bounce(k) { this.sqv += k; }
  stretch() { const s = this.h.size, w = s / Math.sqrt(1 + this.sq); this.in.scale.set(w, s * (1 + this.sq), w); }
  // долоня на зброї: пістолет обхоплює двома руками, довгу зброю підтримує знизу
  hold(h, s, at, id) {
    const cup = s < 0 && id !== 'pistol'; if (cup) h.position.set(at[0] - 0.01, at[1] - 0.055, at[2] + 0.02); else h.position.set(at[0] + s * 0.036, at[1] + (s > 0 ? 0.02 : 0), at[2] + (s > 0 ? 0.03 : 0.0)); h.position.applyMatrix4(this.gun.matrix).applyMatrix4(this.gunP.matrix);
    Q1.setFromEuler(EU.copy(this.gunP.rotation)); if (cup) h.quaternion.copy(Q1).multiply(CUP); else h.quaternion.copy(Q1).multiply(Q1.setFromEuler(EU.set(0, s > 0 ? 0 : -0.25, 0))); this.arm(s, h);
  }
  arm(s, h) { const q = s > 0 ? 'R' : 'L', b = this.b; ha.copy(this.shoulder); ha.x *= s; ha.applyMatrix4(b.torso.matrix); hb.set(0, -0.005, 0.035).applyQuaternion(h.quaternion).add(h.position); ik(ha, hb, ARM[0], ARM[1], pole.set(s * 0.75, -0.75, 0.35), hk); place(b['upper' + q], ha, hk, 0.24); place(b['fore' + q], hk, hb, 0.22); }
  hands(openR, openL) { const b = this.b; b.gripR.scale.setScalar(openR ? 0 : 1); b.openR.scale.setScalar(openR ? 1 : 0); b.gripL.scale.setScalar(openL ? 0 : 1); b.openL.scale.setScalar(openL ? 1 : 0); }
  finish() { solve(this.b); this.onHead.matrix.copy(this.b.head.matrixWorld); this.onBody.matrix.copy(this.b.torso.matrixWorld); this.onHead.matrixWorldNeedsUpdate = this.onBody.matrixWorldNeedsUpdate = true; }
  // тулуб, хвіст, крила, шия, голова й лапи за параметрами пози this.a
  body() {
    const a = this.a, b = this.b, h = this.h, T = b.torso; T.position.set(0, a.hy, a.hz); T.rotation.set(a.tp, a.ty, a.tr); T.updateMatrix(); const t = this.v.t, fold = cl(1 - a.wo * 2.2);
    this.foldM.visible = fold > 0.02; b.fold.scale.set(lerp(0.9, 1, fold), lerp(0.92, 1, fold), 1); b.tail.rotation.x = -a.tl; for (let i = 0; i < 7; i++) b['t' + i].rotation.y = (i - 3) * lerp(0.05, 0.27, a.tf);
    const o = cl(a.wo * 1.6 - 0.1); this.openM.visible = o > 0.05; for (const q of ['L', 'R']) { const s = q === 'R' ? 1 : -1, w = b['w0' + q]; w.scale.setScalar(max(0.01, o)); w.rotation.set(0, -s * (a.ws + (1 - o) * 1.1), s * a.w0); b['w1' + q].rotation.set(0, -s * a.wf * 0.25, s * a.w1); b['w2' + q].rotation.set(0, -s * a.wf * 0.8, s * a.w2); }
    // голова тримається рівно, шия дотягується до неї плавною кривою
    n0.set(0, 0.055, -0.4 * h.bl).applyMatrix4(T.matrix); const H = b.head; H.position.set(n0.x + a.hx - sin(a.ty) * 0.1, n0.y + a.hh * lerp(1, h.hs, 0.42), n0.z - a.hf); H.scale.setScalar(h.hs); H.rotation.set(a.hp, a.hw, a.hr); H.updateMatrix(); b.lid.scale.setScalar(this.fell || t % 3.1 > 2.98 || t % 4.7 > 4.6 ? 1 : 0);
    n3.set(0, -0.045, 0.045).applyMatrix4(H.matrix); d0.set(0, 0.482, -0.876).transformDirection(T.matrix); d3.set(0, 0.97, -0.243).applyEuler(EU.set(a.hp * 0.9, 0, 0, 'YXZ')); n0.addScaledVector(d0, -0.05); const l = n0.distanceTo(n3) * 0.42; nA.copy(n0).addScaledVector(d0, l); nB.copy(n3).addScaledVector(d3, -l);
    for (let i = 0; i < RINGS; i++) { const k = i / (RINGS - 1), u = 1 - k, r = lerp(h.neck, 0.108 * h.hs, sm(min(1, k * 1.15))) * (1 + (h.nr - 1) * sin(k * PI) * 0.9); np.set(0, 0, 0).addScaledVector(n0, u ** 3).addScaledVector(nA, 3 * u * u * k).addScaledVector(nB, 3 * u * k * k).addScaledVector(n3, k ** 3); nd.set(0, 0, 0).addScaledVector(t1.subVectors(nA, n0), u * u).addScaledVector(t2.subVectors(nB, nA), 2 * u * k).addScaledVector(t3.subVectors(n3, nB), k * k).normalize(); nx.set(1, 0, 0).addScaledVector(nd, -nd.x).normalize(); ny.crossVectors(nd, nx); b['n' + i].matrix.makeBasis(nx.multiplyScalar(r), ny.multiplyScalar(r), nd).setPosition(np); }
    for (const q of ['L', 'R']) { const s = q === 'R' ? 1 : -1, p = q === 'R' ? 'r' : 'l', f = b['foot' + q], c = a[p + 'c']; f.position.set(s * a[p + 'x'] * lerp(1, h.bw, 0.7), a[p + 'y'], a[p + 'z'] + a.hz); f.rotation.set(a[p + 'p'], -s * 0.14, 0); f.updateMatrix(); hb.set(0, 0.03, 0.005).applyMatrix4(f.matrix); ha.set(s * 0.125 * h.bw, -0.1, 0.03).applyMatrix4(T.matrix); const lk = lerp(1, h.leg, 0.85); ik(ha, hb, 0.24 * lk, 0.214 * lk, pole.set(s * 0.12, a.hy < 0.34 ? 0.6 : 0, 1), hk); place(b['thigh' + q], ha, hk, 0.222); place(b['shin' + q], hk, hb, 0.183); for (let i = 0; i < 4; i++) { const g = c * (i === 3 ? 0.7 : 0.75); b['a' + i + q].rotation.x = -g; b['b' + i + q].rotation.x = -g * 1.2; } }
    if (b.s0) { // шарф льотчика: що швидше летить, то рівніше лягає за вітром
      const w = cl(this.v.sp / 9 + 0.12); for (let q = 0; q < 2; q++) for (let i = 0; i < ROWS; i++) { const k = i / (ROWS - 1), len = 0.62 - q * 0.12; if (!i) np.set(0.05 - q * 0.1, 0.13, -0.3 * h.bl).applyMatrix4(T.matrix); b['s' + (q * ROWS + i)].matrix.makeTranslation(np.x + sin(t * 7 + i * 1.2 + q) * 0.05 * k * (0.4 + w) + (q ? -0.05 : 0.05) * k, np.y + lerp(-0.42, 0.03, w) * k * len * 1.3 + sin(k * PI) * 0.08 * (1 - w) + sin(t * 9 - i * 1.3 + q * 2) * 0.045 * k * w, np.z + 0.05 + lerp(0.62, 1.3, w) * len * k); }
    }
  }
  spot(name, id, out) { // точка шляху лівої руки в координатах моделі
    if (name === 'B') return out.set(-0.24, -0.2, -0.16).applyMatrix4(this.b.torso.matrix);
    const m = MAG[id], g = GRIP[id][1]; if (name === 'F') out.set(g[0] - 0.03, g[1], g[2]); else if (name === 'R') out.set(-0.05, 0.16, 0.06); else out.set(m[0], m[1] - (name === 'L' ? 0.24 : 0), m[2]);
    return out.applyMatrix4(this.gun.matrix).applyMatrix4(this.gunP.matrix);
  }
  // Смерть: тіло летить за інерцією, перекидається, губить пір'я і лишається лежати на спині лапами вгору.
  // v — швидкість у мить загибелі, push — поштовх від удару; рахує лише клієнт
  fall(b, dt, v, push, phys, fx, colors) {
    let d = this.fell; const v0 = this.v; v0.t += dt;
    if (!d) { this.sq = this.sqv = 0; this.stretch(); d = this.fell = { x: b.x, y: b.y, z: b.z, yaw: b.byaw, vx: v.x * 0.7 + push.x, vy: Math.max(-6, Math.min(8, v.y)) * 0.6 + push.y, vz: v.z * 0.7 + push.z, rx: 0, rz: 0, side: Math.random() < 0.5 ? -1 : 1, t: 0, drip: 0, down: false, rest: false }; this.rl = -1; this.rw = this.kick = this.swing = 0; this.gun.visible = this.clip.visible = this.flash.visible = false; this.ejected = false; }
    d.t += dt;
    if (!d.rest) {
      d.vy = Math.max(-24, d.vy - 22 * dt); const h = Math.hypot(d.vx, d.vz); if (h > 0.05 && phys.ray(d.x, d.y + 0.6, d.z, d.vx / h, 0, d.vz / h, h * dt + 0.45) < h * dt + 0.45) { d.vx *= -0.3; d.vz *= -0.3; }
      d.x += d.vx * dt; d.z += d.vz * dt; d.y += d.vy * dt; const fl = d.floor = phys.floor(d.x, d.y + 0.7 + Math.max(0, -d.vy * dt), d.z);
      if (d.y <= fl) { const hit = -d.vy; d.y = fl; if (hit > 3) { fx.feathers(d.x, fl + 0.4, d.z, Math.min(16, 4 + hit), colors, fl); d.vy = hit * 0.28; } else { d.vy = 0; } d.down = true; const fr = Math.exp(-(hit > 3 ? 30 : 7) * dt); d.vx *= fr; d.vz *= fr; if (d.vy === 0 && Math.hypot(d.vx, d.vz) < 0.15 && d.t > 1.2) d.rest = true; }
      if (!d.down && (d.drip -= dt) < 0) { d.drip = 0.06; fx.feathers(d.x, d.y + 0.6, d.z, 1.5, colors, fl); }
    }
    const goal = PI + PI * 2 * Math.round((d.rx - PI) / (PI * 2)), k = 1 - Math.exp(-9 * dt); if (d.down) { d.rx += (goal - d.rx) * k; d.rz += (d.side * 0.16 - d.rz) * k; } else { d.rx += 6.5 * dt; d.rz = Math.sin(d.t * 5) * 0.5 * d.side; }
    const c = Math.cos(d.rx), n = Math.sin(d.rx), lift = Math.max(...this.hull.map(([y, z]) => z * n - y * c)), back = 0.5 * n, gone = Math.max(0, Math.min(1, (d.t - 3.3) / 0.45));
    this.g.visible = gone < 1; this.g.scale.setScalar(Math.max(0.01, 1 - gone)); this.g.position.set(d.x - Math.sin(d.yaw) * back, d.y + lift * (1 - gone), d.z - Math.cos(d.yaw) * back); this.g.rotation.set(d.rx, d.yaw, d.rz);
    if (gone > 0 && !d.puff) { d.puff = true; fx.feathers(d.x, d.y + 0.5, d.z, 10, colors, d.floor); }
    // обм'якле тіло: крила розкинуті, шия звисає, лапи й руки посмикуються все слабше
    const tw = Math.exp(-1.6 * d.t), jerk = sin(v0.t * 26) * tw, a = this.a, q = 1 - Math.exp(-10 * dt), go = { hy: 0.42, hz: 0, tp: 0.05, tr: 0, ty: 0, hh: 0.03, hf: 0.25, hx: 0, hp: 0.35, hw: 0.3 * d.side, hr: 0.35 * d.side, lx: 0.13, ly: 0.02 + jerk * 0.09, lz: 0.08 + jerk * 0.1, lp: 0.5, lc: 0.95, rx: 0.14, ry: 0.05 - jerk * 0.08, rz: -0.06 - jerk * 0.1, rp: 0.2, rc: 0.95, wo: 1, w0: (d.down ? 0.12 : 0.5) + jerk * 0.6, w1: d.down ? 0.06 : 0.3, w2: d.down ? 0.02 : 0.35, ws: 0.15, wf: 0.1, tf: 0.8, tl: d.down ? 0.12 : 0 }; for (const p in go) a[p] = lerp(a[p], go[p], q); this.body();
    for (const s of [1, -1]) { const h = this.b[s > 0 ? 'openR' : 'openL']; h.position.set(s * 0.44, 0.02, -0.34).applyMatrix4(this.b.torso.matrix); h.position.y += 0.1 + jerk * 0.15 * s; h.quaternion.setFromEuler(EU.set(0.3, -s * 0.9, 0, 'YXZ')); this.arm(s, h); } this.hands(true, true); this.finish();
    this.sh.visible = this.g.visible && d.y - d.floor < 40; this.sh.position.set(d.x, (d.floor ?? d.y) + 0.05, d.z); this.sh.scale.setScalar((1 + Math.max(0, d.y - d.floor) * 0.035) * (1 - gone));
  }
  fire(w, silent) { this.kick = 1; this.lit = 1; this.hot = 1.4; this.blaze = LOOK[WEAPON_IDS[w]].flash * (silent ? 0.3 : 1); }
  muzzle(out) { const t = this.gun.geometry.tip ?? [0, 0, -0.5]; this.g.updateWorldMatrix(true, true); return out.set(t[0], t[1], t[2]).applyMatrix4(this.gun.matrixWorld); }
  add(scene) { this.g.userData.cast = this.sh.userData.blob = true; scene.add(this.g, this.sh); return this; }
  remove() { this.bodyM.skeleton.dispose(); this.g.removeFromParent(); this.sh.removeFromParent(); }
}

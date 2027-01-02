// Реалістичний голуб на позах гри. Модель: "Pigeon", kenchoo, CC-BY 4.0 (sketchfab.com/3d-models/pigeon-ddd5ef4a94eb4159937a9de25c45697c).
// Пози, приціл, перезаряджання й падіння рахує BirdView гри; тут вони переносяться на скелет моделі. Крила, ремені й бронежилет зроблено окремо.
import * as THREE from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { attribute, texture, uv, uniform, vec3, mix, luminance, normalView, positionView, positionViewDirection, smoothstep, float } from 'three/tsl';
import { BirdView as Base } from 'base:birds.js';
import { real } from './view.js';
import { skinned, makeSkeleton } from '../../../client/src/hero.js';
import { WEAPON_IDS, TEAMS } from '../../../shared/config.js';
export { SKIN, gun, ik, place } from 'base:birds.js';
import { scratched } from './wear.js';

const K = 1.75, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { sin, cos, PI, max, min, abs } = Math, lerp = (a, b, k) => a + (b - a) * k, cl = (v, a = 0, b = 1) => max(a, min(b, v));
const N = { root: 'ROOTSHJnt', c1: 'Chest_01_01', c2: 'Chest_01_02', c3: 'Chest_01_03', n1: 'Neck_01_01', n2: 'Neck_01_02', n3: 'Neck_01_03', tail: 'Tail_01_01', tail2: 'Tail_01_02', tail3: 'Tail_01_03' };
for (const s of ['l', 'r']) { const q = s === 'l' ? 'L' : 'R'; N['hip' + q] = s + '_Leg_Hip'; N['knee' + q] = s + '_Leg_Knee'; N['ank' + q] = s + '_Leg_Ankle'; for (let t = 1; t < 4; t++) for (let j = 1; j < 4; j++) N[`t${t}${j}${q}`] = `${s}_Toe_0${t}_0${j}`; }

// ---------- матеріал: окрас, команда, намальоване крило ховається, коли справжнє розправлене ----------
const TINT = [null, [0xffffff, 2.9, 0.95], [0xb8683a, 2.3, 0.9], [0x4b525e, 1.35, 0.85], [0xa38fbe, 2.3, 0.8], [0xd2b588, 2.5, 0.9]];
const recolor = (c, skin) => { if (!TINT[skin]) return c; const [h, k, m] = TINT[skin], t = new THREE.Color(h), hi = c.r.max(c.g).max(c.b), sat = hi.sub(c.r.min(c.g).min(c.b)).div(hi.max(0.01)), keep = smoothstep(0.45, 0.7, sat); return mix(c, vec3(t.r, t.g, t.b).mul(luminance(c)).mul(k), keep.oneMinus().mul(m)); };
// командний контур: зблизька ледь помітний (там видно ремінь кольору команди), удалині м'яко проступає
const rim = (m, u) => { m.emissiveNode = u.rgb.mul(normalView.dot(positionViewDirection).abs().oneMinus().clamp(0, 1).pow(3)).mul(u.w).mul(mix(float(0.1), 1, smoothstep(10, 38, positionView.length())).max(u.w.lessThan(0.2).select(1, 0))); };
const rimOf = (t) => { const c = t ? new THREE.Color(TEAMS[t].color) : new THREE.Color(0xfff2dd); return new THREE.Vector4(c.r, c.g, c.b, t ? 0.6 : 0.12); };

// ---------- крила: окремі пір'їни трьох рядів ----------
let atlas; const feathers = () => atlas ??= (() => {
  const c = document.createElement('canvas'), S = 256, H = 1024; c.width = S * 4; c.height = H; const g = c.getContext('2d'); let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const KIND = [[[0, '#8f8c8a'], [0.35, '#5b5a5c'], [1, '#26262a']], [[0, '#b9b2ac'], [0.62, '#a9a29d'], [0.68, '#1f2024'], [0.9, '#26272b'], [0.94, '#8d8884'], [1, '#77736f']], [[0, '#b4aca6'], [0.8, '#c6bdb5'], [1, '#d8cfc6']], [[0, '#b9b1aa'], [0.5, '#bdb4ac'], [0.56, '#222327'], [0.93, '#2a2b2f'], [1, '#a39c96']]];
  KIND.forEach((stops, k) => { const x0 = k * S, mid = x0 + S * (k === 0 ? 0.4 : 0.5), wide = (y) => S * 0.46 * min(1, 0.35 + y * 3) * Math.sqrt(max(0, 1 - ((max(0, y - 0.72)) / 0.28) ** 2.2)); g.save(); g.beginPath(); g.rect(x0, 0, S, H); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, H); for (const [p, col] of stops) gr.addColorStop(p, col); g.beginPath(); for (let i = 0; i <= 60; i++) { const y = i / 60; g.lineTo(min(x0 + S - 3, mid + wide(y) * (k ? 1 : 1.2)), y * H * 0.985); } for (let i = 60; i >= 0; i--) { const y = i / 60; g.lineTo(max(x0 + 3, mid - wide(y) * (k ? 1 : 0.78)), y * H * 0.985); } g.closePath(); g.fillStyle = gr; g.fill(); g.clip();
    for (let i = 0; i < 1500; i++) { const y = R() * H, s = R() < 0.5 ? -1 : 1, l = S * 0.7, d = R(); g.strokeStyle = d < 0.5 ? `rgba(0,0,0,${0.03 + R() * 0.09})` : `rgba(255,250,240,${0.02 + R() * 0.07})`; g.lineWidth = 1 + R() * 1.6; g.beginPath(); g.moveTo(mid, y); g.quadraticCurveTo(mid + s * l * 0.4, y + 40, mid + s * l, y + 150); g.stroke(); }
    g.strokeStyle = k === 0 ? '#14141680' : '#4a464380'; g.lineWidth = 7; g.beginPath(); g.moveTo(mid, 0); g.lineTo(mid, H * 0.96); g.stroke(); g.strokeStyle = '#d9d0c455'; g.lineWidth = 2; g.stroke(); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
const wings = new Map(); function wingGeo(bones, wing) {
  if (wings.has(wing)) return wings.get(wing); const P = [], U = [], S = [], I = [], L = [0.17, 0.29, 0.24].map((v) => v * wing);
  // пір'їна: корінь у координатах кістки, напрям у площині крила (0 — назад, 90° — назовні), довжина, ширина, вид, підйом
  const feather = (bone, s, x, z, ang, len, w, kind, y, droop = 0.04) => { const o = P.length / 3, dx = sin(ang) * s, dz = cos(ang), R = 5; for (let i = 0; i < R; i++) { const k = i / (R - 1); for (const c of [-1, 0, 1]) { P.push(s * x + dx * len * k + dz * s * c * w * 0.5, y - droop * len * k * k + (c ? -w * 0.07 : 0), z + dz * len * k - dx * s * c * w * 0.5); U.push((kind + 0.5 + c * 0.485) / 4, 1 - k * 0.985); S.push(bone, 0, 0, 0); } } for (let i = 0; i + 1 < R; i++) for (let c = 0; c < 2; c++) { const a = o + i * 3 + c, b = a + 3; s > 0 ? I.push(a, b, a + 1, a + 1, b, b + 1) : I.push(a, a + 1, b, a + 1, b + 1, b); } };
  for (const q of ['L', 'R']) { const s = q === 'R' ? 1 : -1, [w0, w1, w2] = ['w0', 'w1', 'w2'].map((n) => bones.indexOf(n + q));
    for (let i = 0; i < 10; i++) { const k = i / 9; feather(w2, s, L[2] * (0.02 + k * 0.98), 0.02 - k * 0.015, lerp(0.16, 1.32, k ** 1.15), lerp(0.47, 0.64, sin(min(1, k * 1.25) * PI / 2)) * wing * (k > 0.9 ? 0.93 : 1), 0.1, 0, -0.002 * i, 0.07); }
    for (let i = 0; i < 9; i++) { const k = i / 8; feather(w1, s, L[1] * k, 0.02, lerp(-0.06, 0.14, k), lerp(0.4, 0.46, k) * wing, 0.1, 1, 0.004 - 0.002 * i); }
    for (let i = 0; i < 5; i++) { const k = i / 4; feather(w0, s, L[0] * (k * 1.05 - 0.15), 0.03, lerp(-0.2, -0.06, k), lerp(0.3, 0.4, k), 0.11, 1, 0.012 - 0.002 * i); }
    // покривні: три ряди черепицею, від довгих до дрібних
    for (const [row, [len, w, kind, z, y]] of [[0.25, 0.085, 3, 0.01, 0.012], [0.16, 0.07, 2, -0.005, 0.021], [0.1, 0.055, 2, -0.02, 0.028]].entries()) { const put = (b, l, n, a0, a1, tl = 1) => { for (let i = 0; i < n; i++) { const k = (i + (row % 2) * 0.5) / n; feather(b, s, l * k, z, lerp(a0, a1, k), len * lerp(1, tl, k), w, b === w2 && row === 0 ? 0 : kind, y - 0.001 * i, 0.12); } }; put(w0, L[0], 4 + row, -0.12, -0.04); put(w1, L[1], 7 + row * 2, -0.04, 0.16); put(w2, L[2], 6 + row, 0.2, 1.05, 0.7); }
    // передній край крила: пласка трубка, щоб крило мало товщину
    for (const [b, l, r0, r1] of [[w0, L[0], 0.05, 0.042], [w1, L[1], 0.042, 0.028], [w2, L[2], 0.028, 0.008]]) { const o = P.length / 3; for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) { const k = i / 3, a = j / 6 * 2 * PI, r = lerp(r0, r1, k); P.push(s * (l * k * 1.03), sin(a) * r * 0.62 + 0.004, cos(a) * r * 1.25 - 0.012); U.push((2.2 + 0.6 * (j / 6)) / 4, 0.75 - k * 0.3); S.push(b, 0, 0, 0); } for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const a = o + i * 7 + j, c = a + 7; s > 0 ? I.push(a, a + 1, c, a + 1, c + 1, c) : I.push(a, c, a + 1, a + 1, c, c + 1); } } }
  const g = new THREE.BufferGeometry(), n = P.length / 3, W = new Float32Array(n * 4); for (let i = 0; i < n; i++) W[i * 4] = 1; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setIndex(I); g.computeVertexNormals(); wings.set(wing, g); return g;
}

// ---------- заготовка: поза спокою, ремені й бронежилет за контуром тіла ----------
let T0; function template() {
  if (T0) return T0; const s = clone(real.dove.scene), m = new THREE.AnimationMixer(s); m.clipAction(real.dove.animations[0]).play(); m.setTime(0); const D = new THREE.Group(); D.rotation.y = PI; D.scale.setScalar(K); D.add(s); D.updateMatrixWorld(true); let mesh; s.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  mesh.skeleton.update(); const P = mesh.geometry.attributes.position, pts = [], v = V(); mesh.updateMatrixWorld(true); const inv = mesh.bindMatrix; void inv; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld); pts.push(v.clone()); }
  const root = mesh.skeleton.bones.find((b) => b.name.includes(N.root)), RI = root.matrixWorld.clone().invert(), I = mesh.geometry.index.array;
  // контур перерізу тіла площиною z: найдальша точка в кожному напрямі
  const M = 28, ring = (z, off) => { const e = []; for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = pts[I[t + a]], B = pts[I[t + b]]; if ((A.z - z) * (B.z - z) < 0) { const k = (z - A.z) / (B.z - A.z); e.push([lerp(A.x, B.x, k), lerp(A.y, B.y, k)]); } } const body = e.filter(([, y]) => y > 0.3); let lo = 9, hi = -9; for (const [, y] of body) { lo = min(lo, y); hi = max(hi, y); } const cy = (lo + hi) / 2, r = new Array(M).fill(0); for (const [x, y] of body) { const a = Math.atan2(x, y - cy), j = ((Math.round(a / (2 * PI) * M) % M) + M) % M; r[j] = max(r[j], Math.hypot(x, y - cy)); } for (let q = 0; q < 3; q++) for (let j = 0; j < M; j++) if (!r[j]) r[j] = (r[(j + 1) % M] + r[(j + M - 1) % M]) / 2; const o = r.map((q, j) => (r[(j + 1) % M] + q * 2 + r[(j + M - 1) % M]) / 4 + off); return o.map((q, j) => V(sin(j / M * 2 * PI) * q, cy + cos(j / M * 2 * PI) * q, z)); };
  const shell = (rows) => { const p = [], u = [], ix = []; rows.forEach((r, i) => { for (let j = 0; j <= M; j++) { const q = r[j % M].clone().applyMatrix4(RI); p.push(q.x, q.y, q.z); u.push(j / M * 8, i / (rows.length - 1)); } }); for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const strap = (z, w) => shell([ring(z - w, 0.001), ring(z - w * 0.9, 0.014), ring(z + w * 0.9, 0.014), ring(z + w, 0.001)]);
  const straps = [strap(-0.075, 0.022), strap(0.085, 0.022)], vest0 = [-0.17, -0.165, -0.11, -0.04, 0.02, 0.07, 0.115, 0.12].map((z, i) => ring(z, i === 0 || i === 7 ? 0.004 : 0.032)); { const top = max(...ring(0.02, 0.032).map((p) => p.y)) + 0.015; for (const r of vest0) for (const p of r) p.y = min(p.y, top); } const vest = shell(vest0);
  const bones = mesh.skeleton.bones.map((b) => [b.name, b.quaternion.clone(), b.position.clone()]), W = {}; for (const k in N) { const b = mesh.skeleton.bones.find((q) => q.name.includes(N[k])); if (!b) throw Error('немає кістки ' + N[k]); W[k] = { q: b.getWorldQuaternion(new THREE.Quaternion()), p: b.getWorldPosition(V()) }; }
  return (T0 = { straps, vest, bones, W, rootFix: RI });
}
// зброя: вороний метал на тих самих моделях, темні кольори трохи підняті, щоб читалися деталі
let steelM; export const gunMat = () => steelM ??= (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0.55 }), c = attribute('color', 'vec4').rgb; const q = scratched(1.5), w = smoothstep(0.35, 0.9, q.s), b = smoothstep(0.62, 0.74, q.b); m.colorNode = c.pow(vec3(1.7)).mul(0.85).add(0.035).mul(q.g.mul(0.24).add(0.88)).add(w.mul(0.3)).add(b.mul(0.06)); m.roughnessNode = q.b.sub(0.5).mul(0.5).add(0.42).sub(w.mul(0.1)).clamp(0.18, 0.9); m.metalnessNode = w.max(b).mul(0.35).add(0.55); return m; })();
let HELM; const HATY = {}; const GUN = { pistol: 0.72, smg: 0.85 };
const cloth = (hex, r = 0.92, metal = 0) => new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: metal, side: THREE.DoubleSide });
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), ONE = V(1, 1, 1), H0 = V(0, 1.027, -0.344);

export class BirdView extends Base {
  constructor(skin, hat, hero = 0) {
    super(skin, hat, hero); const t = template(), h = this.h; this.hatId = hat; this.helm.material = HELM ??= new THREE.MeshStandardMaterial({ color: 0x4b5140, roughness: 0.6 }); this.in.remove(this.bodyM, this.foldM, this.openM, this.vest, this.clip); this.onBody.remove(this.vest);
    const s = clone(real.dove.scene); this.D = new THREE.Group(); this.D.rotation.y = PI; this.D.scale.set(K * lerp(1, h.bw, 0.45), K, K * lerp(1, h.bl, 0.5)); this.D.add(s); s.traverse((o) => { if (o.isSkinnedMesh) this.skin = o; });
    this.open = uniform(0); this.rim = uniform(rimOf(0)); const map = this.skin.material.map, m = new THREE.MeshStandardNodeMaterial({ roughness: 0.72 }), at = uv(), c = texture(map).rgb, zone = (x0, x1, y0, y1) => smoothstep(x0 - 0.02, x0 + 0.02, at.x).mul(smoothstep(x1 + 0.02, x1 - 0.02, at.x)).mul(smoothstep(y0 - 0.02, y0 + 0.02, at.y)).mul(smoothstep(y1 + 0.02, y1 - 0.02, at.y));
    const side = max3(zone(0.23, 0.63, 0.13, 0.45), zone(0.08, 0.33, 0.33, 0.54)), plain = texture(map, at.mul(0.09).fract().mul(0.05).add(uv().mul(3).fract().mul(0.045)).add(vec3(0.6, 0.12, 0).xy)).rgb; m.colorNode = recolor(mix(c, plain, side.mul(this.open)), skin); rim(m, this.rim);
    const mesh = (this.dove = new THREE.SkinnedMesh(this.skin.geometry, m)); mesh.bindMode = THREE.DetachedBindMode; mesh.bind(this.skin.skeleton, new THREE.Matrix4()); mesh.boundingSphere = new THREE.Sphere(V(0, 0.6, 0), 1.9); this.d = {}; const B = this.skin.skeleton.bones; for (const k in N) this.d[k] = B.find((b) => b.name.includes(N[k])); this.rest = t.bones;
    const names = Object.entries(this.b).filter(([, o]) => o.isBone), order = this.b.all.map((o) => names.find(([, q]) => q === o)[0]), wm = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.5 }), wt = texture(feathers()); wm.colorNode = recolor(wt.rgb, skin); wm.opacityNode = wt.a; rim(wm, this.rim); this.wing = skinned(wingGeo(order, h.wing), wm, makeSkeleton(this.b)); this.wing.boundingSphere = mesh.boundingSphere;
    this.gear = new THREE.Group(); this.gear.matrixAutoUpdate = false; this.band = cloth(0x3b3a30); const steel = cloth(0x4a4e52, 0.42, 0.85); for (const g of t.straps) this.gear.add(new THREE.Mesh(g, this.band)); this.carrier = new THREE.Mesh(t.vest, cloth(0x4b5140)); this.gear.add(this.carrier);
    this.gun.material = gunMat(); this.mount = new THREE.Group(); const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.2), steel), post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.09, 10).translate(0, 0.045, 0), steel), ball = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8).translate(0, 0.09, 0), steel); this.mount.add(plate, post, ball); this.in.add(mesh, this.wing, this.gear, this.mount);
  }
  setTeam(t) { if (t === (this.team ?? 0)) return; this.team = t; this.rim.value.copy(rimOf(t)); this.band.color.set(t ? TEAMS[t].color : 0x3b3a30); }
  hold() {} arm() {} hands() {}
  // повернути кістку на dq, заданий в осях голуба
  spin(b, dq) { b.parent.getWorldQuaternion(q2); b.quaternion.premultiply(q3.copy(q2).invert().multiply(dq).multiply(q2)); }
  face(b, q) { b.parent.getWorldQuaternion(q2); b.quaternion.copy(q2.invert().multiply(q)); }
  body() {
    super.body(); const a = this.a, d = this.d, R = T0.W, h = this.h, bones = this.skin.skeleton.bones; this.open.value = cl(a.wo * 1.6 - 0.1);
    for (let i = 0; i < bones.length; i++) { bones[i].quaternion.copy(this.rest[i][1]); bones[i].position.copy(this.rest[i][2]); }
    // тулуб
    e1.set(a.tp - 0.62, a.ty, a.tr); q1.setFromEuler(e1); v1.set(0, 0.06, -0.022).applyQuaternion(q1); v1.y += a.hy + 0.45 * (1 - h.leg) * 0.35; v1.z += a.hz; this.D.updateMatrixWorld(true); this.face(d.root, q3.copy(q1).multiply(R.root.q)); d.root.position.copy(d.root.parent.worldToLocal(v1)); d.root.updateWorldMatrix(false, true);
    // хвіст
    q1.setFromAxisAngle(v2.set(1, 0, 0).applyQuaternion(q1), -(a.tl - 0.1) * 0.8); this.spin(d.tail, q1); d.tail2.scale.x = 1 + a.tf * 1.1; d.tail.updateWorldMatrix(false, true);
    // шия тягнеться до точки, де гра тримає голову
    const H = this.b.head, goal = v5.set(H.position.x, H.position.y + R.n3.p.y - H0.y, H.position.z + R.n3.p.z - H0.z); for (let n = 0; n < 4; n++) for (const k of ['n2', 'n1', 'c3', 'c2']) { const b = d[k]; b.getWorldPosition(v1); d.n3.getWorldPosition(v2).sub(v1).normalize(); v3.copy(goal).sub(v1).normalize(); q1.setFromUnitVectors(v2, v3); const w = 2 * Math.acos(min(1, abs(q1.w))), cap = k === 'c2' ? 0.12 : 0.4; if (w > cap) q1.slerp(q2.identity(), 1 - cap / w); this.spin(b, q1); b.updateWorldMatrix(false, true); }
    q1.setFromAxisAngle(v1.set(0, 1, 0), a.hw * 0.25); for (const k of ['n1', 'n2']) { this.spin(d[k], q1); d[k].updateWorldMatrix(false, true); } e1.set(a.hp, a.hw, a.hr); q1.setFromEuler(e1); this.face(d.n3, q3.copy(q1).multiply(R.n3.q)); d.n3.scale.setScalar(lerp(1, h.hs, 0.35)); d.n3.updateWorldMatrix(false, true);
    d.n3.getWorldPosition(this.headAt ??= V()); (this.headQ ??= new THREE.Quaternion()).copy(q1);
    // лапи: коротка пряма задача на дві кістки, коліно назад; якщо крок довший за ногу, вона трохи розтягується
    for (const q of ['L', 'R']) {
      const s = q === 'R' ? 1 : -1, p = q === 'R' ? 'r' : 'l', hip = d['hip' + q], knee = d['knee' + q], ank = d['ank' + q]; hip.getWorldPosition(v1); const l1 = R['hip' + q].p.distanceTo(R['knee' + q].p), l2 = R['knee' + q].p.distanceTo(R['ank' + q].p), rest = R['ank' + q].p;
      v2.set(s * max(0.02, a[p + 'x'] * 0.72 * lerp(1, h.bw, 0.5)), a[p + 'y'] + rest.y, a[p + 'z'] + a.hz + 0.02); v3.subVectors(v2, v1); let L = v3.length(); const k = cl(L / (l1 + l2) / 0.985, 1, 1.5); L = min(L, (l1 + l2) * k * 0.985); L = max(L, abs(l1 - l2) * 1.05 + 0.01); v3.normalize(); if (k > 1) { knee.position.multiplyScalar(k); ank.position.multiplyScalar(k); hip.updateWorldMatrix(false, true); }
      const u = l1 * k, f = l2 * k, x = (u * u - f * f + L * L) / (2 * L), y = Math.sqrt(max(0, u * u - x * x)); v4.set(0, 0.15, 1).addScaledVector(v3, -v4.dot(v3)).normalize(); v4.multiplyScalar(y).addScaledVector(v3, x).normalize(); // напрям стегна
      knee.getWorldPosition(v5).sub(v1).normalize(); this.spin(hip, q1.setFromUnitVectors(v5, v4)); hip.updateWorldMatrix(false, true); knee.getWorldPosition(v4); ank.getWorldPosition(v5).sub(v4).normalize(); v1.addScaledVector(v3, L).sub(v4).normalize(); this.spin(knee, q1.setFromUnitVectors(v5, v1)); knee.updateWorldMatrix(false, true);
      e1.set(a[p + 'p'], -s * 0.1, 0); q1.setFromEuler(e1); this.face(ank, q3.copy(q1).multiply(R['ank' + q].q)); const c = a[p + 'c']; if (c > 0.02) { ank.updateWorldMatrix(false, true); for (let t = 1; t < 4; t++) for (let j = 1; j < 3; j++) { const b = d[`t${t}${j}${q}`]; q1.setFromAxisAngle(v1.set(1, 0, 0).applyQuaternion(ank.getWorldQuaternion(q3).multiply(q2.copy(R['ank' + q].q).invert())), -c * 0.65); this.spin(b, q1); b.updateWorldMatrix(false, true); } } else ank.updateWorldMatrix(false, true);
    }
    // спорядження тримається тулуба; зброя стоїть на шарнірі праворуч, а в польоті посередині спини
    this.gear.matrix.copy(d.root.matrixWorld); this.gear.matrixWorldNeedsUpdate = true; this.carrier.visible = this.vest.visible; const T = this.b.torso.matrix, o = this.open.value; v1.set(lerp(0.17 * lerp(1, h.bw, 0.45), 0, o), lerp(0.17, 0.235, o), lerp(-0.1, -0.1, o)).applyMatrix4(T); this.mount.position.copy(v1); this.mount.quaternion.setFromRotationMatrix(T); q1.setFromAxisAngle(v2.set(0, 0, 1), lerp(-0.75, 0, o)); this.mount.quaternion.multiply(q1);
    v2.set(0, 0.09, 0).applyQuaternion(this.mount.quaternion).add(v1); const id = WEAPON_IDS.at(+this.key.split('.')[0]); this.mount.visible = this.gun.visible && id !== 'beak'; if (id !== 'beak') { this.gunP.rotation.x -= a.low * 0.8 * (this.name === 'cover' ? 0.2 : 1); this.gunP.position.copy(v2); this.gunP.position.y += 0.012; } this.gunP.scale.setScalar((GUN[id] ?? 0.9) / h.size);
  }
  finish() { super.finish(); const s = 0.8; this.onHead.matrix.compose(v1.set(0, HATY[this.hatId] ?? -0.035, -0.045).applyQuaternion(this.headQ).add(this.headAt), this.headQ, v2.setScalar(s * lerp(1, this.h.hs, 0.35))); this.onHead.matrixWorldNeedsUpdate = true; this.wing.visible = this.openM.visible; }
  remove() { super.remove(); this.skin.skeleton.dispose(); this.wing.skeleton.dispose(); }
}
function max3(a, b) { return a.max(b); }

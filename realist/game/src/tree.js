// Дерева: липа, береза, дуб і осінній клен. Кістяк росте від стовбура до кожного пучка листя, товщина гілки — за тим, скільки пучків вона несе.
// Стовбур стоїть там само, де в грі, тож укриття чесні. Форм по дві на породу, решту різноманіття дають поворот, розмір і відтінок.
import * as THREE from 'three/webgpu';
import { rng } from '../../../shared/world.js';
import { matte } from './grass.js';
import { U, swayBy } from './weather.js';
import { attribute, cameraPosition, cameraViewMatrix, cross, dFdx, dFdy, float, length, mix, normalLocal, normalize, positionLocal, positionWorld, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
const { max, min, sin: Sin, cos: Cos, hypot, sqrt, PI } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// атлас 2×2 гілочок: липа, клен, дуб, береза. r — яскравість, g — де деревина
function sprigs() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S * 2; const g = c.getContext('2d'), R = rng(5171); g.lineCap = g.lineJoin = 'round';
  // обрис половини листка: [уздовж, убік]; друга половина — дзеркальна й світліша
  const SHAPE = [
    [[0, 0], [-0.1, 0.2], [0.02, 0.38], [0.25, 0.43], [0.5, 0.34], [0.78, 0.15], [1, 0]],
    [[0, 0], [-0.08, 0.2], [0.02, 0.46], [0.16, 0.36], [0.22, 0.6], [0.36, 0.5], [0.5, 0.58], [0.5, 0.34], [0.46, 0.17], [0.64, 0.26], [0.72, 0.16], [0.84, 0.13], [1, 0]],
    [[0, 0], [0.12, 0.08], [0.2, 0.2], [0.27, 0.19], [0.3, 0.1], [0.38, 0.14], [0.47, 0.28], [0.55, 0.26], [0.56, 0.13], [0.66, 0.16], [0.75, 0.27], [0.84, 0.23], [0.86, 0.13], [0.95, 0.12], [1, 0]],
    [[0, 0], [0.1, 0.17], [0.24, 0.31], [0.4, 0.33], [0.56, 0.24], [0.72, 0.13], [0.86, 0.06], [1, 0]]];
  const RIBS = [[0.18, 0.28, 0.36], [0.42, 0.52, 0.5], [0.3, 0.2, 0.22], [0.2, 0.26, 0.28]];
  const leaf = (k, x, y, a, L, l) => {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(L, L * (0.72 + R() * 0.28)); const P = SHAPE[k], round = k !== 1;
    for (const s of [-1, 1]) { g.fillStyle = `rgb(${min(255, l * (s < 0 ? 0.84 : 1.08)) | 0},0,0)`; g.beginPath(); g.moveTo(0, 0); if (round) { for (let i = 1; i < P.length - 1; i++) { const [u, v] = P[i], [w, q] = P[i + 1]; g.quadraticCurveTo(u, v * s, (u + w) / 2, (v + q) / 2 * s); } g.lineTo(1, 0); } else for (const [u, v] of P) g.lineTo(u, v * s); g.closePath(); g.fill(); }
    g.strokeStyle = `rgb(${min(255, l * 1.32) | 0},0,0)`; g.lineWidth = 0.022; g.beginPath(); g.moveTo(-0.16, 0); g.lineTo(0.93, 0); const [u, v] = RIBS[k]; for (const s of [-1, 1]) for (const o of k === 1 ? [0, 0] : [0.12, 0.36, 0.58]) { g.moveTo(o, 0); g.lineTo(o + u, v * s * (k === 1 ? 1 : 1 - o) * 0.8); } g.stroke(); g.restore();
  };
  const cell = (k, n, reach, gap, L) => {
    g.save(); g.beginPath(); g.rect(k % 2 * S, (k >> 1) * S, S, S); g.clip(); g.translate((k % 2 + 0.5) * S, ((k >> 1) + 0.5) * S);
    for (const [cnt, far, dim] of [[n, reach, 0.72], [n - 1, reach * 0.66, 1]]) for (let b = 0; b < cnt; b++) { let q = b / cnt * 6.28 + R() * 0.7, x = 0, y = 0; const cv = (R() - 0.5) * 0.9, at = []; g.strokeStyle = 'rgb(58,255,0)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); for (let d = 0; d < far; d += gap) { q += cv * gap / far; x += Cos(q) * gap; y += Sin(q) * gap; g.lineTo(x, y); at.push([x, y, q, d / far]); } g.stroke(); at.forEach(([X, Y, A, t], i) => { for (const s of i % 2 ? [1, -1] : [-1, 1]) leaf(k, X, Y, A + s * (0.75 + R() * 0.55), L * (0.72 + R() * 0.4), (62 + t * 60 + R() * R() * 95) * dim); }); leaf(k, x, y, q, L * 0.95, 185 * dim); }
    g.restore();
  };
  cell(0, 7, 186, 38, 64); cell(1, 6, 158, 42, 76); cell(2, 7, 196, 36, 76); cell(3, 9, 214, 27, 42);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
export function treeMat(ao, TINT) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, roughness: 0.62 }), tint = attribute('color', 'vec4').mul(TINT), q = texture(sprigs(), uv()), a = q.a.max(0.05), v = positionWorld.sub(cameraPosition), d = length(v), face = v.div(d).dot(normalize(cross(dFdx(positionWorld), dFdy(positionWorld)))).abs();
  const c = mix(tint.rgb.mul(q.r.div(a)).mul(2.3), vec3(0.045, 0.04, 0.018), q.g.div(a).clamp(0, 1)).mul(ao.mul(0.25).add(0.75)); m.colorNode = c.mul(mix(float(1), float(0.78), U.wet)); m.roughnessNode = mix(float(0.62), float(0.32), U.wet);
  // листок просто перед оком не затуляє бій; далеке проріджене здрібненням листя повертаємо
  m.opacityNode = q.a.mul(smoothstep(20, 90, d).mul(0.5).add(1)).mul(smoothstep(0.7, 1.7, d)).mul(smoothstep(0.06, 0.3, face)); // картка руба не стирчить смужкою
  m.positionNode = swayBy(positionLocal, tint.a.mul(0.1)); m.normalNode = normalize(cameraViewMatrix.mul(vec4(varying(normalLocal), 0)).xyz);
  // проти сонця листя світиться наскрізь
  m.emissiveNode = c.mul(U.sun).mul(v.div(d).dot(U.toSun).max(0).pow(3).mul(0.075).add(0.02)); return matte(m);
}

// клітинка атласу, колір, [центр крони y, півосі], верх стовбура, його радіус, пучків, карток у пучку, картка, кора, поникання
const KIND = {
  linden: { cell: 0, col: [0.085, 0.13, 0.03], y: 7, r: [4.3, 3.7, 4.1], top: 8.2, w: 0.46, n: 54, k: 24, s: 0.58, bark: [0.95, 0.9, 0.82], droop: 0 },
  birch: { cell: 3, col: [0.115, 0.155, 0.035], y: 6.9, r: [2.9, 4, 2.9], top: 10, w: 0.3, n: 50, k: 22, s: 0.54, bark: [5.6, 5.7, 5.9], droop: 0.55 },
  oak: { cell: 2, col: [0.06, 0.1, 0.026], y: 7.7, r: [4.4, 3.8, 5.6], top: 6.4, w: 0.55, n: 66, k: 24, s: 0.6, bark: [0.72, 0.68, 0.62], droop: 0 },
  maple: { cell: 1, col: [0.25, 0.17, 0.03], y: 6.9, r: [4.1, 3, 3.5], top: 6.05, w: 0.42, n: 48, k: 21, s: 0.6, bark: [1.05, 0.98, 0.9], droop: 0, nest: true },
};
const pack = (n, T, k) => { const o = new T(n.length); for (let i = 0; i < n.length; i++) o[i] = max(-k, min(k, n[i] * k)); return o; };
const geo = (b, TINT, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(pack(b.N, Int16Array, 32767), 4, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2)); g.setAttribute('color', new THREE.BufferAttribute(pack(b.C.map((v) => v / TINT), Uint16Array, 65535), 4, true)); g.setIndex(idx ?? b.I); return g; };
const buf = () => ({ P: [], N: [], U: [], C: [], I: [] });

function grow(K, seed, TINT, fine) {
  const R = rng(seed), C = V(0, K.y, 0), E = V(...K.r), p1 = R() * 6, p2 = R() * 6, nodes = [], put = (p, up) => { nodes.push({ p, up, n: 0, kids: [] }); if (up >= 0) nodes[up].kids.push(nodes.length - 1); return nodes.length - 1; };
  // стовбур: легкий вигин, у клена верхівка під гніздом стоїть рівно
  const S = 7, bend = K.nest ? 0.12 : 0.34; let last = -1; for (let i = 0; i <= S; i++) { const t = i / S, f = K.nest ? Sin(t * PI) : t; last = put(V(Sin(p1) * bend * f + Sin(t * 5 + p2) * 0.07 * f, t * K.top, Cos(p1) * bend * f), last); }
  // пучки листя: рівномірно по кроні, обрис горбистий
  const tips = []; for (let i = 0; i < K.n; i++) { const y = 1 - 2 * (i + 0.5) / K.n, q = sqrt(1 - y * y), a = i * 2.39996 + R() * 0.6, d = V(Cos(a) * q, y, Sin(a) * q), lump = 0.9 + 0.2 * Sin(d.x * 3.3 + p1) * Sin(d.z * 3.7 + p2) + 0.1 * Sin(d.y * 7 + p2), r = lump * (i % 4 === 0 ? 0.4 + R() * 0.18 : 0.7 + R() * 0.24), p = V(d.x * E.x * r, d.y * E.y * r, d.z * E.z * r).add(C); if (p.y < 3.9) p.y = 3.9 + R() * 0.5; if (K.nest && hypot(p.x, p.z) < 2.3 && p.y > 5) continue; tips.push(p); }
  tips.sort((a, b) => hypot(a.x, a.y - K.top * 0.6, a.z) - hypot(b.x, b.y - K.top * 0.6, b.z));
  const ends = tips.map((p) => { // до найближчого вузла, але так, щоб гілка йшла вгору й назовні
    let best = 0, bd = 1e9; for (let i = 2; i < nodes.length; i++) { const q = nodes[i].p, h = hypot(p.x - q.x, p.z - q.z), dy = p.y - q.y, back = hypot(q.x, q.z) - hypot(p.x, p.z), c = hypot(h, dy) + max(0, h * (K.droop ? 0.25 : 0.45) - dy) * 1.5 + max(0, back) * 2; if (q.y > 2.5 && c < bd) { bd = c; best = i; } }
    const q = nodes[best].p, L = p.distanceTo(q), arc = (t, k) => q.clone().lerp(p, t).add(V((R() - 0.5) * 0.09 * L, L * k, (R() - 0.5) * 0.09 * L)), a = put(arc(0.36, K.droop ? 0.16 : -0.07), best), b = put(arc(0.7, K.droop ? 0.14 : -0.04), a); return put(p.clone(), b);
  });
  for (const e of ends) for (let i = e; i >= 0; i = nodes[i].up) nodes[i].n++; const rad = (i) => { const q = nodes[i], base = K.w / sqrt(nodes[0].n); return i <= S ? max(base * sqrt(max(1, q.n)), K.w * (1 - q.p.y / K.top * 0.62)) : max(0.018, base * sqrt(q.n) * (q.kids.length ? 0.9 : 0.3)); };
  // ---------- деревина ----------
  const W = buf(), tube = (a, b, ra, rb, n, v0, flare) => {
    const d = b.clone().sub(a), L = d.length(); d.divideScalar(L); const x = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), y = d.clone().cross(x), o = W.P.length / 3, birch = K.cell === 3 && ra > 0.05, tone = K.cell === 3 && !birch ? 0.25 : 1, wrap = max(1, Math.round(ra * 6.28 / 0.9));
    for (const [p, r, v, f] of [[a, ra, v0, flare], [b, rb, v0 + L / 2.2, 0]]) for (let i = 0; i <= n; i++) { const t = i / n * 2 * PI, k = r * (1 + f * (0.34 + 0.3 * Cos(t * 5 + p1))), cx = Cos(t), sy = Sin(t); W.P.push(p.x + (x.x * cx + y.x * sy) * k, p.y + (x.y * cx + y.y * sy) * k, p.z + (x.z * cx + y.z * sy) * k); W.N.push(x.x * cx + y.x * sy, x.y * cx + y.y * sy, x.z * cx + y.z * sy, 0); if (birch) W.U.push(v * 1.4, i / n * wrap); else W.U.push(i / n * wrap, v); const l = (0.8 + 0.2 * min(1, p.y / 1.5)) * tone; W.C.push(K.bark[0] * l, K.bark[1] * l, K.bark[2] * l, 1); }
    for (let i = 0; i < n; i++) { const q = o + i, w = o + n + 1 + i; W.I.push(q, q + 1, w + 1, q, w + 1, w); }
  };
  const foot = nodes[0].p, r0 = rad(0); tube(foot.clone().setY(-0.15), V(nodes[1].p.x * 0.35, 0.38, nodes[1].p.z * 0.35), r0 * 1.12, r0 * 1.02, fine ? 15 : 7, 0, 0.75); nodes[0].p = V(nodes[1].p.x * 0.35, 0.34, nodes[1].p.z * 0.35);
  for (let i = 1; i < nodes.length; i++) { const q = nodes[i], u = nodes[q.up], ra = q.up > S || i <= S ? rad(q.up) : min(rad(q.up) * 0.8, rad(i) * 1.5), rb = rad(i); if (!fine && rb < 0.045) continue; tube(u.p, q.p, ra, rb, ra > 0.25 ? (fine ? 12 : 6) : ra > 0.09 ? (fine ? 7 : 4) : fine ? 4 : 3, u.p.y * 0.7, 0); }
  // ---------- листя ----------
  const L = buf(), far = buf(), cu = (K.cell % 2) / 2, cv = K.cell < 2 ? 0.5 : 0, up = V(0, 1, 0), X = V(), Y = V(), N = V(), D = V(), P = V();
  const card = (b, p, dir, s, l, flex, turn) => { X.crossVectors(up, dir); if (X.lengthSq() < 1e-4) X.set(1, 0, 0); X.normalize(); Y.crossVectors(dir, X); const ca = Cos(turn), sa = Sin(turn), o = b.P.length / 3, warm = 0.92 + R() * 0.18; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const a = (u * 2 - 1) * s, e = (v * 2 - 1) * s, x = a * ca - e * sa, y = a * sa + e * ca; b.P.push(p.x + X.x * x + Y.x * y, p.y + X.y * x + Y.y * y, p.z + X.z * x + Y.z * y); b.N.push(N.x, N.y, N.z, 0); b.U.push(cu + (u * 0.98 + 0.01) / 2, cv + (v * 0.98 + 0.01) / 2); b.C.push(K.col[0] * l * warm, K.col[1] * l, K.col[2] * l, flex); } b.I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  ends.forEach((e, j) => {
    const c = nodes[e].p, size = (0.72 + R() * 0.42) * (K.cell === 3 ? 0.85 : 1), tone = 0.86 + R() * 0.28, n = K.k; for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, q = sqrt(1 - y * y), a = i * 2.39996 + j; D.set(Cos(a) * q, y, Sin(a) * q); P.copy(D).multiplyScalar(size * (0.55 + R() * 0.45)); P.y = P.y * 0.72 - K.droop * (1 - y) * R() * 1.1; P.add(c); if (K.nest && hypot(P.x, P.z) < 2 && P.y > 5.1) continue;
      // світліше назовні й зверху, темно всередині крони
      N.set(P.x / E.x, (P.y - C.y) / E.y, P.z / E.z); const out = min(1.15, N.length()), l = tone * (0.3 + 0.62 * out * out) * (0.86 + 0.2 * D.y + 0.16 * max(-1, N.y)) * (0.86 + R() * 0.28); N.normalize().multiplyScalar(0.8).add(D).add(V(0, 0.45, 0)).normalize(); const dir = V(D.x + (R() - 0.5) * 1.1, D.y * 0.7 + (R() - 0.5) * 1.1 + 0.1, D.z + (R() - 0.5) * 1.1).normalize(), t = R() * 6.28, s = K.s * (0.78 + R() * 0.4), flex = 0.5 + 0.5 * min(1, out); card(L, P, dir, s, l, flex, t); if (i % 3 === 0) card(far, P, dir, s * 1.62, l, flex, t);
    }
  });
  return { wood: geo(W, TINT), leaf: geo(L, TINT), far: geo(far, TINT) };
}

// відтінки: множник кольору порід; клен — від жовтого до червоного
const HUE = { linden: [[1, 1, 1], [1.12, 1.05, 0.9], [0.86, 0.95, 1]], birch: [[1, 1, 1], [1.35, 1.1, 0.8], [0.9, 1, 1]], oak: [[1, 1, 1], [1.2, 1.02, 0.85], [0.85, 0.95, 1]], maple: [[1, 1, 1], [1.12, 0.62, 0.5], [1.05, 0.34, 0.5], [0.85, 1.08, 1]] };
const shapes = new Map();
export class Trees {
  constructor(to, list, M, TINT, Q) {
    this.Q = Q; this.L = []; const by = new Map(), fine = !!Q.shadow, qt = new THREE.Quaternion(), yy = V(0, 1, 0);
    for (const o of list) { const R = rng((o.x * 131 + o.z * 977 + 9e6) >>> 0), name = o.m === 'tree3' ? 'maple' : o.m === 'tree4' ? 'oak' : R() < 0.5 ? 'birch' : 'linden', key = name + (R() * 2 | 0), s = o.s ?? 1, h = HUE[name], c = h[R() * h.length | 0], l = 0.9 + R() * 0.2, k = name === 'maple' ? 1 : 0.92 + R() * 0.14; if (!by.has(key)) by.set(key, []); by.get(key).push({ x: o.x, z: o.z, m: new THREE.Matrix4().compose(V(o.x, o.y, o.z), qt.setFromAxisAngle(yy, o.ry + R() * 6.28), V(s, s * k, s)), c: new THREE.Color(c[0] * l, c[1] * l, c[2] * l) }); }
    for (const [key, all] of by) { const id = key + fine; let g = shapes.get(id); if (!g) shapes.set(id, (g = grow(KIND[key.slice(0, -1)], 1000 + key.charCodeAt(0) * 7 + key.charCodeAt(1) + +key.at(-1) * 313, TINT, fine))); const mk = (geo, mat, hue) => { const i = new THREE.InstancedMesh(geo.clone(), mat, all.length); i.frustumCulled = false; i.castShadow = i.receiveShadow = fine; i.name = 'tree'; if (hue) i.setColorAt(0, all[0].c); to.add(i); return i; }; this.L.push({ all, wood: mk(g.wood, M.bark), leaf: fine ? mk(g.leaf, M.tree, true) : null, far: mk(g.far, M.tree, true) }); }
    this.whole();
  }
  fill(i, l, hue) { l.forEach((t, j) => { i.setMatrixAt(j, t.m); if (hue) i.setColorAt(j, t.c); }); i.count = l.length; i.visible = l.length > 0; i.instanceMatrix.needsUpdate = true; if (hue) i.instanceColor.needsUpdate = true; }
  // кадр для карти тіней: усі дерева, докладні
  whole() { this.eye = null; for (const k of this.L) { this.fill(k.wood, k.all); this.fill(k.leaf ?? k.far, k.all, true); if (k.leaf) this.fill(k.far, [], true); } }
  update(eye) {
    if (this.eye && this.eye.distanceToSquared(eye) < 9) return; (this.eye ??= V()).copy(eye); const reach = this.Q.far + 8, near = this.Q.shadow > 1024 ? 62 : 42; for (const k of this.L) { const a = [], b = [], w = []; for (const t of k.all) { const d = hypot(t.x - eye.x, t.z - eye.z, max(0, eye.y - 11)); if (d > reach) continue; w.push(t); (k.leaf && d < near ? a : b).push(t); } this.fill(k.wood, w); if (k.leaf) this.fill(k.leaf, a, true); this.fill(k.far, b, true); }
  }
}

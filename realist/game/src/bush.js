// Кущі: чотири види з власним листям, гілками всередині й нерівним обрисом, у вазонах із землею. Габарити — як у гри, тож укриття чесні.
import * as THREE from 'three/webgpu';
import { rng } from '../../../shared/world.js';
import { matte } from './grass.js';
import { U, swayBy } from './weather.js';
import { attribute, cameraViewMatrix, float, floor, fract, mix, normalLocal, normalize, positionLocal, texture, uv, varying, vec3, vec4 } from 'three/tsl';
const { max, min, sin: Sin, cos: Cos, hypot, sqrt, PI } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// атлас 2×2. r — яскравість листка, g — яскравість квітки чи ягоди, b — де саме квітка
function sprigs() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S * 2; const g = c.getContext('2d'), R = rng(3107); g.lineCap = 'round';
  const leaf = (x, y, a, L, w, l, rib = 0.3) => { g.save(); g.translate(x, y); g.rotate(a); const v = (k) => `rgb(${min(255, l * k) | 0},0,0)`; g.fillStyle = v(0.86); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, -w, L * 0.75, -w * 0.9, L, 0); g.lineTo(0, 0); g.fill(); g.fillStyle = v(1.1); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, w, L * 0.75, w * 0.9, L, 0); g.lineTo(0, 0); g.fill(); g.strokeStyle = v(1 + rib); g.lineWidth = max(1, w * 0.09); g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.94, 0); g.stroke(); g.restore(); };
  const cell = (i, j, fn) => { g.save(); g.beginPath(); g.rect(i * S, j * S, S, S); g.clip(); g.translate((i + 0.5) * S, (j + 0.5) * S); fn(); g.restore(); };
  const sprig = (n, reach, gap, L, w) => { for (let b = 0; b < n; b++) { const a = b / n * 6.28 + R() * 0.6, far = reach * (0.72 + R() * 0.28), cv = (R() - 0.5) * 0.7; g.strokeStyle = 'rgb(52,0,0)'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); let x = 0, y = 0, q = a; const at = []; for (let d = 0; d < far; d += gap) { q += cv * gap / far; x += Cos(q) * gap; y += Sin(q) * gap; g.lineTo(x, y); at.push([x, y, q, d / far]); } g.stroke(); for (const [X, Y, A, k] of at) for (const s of [-1, 1]) leaf(X, Y, A + s * (0.55 + R() * 0.5), L * (0.75 + R() * 0.45) * (1.1 - k * 0.3), w * (0.8 + R() * 0.3), 34 + k * 70 + R() * R() * 120); leaf(x, y, q, L, w, 190); } };
  const bloom = (x, y, r, n) => { for (let i = 0; i < n; i++) { const a = R() * 6.28, d = r * sqrt(R()), X = x + Cos(a) * d, Y = y + Sin(a) * d, l = 150 + R() * 105 - d / r * 45 | 0; for (let k = 0; k < 5; k++) { const e = a + k * 1.257; g.fillStyle = `rgb(0,${l},255)`; g.beginPath(); g.ellipse(X + Cos(e) * 6.5, Y + Sin(e) * 6.5, 7, 5, e, 0, 7); g.fill(); } g.fillStyle = 'rgb(0,90,255)'; g.beginPath(); g.arc(X, Y, 2.6, 0, 7); g.fill(); } };
  cell(0, 0, () => { sprig(13, 232, 21, 42, 15); sprig(9, 140, 21, 42, 15); }); // самшит: дрібне щільне
  cell(1, 0, () => { sprig(8, 180, 42, 96, 22); sprig(6, 90, 38, 88, 21); }); // лавровишня: довге блискуче
  cell(0, 1, () => { sprig(9, 200, 32, 62, 20); sprig(7, 110, 30, 60, 20); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + R(), d = 60 + R() * 130; bloom(Cos(a) * d, Sin(a) * d, 34, 24); } }); // гортензія: суцвіття
  cell(1, 1, () => { sprig(13, 222, 22, 56, 9); sprig(8, 120, 22, 52, 9); for (let i = 0; i < 46; i++) { const a = R() * 6.28, d = 210 * sqrt(R()), x = Cos(a) * d, y = Sin(a) * d; g.fillStyle = 'rgb(0,150,255)'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.fillStyle = 'rgb(0,255,255)'; g.beginPath(); g.arc(x - 2, y - 2, 2.2, 0, 7); g.fill(); } }); // барбарис: вузьке з ягодами
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
// колір квіток за цілою частиною альфи
const HUE = [[0.85, 0.3, 0.42], [0.34, 0.38, 0.86], [0.86, 0.83, 0.74], [0.62, 0.3, 0.7], [0.62, 0.05, 0.03]];
export function bushMat(ao, TINT) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.38, roughness: 0.6 }), tint = attribute('color', 'vec4').mul(TINT), q = texture(sprigs(), uv()), id = varying(floor(tint.a.add(0.001))), pick = (i) => id.sub(i).abs().lessThan(0.5); let hue = vec3(...HUE[0]); for (let i = 1; i < HUE.length; i++) hue = pick(i).select(vec3(...HUE[i]), hue);
  // краї квітки в здрібненій фактурі змішані з порожнечею: ділимо на прозорість
  const a = q.a.max(0.05), leaf = tint.rgb.mul(q.r.div(a)).mul(2.3), c = mix(leaf, hue.mul(q.g.div(a)).mul(0.85), q.b.div(a).clamp(0, 1)).mul(ao.mul(0.35).add(0.65));
  m.colorNode = c.mul(mix(float(1), float(0.78), U.wet)); m.opacityNode = q.a; m.roughnessNode = mix(float(0.58), float(0.3), U.wet); m.positionNode = swayBy(positionLocal, fract(tint.a).mul(0.1)); m.normalNode = normalize(cameraViewMatrix.mul(vec4(varying(normalLocal), 0)).xyz); m.emissiveNode = c.mul(U.sun).mul(0.022); return matte(m);
}

// вид: [клітинка атласу, колір листя, розмір картки, кошлатість, квітка]
const KIND = [[0, [0.055, 0.1, 0.022], 0.23, 0.05, 0], [1, [0.042, 0.088, 0.026], 0.29, 0.13, 0], [2, [0.066, 0.112, 0.032], 0.27, 0.12, 0], [3, [0.062, 0.085, 0.026], 0.26, 0.2, 4]];
const box3 = (ts) => { const b = new THREE.Box3(); for (const t of ts) for (const p of t.p) b.expandByPoint(p); return b; };
export function bush(city, B, leaves, rest, m) {
  const o = (leaves.length ? box3(leaves) : box3(rest)).getCenter(V()).applyMatrix4(m), R = rng((Math.round(o.x / 20) * 977 + Math.round(o.z * 2) * 131 + 7e5) >>> 0), kind = R() * 4 | 0, flower = R() * 4 | 0, pot = R() * 3 | 0; if (rest.length) planter(city, B, box3(rest), m, pot); if (!leaves.length) return;
  const own = rng((o.x * 91 + o.z * 57 + o.y * 13 + 5e5) >>> 0), b = box3(leaves), c = b.getCenter(V()), h = b.getSize(V()).multiplyScalar(0.5), [cell, col, s0, shag, fl] = KIND[kind], fine = !!city.Q.shadow, k = m.getMaxScaleOnAxis(), cu = (cell % 2) / 2, cv = cell < 2 ? 0.5 : 0, bag = B.get('bush'), id = fl || flower, p1 = own() * 6, p2 = own() * 6, light = 0.85 + own() * 0.3;
  const lump = (d) => 1 + (Sin(d.x * 3.1 + p1) * Sin(d.z * 2.7 + p2) * 0.6 + Sin(d.y * 4 + d.x * 2 + p2) * 0.4) * shag, at = (d, r) => V(c.x + d.x * h.x * r, c.y + d.y * h.y * r, c.z + d.z * h.z * r);
  // темне осереддя, щоб кущ не просвічував наскрізь
  const ball = new THREE.IcosahedronGeometry(1, 1), P = ball.attributes.position; for (let i = 0; i < P.count; i += 3) { const p = [0, 1, 2].map((j) => { const d = V().fromBufferAttribute(P, i + j); return at(d, 0.66 * lump(d)); }), n = V().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0])).normalize(); city.tri(B, 'bark', { p, n, s: [n, n, n] }, m, [col[0] * 1.6, col[1] * 1.6, col[2] * 1.6, 1], 3); } ball.dispose();
  const area = 4 * PI * ((h.x * h.y + h.y * h.z + h.x * h.z) / 3) * k * k, s = (fine ? 1 : 1.35) * s0, n = Math.ceil(area / (s * s) * (fine ? 1.25 : 0.8)), up = V(0, 1, 0), X = V(), Y = V(), N = V(), q = V();
  const card = (p, dir, sz, l, sway, turn) => { X.crossVectors(up, dir); if (X.lengthSq() < 1e-4) X.set(1, 0, 0); X.normalize(); Y.crossVectors(dir, X); const ca = Cos(turn), sa = Sin(turn), O = bag.P.length / 3; N.copy(p).sub(o); N.set(N.x / h.x, N.y / h.y, N.z / h.z).normalize().multiplyScalar(0.9).add(dir).add(V(0, 0.5, 0)).normalize(); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const a = (u * 2 - 1) * sz, e = (v * 2 - 1) * sz, x = a * ca - e * sa, y = a * sa + e * ca; bag.P.push(p.x + X.x * x + Y.x * y, p.y + X.y * x + Y.y * y, p.z + X.z * x + Y.z * y); bag.N.push(N.x, N.y, N.z); bag.U.push(cu + (u * 0.98 + 0.01) / 2, cv + (v * 0.98 + 0.01) / 2); bag.C.push(col[0] * l * warm, col[1] * l, col[2] * l, id + sway * 0.98); } bag.I.push(O, O + 1, O + 2, O, O + 2, O + 3); }; let warm = 1;
  // рівномірно по поверхні: внутрішній темніший шар і зовнішній світлий
  for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = sqrt(1 - y * y), a = i * 2.39996 + own() * 0.7, d = V(Cos(a) * r, y, Sin(a) * r), deep = i % 3 === 0, L = lump(d), p = at(d, L * (deep ? 0.72 : 0.84 + own() * 0.13)).applyMatrix4(m), dir = q.set(d.x + (own() - 0.5) * 0.9, d.y * 0.8 + (own() - 0.5) * 0.9 + 0.12, d.z + (own() - 0.5) * 0.9).normalize(); warm = 0.94 + own() * 0.14; card(p, dir, s * (0.8 + own() * 0.4), light * (deep ? 0.45 : 0.92 + own() * 0.2) * (0.74 + 0.36 * max(-0.6, d.y)), 0.35 + 0.6 * max(0, d.y), own() * 6.28); }
  // молоді пагони стирчать угору
  if (shag > 0.1) for (let i = 0; i < 7; i++) { const a = own() * 6.28, r = own() * 0.7, d = V(Cos(a) * r, sqrt(1 - r * r), Sin(a) * r), p = at(d, 1.02).applyMatrix4(m); warm = 1.2; card(p, V(Cos(a + 1), 0.25, Sin(a + 1)).normalize(), s * 0.62, light * 1.25, 0.95, 0); }
  // гілки від землі до листя
  const foot = rest.length ? box3(rest).max.y : b.min.y; for (let i = 0; i < 5; i++) { const a = i * 1.26 + own(), t0 = V(c.x + Cos(a) * h.x * 0.1, min(foot, b.min.y + 0.1) - 0.06, c.z + Sin(a) * h.z * 0.1), t1 = V(c.x + Cos(a) * h.x * 0.5, c.y - h.y * 0.35, c.z + Sin(a) * h.z * 0.5); stick(city, B, t0, t1, 0.045, m); }
}
function stick(city, B, a, b, r, m) { const d = b.clone().sub(a).normalize(), x = V(1, 0, 0).cross(d).normalize(), y = d.clone().cross(x), at = (p, i, q) => p.clone().addScaledVector(x, Cos(i * 1.571) * q).addScaledVector(y, Sin(i * 1.571) * q); for (let i = 0; i < 4; i++) { const p = [at(a, i, r), at(a, i + 1, r), at(b, i + 1, r * 0.6), at(b, i, r * 0.6)], n = V().crossVectors(p[1].clone().sub(p[0]), p[3].clone().sub(p[0])).normalize(); for (const f of [[0, 1, 2], [0, 2, 3]]) city.tri(B, 'bark', { p: f.map((j) => p[j]), n, s: [n, n, n] }, m, [0.8, 0.75, 0.7, 1], 1.4, true); } }
// вазон: стінки, вінця, земля всередині. 0 — теракота (круглий), 1 — бетон, 2 — дерев'яний ящик
export function planter(city, B, b, m, kind) {
  const c = b.getCenter(V()), h = b.getSize(V()), sides = kind ? 4 : 16, off = kind ? PI / 4 : 0, kx = h.x / 2 * (kind ? Math.SQRT2 : 1), kz = h.z / 2 * (kind ? Math.SQRT2 : 1), y0 = b.min.y, mat = ['stuff', 'stone', 'wood'][kind], col = [[0.3, 0.125, 0.07, 0.95], [0.72, 0.69, 0.63, 1], [0.62, 0.5, 0.38, 1]][kind];
  const ring = [[0.72, 0], [0.9, 0.8], [1, 0.8], [1, 1], [0.86, 1], [0.84, 0.9]], at = (i, [r, y]) => V(c.x + Cos(off + i / sides * 2 * PI) * kx * r, y0 + y * h.y, c.z + Sin(off + i / sides * 2 * PI) * kz * r);
  for (let i = 0; i < sides; i++) { for (let j = 0; j < ring.length - 1; j++) { const p = [at(i, ring[j]), at(i, ring[j + 1]), at(i + 1, ring[j + 1]), at(i + 1, ring[j])], n = V().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0])).normalize(); const sm = (q) => { if (kind) return n; const r = V(q.x - c.x, 0, q.z - c.z).normalize(), f = hypot(n.x, n.z), sg = Math.sign(n.x * r.x + n.z * r.z) || 1; return V(r.x * f * sg, n.y, r.z * f * sg).normalize(); }; for (const f of [[0, 1, 2], [0, 2, 3]]) city.tri(B, mat, { p: f.map((q) => p[q]), n, s: f.map((q) => sm(p[q])), e: [0, 0, 0] }, m, col, 2, !kind); }
    const p = [V(c.x, y0 + h.y * 0.94, c.z), at(i + 1, ring[5]), at(i, ring[5])], n = V(0, 1, 0); city.tri(B, 'bark', { p, n, s: [n, n, n] }, m, [0.5, 0.36, 0.25, 1], 1); }
}

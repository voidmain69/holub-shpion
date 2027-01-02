// Сліди: відбитки лап і взуття, юз шин і мастило на дорогах, кіптява після вибуху, вибоїни від куль.
// Відбиток залежить від поверхні й від того, звідки прийшли: у землі — втиснутий, з клумби — брудний, з калюжі — мокрий, на сухому — ледь видний пил.
// Усе це одне кільце екземплярів: найстаріший слід поступається новому.
import * as THREE from 'three/webgpu';
import { attribute, float, floor, mix, positionGeometry, smoothstep, texture, transformNormalToView, uniform, varying, vec2 } from 'three/tsl';
import { rng } from '../../../shared/world.js';
import { F } from '../../../shared/config.js';
import { U, wx } from './weather.js';
import { lawnAt } from './grass.js';
const { hypot, atan2, sin: Sin, cos: Cos, PI, min, max, random: rnd } = Math, NOW = uniform(0), FOREVER = 1e7;
const BIRD = 0, CAT = 1, SHOE = 2, SOOT = 3, HOLE = 4, RAT = 5, TYRE = 6, OIL = 7, DRAG = 8;

// атлас 4×4 по 256: r — світлість, a — щільність
let tex; function atlas() {
  if (tex) return tex; const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 4; const g = c.getContext('2d'), R = rng(8123); g.lineCap = g.lineJoin = 'round';
  const cell = (k, f) => { g.save(); g.beginPath(); g.rect(k % 4 * S, (k >> 2) * S, S, S); g.clip(); g.translate((k % 4 + 0.5) * S, ((k >> 2) + 0.5) * S); f(); g.restore(); }, ink = (a, l = 255) => `rgba(${l},${l},${l},${a})`, dot = (x, y, a, b = a, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }, wear = (n, r) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { g.fillStyle = ink(0.2 + R() * 0.5); dot((R() - 0.5) * 240, (R() - 0.5) * 240, 1 + R() * r); } g.globalCompositeOperation = 'source-over'; };
  // уперед — угору
  cell(BIRD, () => { g.fillStyle = g.strokeStyle = ink(0.95); dot(0, 22, 13); for (const [a, L] of [[0, 104], [-0.72, 88], [0.72, 88], [PI, 62]]) { const x = Sin(a), y = -Cos(a); for (let i = 0; i < 4; i++) { const t = (i + 0.6) / 4, w = 11 - i * 1.4; g.lineWidth = w * 1.7; g.beginPath(); g.moveTo(x * L * (t - 0.1), 22 + y * L * (t - 0.1)); g.lineTo(x * L * (t + 0.05), 22 + y * L * (t + 0.05)); g.stroke(); } g.lineWidth = 5; g.beginPath(); g.moveTo(x * L * 0.98, 22 + y * L * 0.98); g.lineTo(x * (L + 16), 22 + y * (L + 16)); g.stroke(); } wear(60, 5); });
  cell(CAT, () => { g.fillStyle = ink(0.95); g.beginPath(); g.moveTo(-46, 62); g.bezierCurveTo(-64, 20, -30, -8, 0, -8); g.bezierCurveTo(30, -8, 64, 20, 46, 62); g.bezierCurveTo(26, 78, 18, 58, 0, 62); g.bezierCurveTo(-18, 58, -26, 78, -46, 62); g.fill(); for (const [x, y, r] of [[-66, -14, -0.4], [-27, -56, -0.12], [27, -56, 0.12], [66, -14, 0.4]]) dot(x, y, 19, 27, r); wear(50, 6); });
  cell(SHOE, () => { g.fillStyle = ink(0.9); g.beginPath(); g.moveTo(-4, -116); g.bezierCurveTo(44, -116, 52, -60, 44, -14); g.bezierCurveTo(40, 8, 36, 14, 36, 24); g.lineTo(-30, 24); g.bezierCurveTo(-32, 6, -46, -14, -46, -50); g.bezierCurveTo(-46, -92, -32, -116, -4, -116); g.fill(); g.beginPath(); g.roundRect(-33, 40, 68, 74, 30); g.fill(); g.globalCompositeOperation = 'destination-out'; g.strokeStyle = ink(0.9); g.lineWidth = 7; for (let y = -100; y < 120; y += 19) { g.beginPath(); g.moveTo(-60, y + 9); g.lineTo(-20, y - 5); g.lineTo(20, y + 5); g.lineTo(60, y - 9); g.stroke(); } g.globalCompositeOperation = 'source-over'; wear(90, 7); });
  cell(RAT, () => { g.fillStyle = g.strokeStyle = ink(0.9); g.lineWidth = 7; for (const [x, y] of [[-34, -30], [34, 34]]) { dot(x, y, 15, 19); for (let i = -2; i < 3; i++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Sin(i * 0.5) * 42, y - Cos(i * 0.5) * 42); g.stroke(); } } });
  cell(SOOT, () => { for (let i = 0; i < 120; i++) { const a = R() * 6.28, d = R() ** 0.8 * 66, r = 14 + R() * 30, q = g.createRadialGradient(Cos(a) * d, Sin(a) * d, 0, Cos(a) * d, Sin(a) * d, r); q.addColorStop(0, ink(0.16, 30)); q.addColorStop(1, ink(0, 30)); g.fillStyle = q; g.fillRect(-128, -128, 256, 256); } for (let i = 0; i < 46; i++) { const a = R() * 6.28, L = 60 + R() * 62, w = 2 + R() * 6, q = g.createLinearGradient(0, 0, Cos(a) * L, Sin(a) * L); q.addColorStop(0, ink(0.5, 20)); q.addColorStop(1, ink(0, 20)); g.strokeStyle = q; g.lineWidth = w; g.beginPath(); g.moveTo(Cos(a) * 18, Sin(a) * 18); g.lineTo(Cos(a) * L, Sin(a) * L); g.stroke(); } const q = g.createRadialGradient(0, 0, 0, 0, 0, 40); q.addColorStop(0, ink(0.45, 130)); q.addColorStop(1, ink(0, 90)); g.fillStyle = q; g.fillRect(-128, -128, 256, 256); });
  cell(HOLE, () => { g.fillStyle = ink(0.9, 235); g.beginPath(); for (let i = 0; i < 15; i++) { const a = i / 15 * 6.28, r = 62 + R() * 46; g.lineTo(Cos(a) * r, Sin(a) * r); } g.fill(); g.fillStyle = ink(0.7, 150); g.beginPath(); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.28, r = 42 + R() * 24; g.lineTo(Cos(a) * r, Sin(a) * r); } g.fill(); g.strokeStyle = ink(0.75, 30); g.lineWidth = 4; for (let i = 0; i < 6; i++) { let a = i * 1.05 + R(), x = 0, y = 0; g.beginPath(); g.moveTo(0, 0); for (let k = 0; k < 4; k++) { a += (R() - 0.5) * 0.8; x += Cos(a) * 27; y += Sin(a) * 27; g.lineTo(x, y); } g.stroke(); } g.fillStyle = ink(1, 8); dot(0, 0, 31, 28); });
  cell(TYRE, () => { for (let x = -48; x < 49; x += 2) { const e = 1 - Math.abs(x) / 50, rib = Math.abs(x % 24) < 5 ? 0.15 : 1; for (let y = -128; y < 128; y += 4) { g.fillStyle = ink((0.25 + 0.75 * min(1, e * 3)) * rib * (0.45 + R() * 0.5)); g.fillRect(x, y, 2, 4); } } });
  cell(OIL, () => { for (let i = 0; i < 26; i++) { const a = R() * 6.28, d = R() * 52, r = 14 + R() * 34, q = g.createRadialGradient(Cos(a) * d, Sin(a) * d, r * 0.3, Cos(a) * d, Sin(a) * d, r); q.addColorStop(0, ink(0.5)); q.addColorStop(1, ink(0)); g.fillStyle = q; g.fillRect(-128, -128, 256, 256); } g.fillStyle = ink(0.7); for (let i = 0; i < 22; i++) dot((R() - 0.5) * 210, (R() - 0.5) * 210, 1.5 + R() * 5); });
  cell(DRAG, () => { for (let i = 0; i < 70; i++) { const x = (R() + R() - 1) * 84, a = 0.15 + R() * 0.4; g.strokeStyle = ink(a); g.lineWidth = 2 + R() * 6; const y = -128 + R() * 120; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 10, y + 60 + R() * 140); g.stroke(); } });
  tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; return tex;
}
let mat; function material() { // спільний для всіх матчів
  if (mat) return mat; const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12, side: THREE.DoubleSide }), tone = attribute('tone', 'vec4'), t = attribute('when', 'vec4'), age = NOW.sub(t.x), k = age.div(t.y), cell = t.z, q = texture(atlas(), varying(vec2(cell.mod(4), float(3).sub(floor(cell.div(4)))).add(mix(vec2(0.01), vec2(0.99), vec2(positionGeometry.x.add(0.5), float(0.5).sub(positionGeometry.z)))).div(4)));
  const live = k.lessThan(1).and(t.y.greaterThan(0)), fade = varying(smoothstep(0.55, 1, k).oneMinus().mul(smoothstep(-0.01, 0.06, age))); m.positionNode = attribute('at', 'vec3').add(attribute('ax', 'vec3').mul(positionGeometry.x).add(attribute('az', 'vec3').mul(positionGeometry.z)).mul(live.select(1, 0))); m.normalNode = transformNormalToView(varying(attribute('up', 'vec3'))).normalize(); m.colorNode = varying(tone.rgb).mul(q.r).mul(U.wet.mul(-0.25).add(1)); m.opacityNode = q.a.mul(varying(tone.w)).mul(fade).clamp(0, 1); m.roughnessNode = varying(t.w.mod(2)); m.metalnessNode = varying(t.w.greaterThan(1.5).select(1, 0)); /* +2 — темне без відблиску: асфальт і сам майже чорний */ return (mat = m);
}
class Ring { // n наліпок; нова пише лише свій шматок буфера
  // без InstancedMesh: той запікає розмір масиву матриць у шейдер, а матеріал спільний для кількох кілець
  constructor(to, n) { const q = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); this.b = [['at', 3], ['ax', 3], ['az', 3], ['up', 3], ['tone', 4], ['when', 4]].map(([k, c]) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * c), c); g.setAttribute(k, b); return b; }); g.instanceCount = 0; this.g = g; this.n = n; this.i = 0; const o = (this.o = new THREE.Mesh(g, material())); o.frustumCulled = false; o.receiveShadow = true; o.renderOrder = 1; o.visible = false; to.add(o); }
  put(M, c, alpha, life, cell, rough) { const i = this.i, [at, ax, az, up, tone, when] = this.b, e = M.elements, L = hypot(e[4], e[5], e[6]) || 1; this.i = (i + 1) % this.n; at.setXYZ(i, e[12], e[13], e[14]); ax.setXYZ(i, e[0], e[1], e[2]); az.setXYZ(i, e[8], e[9], e[10]); up.setXYZ(i, e[4] / L, e[5] / L, e[6] / L); tone.setXYZW(i, c[0], c[1], c[2], alpha); when.setXYZW(i, NOW.value, life, cell, rough); this.g.instanceCount = max(this.g.instanceCount, i + 1); this.o.visible = true; for (const b of this.b) { b.addUpdateRange(i * b.itemSize, b.itemSize); b.needsUpdate = true; } }
}
const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3();
const SOIL = [0.02, 0.013, 0.008], MUD = [0.15, 0.09, 0.045], WET = [0.01, 0.0105, 0.012], DUST = [0.34, 0.32, 0.28];
// [клітинка, розмір, крок, убік, найдалі від ока]
const KIND = { bird: [BIRD, 0.46, 0.5, 0.13, 46], cat: [CAT, 0.27, 0.42, 0.15, 42], rat: [RAT, 0.24, 0.36, 0, 20], man: [SHOE, 0.82, 1.6, 0.26, 60] };

export class Tracks {
  constructor(to, W, Q) {
    if (location.search.includes('debug')) (window.__tr = this).soilAt = (x, z) => { const l = lawnAt(x, z); return l && l[0] > 60 && l[1] > 90; };
    const fine = !!Q.shadow; this.r = new Ring(to, fine ? 640 : 220); this.w = new Ring(to, fine ? 160 : 60); this.m = new Map(); this.t0 = performance.now(); NOW.value = 1; this.roads(to, W, fine);
    // округлі речі у фізиці — коробки: вибоїна на розі коробки висіла б у повітрі
    this.round = W.objs.filter((o) => /^(trash|firehydrant|barrel|tires|fountain|bush|tree|streetlight|trafficlight|watertower|car_)/.test(o.m)).map((o) => [o.x, o.z, o.y + 4, /^car_/.test(o.m) ? 2.9 : /^(water|fountain)/.test(o.m) ? 3.2 : 1.5]);
  }
  lay(r, x, y, z, yaw, w, l, c, a, life, cell, rough = 0.9) { r.put(M.compose(P.set(x, y, z), Qt.setFromAxisAngle(UP, yaw), S3.set(w, 1, l)), c, a, life, cell, rough); }
  // старі сліди гальмування й поворотів, мастило під машинами
  roads(to, W, fine) {
    const R = rng(W.seed ^ 0x7ac5), L = [], seg = (x, y, z, yaw, w, l, c, a, cell, ro) => L.push([x, y, z, yaw, w, l, c, a, cell, ro]), BLACK = [0.004, 0.004, 0.0045];
    for (const o of W.objs) {
      if (/^road_straight/.test(o.m) && R() < 0.55) { const side = R() < 0.5 ? 1 : -1, n = 3 + R() * 4 | 0, a0 = 0.65 + R() * 0.35, cv = (R() - 0.5) * 0.05, dx = Sin(o.ry), dz = Cos(o.ry); let u = (R() - 0.5) * 6, v = side * (2.4 + R() * 0.9), h = 0; for (let i = 0; i < n; i++) { const a = a0 * Sin((i + 0.7) / (n + 0.4) * PI); for (const t of [-0.95, 0.95]) seg(o.x + dx * u + dz * (v + t), o.y + 0.725, o.z + dz * u - dx * (v + t), o.ry + h, 0.62, 1.72, BLACK, a, TYRE, 2.8); h += cv; u += 1.7 * Cos(h) * side; v += 1.7 * Sin(h) * side; } }
      if (/^road_straight/.test(o.m) && R() < 0.6) { const s = 0.7 + R() * 1.1, u = (R() - 0.5) * 14, v = (R() < 0.5 ? 1 : -1) * (2.6 + R()), dx = Sin(o.ry), dz = Cos(o.ry); seg(o.x + dx * u + dz * v, o.y + 0.725, o.z + dz * u - dx * v, R() * 6, s, s * 1.2, [0.006, 0.006, 0.007], 0.85, OIL, 2.4); }
      if (/^road_junction/.test(o.m) && R() < 0.7) { const q = (R() * 4 | 0) * PI / 2, r0 = 5.5 + R() * 2, s = Sin(q), c = Cos(q); for (const t of [0, 1.9]) for (let i = 0; i < 7; i++) { const a = 0.15 + i * 0.2, r = r0 + t, lx = -9 + r * Cos(a), lz = -9 + r * Sin(a); seg(o.x + lx * c + lz * s, o.y + 0.725, o.z - lx * s + lz * c, q - a, 0.6, r * 0.2 + 0.03, BLACK, 0.85 * Sin((i + 0.6) / 7.2 * PI), TYRE, 2.8); } }
      if (/^car_/.test(o.m)) for (let i = 0; i < 2; i++) { const s = 1.3 + R() * 1.5; seg(o.x + (R() - 0.5) * 1.6, -0.283, o.z + (R() - 0.5) * 4, R() * 6, s, s, [0.006, 0.006, 0.007], 0.8, OIL, 0.3); }
    }
    if (!L.length) return; const r = new Ring(to, L.length); for (const [x, y, z, yaw, w, l, c, a, cell, ro] of L) this.lay(r, x, y, z, yaw, w, l, c, fine ? a : a * 0.8, FOREVER, cell, ro);
  }
  soot(x, y, z, s) { this.lay(this.w, x, y + 0.03, z, rnd() * 6, s * 2.1, s * 2.1, [0.16, 0.15, 0.14], 0.95, 150, SOOT, 2.97); }
  hole(x, y, z, n, c, s) { for (const [X, Z, Y, r] of this.round) if (y < Y && hypot(x - X, z - Z) < r) return; N.set(n.x, n.y, n.z); this.w.put(M.compose(P.set(x, y, z), Qt.setFromUnitVectors(UP, N).multiply(Q2.setFromAxisAngle(UP, rnd() * 6)), S3.setScalar(s * (0.8 + rnd() * 0.5))), c, 1, 80, HOLE, 0.95); }
  foot(id, kind, c, floor, size, sp, drag) {
    const [cell, s0, stride0, side0, far] = KIND[kind]; let o = this.m.get(id); if (!o) { this.m.set(id, { x: c.x, z: c.z, k: 1, mud: 0, wet: 0, seen: NOW.value }); return; } o.seen = NOW.value; const dx = c.x - o.x, dz = c.z - o.z, d = hypot(dx, dz);
    if (c.y - floor > 0.2) { o.air = true; o.x = c.x; o.z = c.z; return; } if (d > 4) { o.x = c.x; o.z = c.z; return; } const land = o.air && floor < 99; o.air = false; if (land && d < 0.01) return;
    const stride = drag ? 0.42 : stride0 * size * (1 + min(0.7, sp / (kind === 'man' ? 24 : 14))); if (d < stride && !land) return; if (hypot(c.x - this.e.x, c.z - this.e.z) > far) { o.x = c.x; o.z = c.z; return; }
    const yaw = d > 0.02 ? atan2(-dx, -dz) : (c.byaw ?? c.yaw ?? 0), rx = Cos(yaw), rz = -Sin(yaw); o.x = c.x; o.z = c.z; o.k = -o.k; const lawn = floor < 0.4 ? lawnAt(c.x, c.z) : null, soil = lawn && lawn[0] > 60 && lawn[1] > 90, grass = lawn && lawn[0] > 60 && !soil;
    // що на підошвах
    if (soil) o.mud = wx.wet > 0.2 ? 1.5 : 1; else if (grass) o.mud = max(o.mud * 0.93, wx.wet > 0.3 ? 0.5 : 0); if (wx.wet > 0.3 || (wx.wet > 0.1 && rnd() < 0.12)) o.wet = 1; if (grass) return;
    let col, a, life; if (soil) { col = SOIL; a = wx.wet > 0.2 ? 0.95 : 0.75; life = 90; } else if (o.mud > 0.08) { col = MUD; a = min(1, o.mud * 1.1); life = 70; o.mud *= 0.9; } else if (wx.wet > 0.55) return; else if (o.wet > 0.08) { col = WET; a = o.wet * 0.9; life = 16; o.wet *= 0.9; } else { col = DUST; a = 0.55; life = 40; } if (kind === 'rat' && col === DUST) return;
    const y = floor + (soil ? 0.1 : 0.025), rough = col === WET || col === SOIL ? 2.9 : 0.92; if (drag) { this.lay(this.r, c.x, y, c.z, yaw, 0.55 * size, 0.62, col, min(1, a * 1.3), life, DRAG, rough); return; }
    for (const k of land ? [-1, 1] : [o.k]) { const q = side0 * size * k; this.lay(this.r, c.x + rx * q, y, c.z + rz * q, yaw - k * 0.14, s0 * size * (kind === 'man' ? 0.95 : 1) * k, s0 * size, col, a, life, cell, rough); }
  }
  step(g) {
    NOW.value = (performance.now() - this.t0) / 1000 + 1; this.e = g.cam.position; const P2 = g.phys, skip = F.DEAD | F.GONE | F.FLY | F.COVER | F.HELD | F.LADDER;
    for (const [id, b] of g.birds) { const c = b.cur; if (c.flags & skip) { const o = this.m.get(id); if (o) { o.air = true; o.x = c.x; o.z = c.z; } continue; } this.foot(id, b.human ? 'man' : 'bird', c, b.floor ?? 99, b.view?.size ?? 1, c.sp ?? 0, !b.human && c.flags & F.SLIDE); }
    for (const [k, set] of [['cat', g.cats.m], ['rat', g.rats.m]]) for (const [id, o] of set) { const c = o.cur, q = this.m.get(k + id); if (q && hypot(c.x - q.x, c.z - q.z) < 0.3) { q.seen = NOW.value; continue; } this.foot(k + id, k, c, P2.floor(c.x, c.y + 0.5, c.z), 1, o.sp ?? 0, false); }
    if ((this.n = (this.n ?? 0) + 1) % 300 === 0) for (const [id, o] of this.m) if (NOW.value - o.seen > 8) this.m.delete(id);
  }
}

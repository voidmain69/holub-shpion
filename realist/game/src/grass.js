// Газони. Травинки ростуть довкола камери: відеокарта сама розставляє пучки по світовій сітці, тож ні пам'яті, ні процесора вони майже не беруть.
// Мапа газонів каже, де трава густа, де витоптано, де не дістала косарка. Земля під травою бере ті самі відтінки.
import * as THREE from 'three/webgpu';
import { rng } from '../../../shared/world.js';
import { U, swayBy } from './weather.js';
import { attribute, bumpMap, cameraPosition, cameraViewMatrix, cameraWorldMatrix, float, floor, fract, length, mix, mx_cell_noise_float, normalize, normalWorld, positionGeometry, positionWorld, smoothstep, specularColor, specularColorBlended, specularF90, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
const { abs, max, min, sin: Sin, cos: Cos, hypot, PI } = Math, STEP = 0.5, TOP = 0.08, clamp = (v) => max(0, min(1, v)), ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const byte = (n, fn) => { const t = new THREE.DataTexture(fn, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
const mapT = texture(byte(1, new Uint8Array(4))), mapS = uniform(100);
// [густота, гола земля, …] газону під точкою; поза газоном — нулі
export const lawnAt = (x, z) => { const { data: d, width: n } = mapT.value.image, H = mapS.value, i = Math.floor((x + H) / STEP), j = Math.floor((z + H) / STEP); if (i < 0 || j < 0 || i >= n || j >= n) return null; const k = (j * n + i) * 4; return [d[k], d[k + 1]]; };
const isLawn = (b) => !b.thin && !b.solid && b.color !== 0xcfc6b4;

// r — густота, g — гола земля, b — висока трава, a — вдача газону: 0 соковитий … 1 сухий і квітучий
export function lawnMap(W, models) {
  const H = Math.ceil(W.half + 6), N = Math.round(2 * H / STEP), d = new Uint8Array(N * N * 4), lawns = W.boxes.filter(isLawn), R = rng(W.seed ^ 0x6a55); mapS.value = H;
  const near = (b, x, z, r = 2) => abs(x - b.x) < b.w / 2 + r && abs(z - b.z) < b.d / 2 + r;
  for (const b of lawns) {
    const obs = []; for (const o of W.objs) { if (o.y > 1 || !near(b, o.x, o.z) || /^(road|base)/.test(o.m)) continue; const tree = /^tree/.test(o.m), q = models[o.m]?.boundingBox, s = o.s ?? 1; if (!q && !tree) continue; obs.push(tree ? { x: o.x, z: o.z, w: 0.35, d: 0.35, ry: 0, tree } : { x: o.x, z: o.z, w: max(-q.min.x, q.max.x) * s, d: max(-q.min.z, q.max.z) * s, ry: o.ry ?? 0 }); }
    for (const o of W.boxes) if (o !== b && o.solid && !o.thin && near(b, o.x, o.z)) obs.push({ x: o.x, z: o.z, w: o.w / 2, d: o.d / 2, ry: 0 });
    const feeds = (W.feeds ?? []).filter((f) => near(b, f.x, f.z, 0)), mood = R(), path = R() < 0.45 ? (R() < 0.5 ? 1 : -1) : 0, p1 = R() * 6, p2 = R() * 6;
    for (let z = b.z - b.d / 2 + STEP / 2; z < b.z + b.d / 2; z += STEP) for (let x = b.x - b.w / 2 + STEP / 2; x < b.x + b.w / 2; x += STEP) {
      let bare = 0, tall = 0, den = 1; const n = Sin(x * 1.3 + p1) * Sin(z * 1.1 + p2) * 0.5 + Sin(x * 0.53 + z * 0.71 + p2) * 0.5;
      for (const o of obs) { const c = Cos(o.ry), s = Sin(o.ry), dx = x - o.x, dz = z - o.z, e = hypot(max(0, abs(dx * c - dz * s) - o.w), max(0, abs(dx * s + dz * c) - o.d)); if (e < 0.05) den = 0; if (o.tree) { bare = max(bare, 0.85 * ss(2.6 + n * 0.9, 0.4, e)); tall = max(tall, 0.8 * ss(1, 0.2, e)); } else tall = max(tall, ss(0.95, 0.2, e)); }
      for (const f of feeds) bare = max(bare, 0.95 * ss(4.2 + n * 1.1, 1.2, hypot(x - f.x, z - f.z)));
      if (path) { const u = (x - b.x) * path, v = z - b.z; bare = max(bare, 0.9 * ss(1.25 + n * 0.35, 0.3, abs(u - v + Sin(v * 0.45 + p1) * 1.6) * 0.707)); }
      const edge = min(b.w / 2 - abs(x - b.x), b.d / 2 - abs(z - b.z)); tall = max(tall, 0.5 * ss(0.7, 0.2, edge) * ss(-0.1, 0.5, n)); tall = max(tall, 0.6 * ss(0.55, 0.9, n));
      const i = (Math.floor((z + H) / STEP) * N + Math.floor((x + H) / STEP)) * 4; d[i] = 255 * den; d[i + 1] = 255 * bare; d[i + 2] = 255 * tall * (1 - bare * 0.6); d[i + 3] = 255 * mood;
    }
  }
  mapT.value.dispose(); mapT.value = byte(N, d); return lawns;
}
const look = (p) => mapT.sample(p.div(mapS.mul(2)).add(0.5)).level(0);

// відтінок трави в точці: соковита, вигоріла, світліша — однаковий для землі й травинок
const LUSH = vec3(0.05, 0.088, 0.018), LIGHT = vec3(0.112, 0.15, 0.036), DRY = vec3(0.21, 0.178, 0.078), SOIL = vec3(0.105, 0.076, 0.05);
const tone = (p, m, noise) => { const a = texture(noise, p.mul(0.019)).level(0).r, b = texture(noise, p.mul(0.083).add(0.37)).level(0).r; return mix(mix(LUSH, LIGHT, smoothstep(0.36, 0.66, b)), DRY, smoothstep(0.5, 0.72, a.add(m.a.sub(0.5).mul(0.3)).add(m.g.mul(0.22))).mul(0.62)); };

// земля: щільний дерен згори; r — яскравість, g — травинки поверх ґрунту
function turfTex() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), R = rng(811); g.fillStyle = '#300000'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) { const k = i / 9000, l = 7 + R() * 15, a = R() * 6.28, x = R() * S, y = R() * S, v = 40 + k * 120 + R() * 60 | 0, dx = Cos(a) * l, dy = Sin(a) * l, b = (R() - 0.5) * 9; g.strokeStyle = `rgb(${v},${60 + k * 195 | 0},0)`; g.lineWidth = 1 + R() * 1.5; for (const ox of x < 24 ? [0, S] : x > S - 24 ? [0, -S] : [0]) for (const oy of y < 24 ? [0, S] : y > S - 24 ? [0, -S] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx / 2 - b, y + oy + dy / 2 + b, x + ox + dx, y + oy + dy); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
export function lawnGround(noise, detail, ao, fine) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), p = positionWorld.xz, k = look(p), t = turfTex(), a = texture(t, p.mul(0.42)), b = texture(t, p.mul(mat(0.8)).mul(0.19).add(0.3)), v = a.r.mul(0.62).add(b.r.mul(0.38)), q = texture(noise, p.mul(0.31)).r, grit = detail ? texture(detail, p.mul(0.6)).g : q, lump = detail ? texture(detail, p.mul(0.23)).b : q, side = smoothstep(0.7, 0.3, normalWorld.y);
  const bare = smoothstep(0.42, 0.62, k.g.add(q.sub(0.5).mul(0.9)).sub(a.g.sub(0.55).mul(0.35))), pebble = detail ? smoothstep(0.3, 0.16, length(fract(p.mul(5.3)).sub(0.5).add(vec2(grit, lump).sub(0.5).mul(0.9)))).mul(smoothstep(0.76, 0.82, mx_cell_noise_float(vec3(floor(p.mul(5.3)), 3)))) : float(0), soil = mix(SOIL.mul(grit.mul(1.5).add(0.25)).mul(lump.mul(1.3).add(0.35)).mul(q.mul(0.9).add(0.5)), vec3(0.15, 0.135, 0.115).mul(grit.add(0.5)), pebble.mul(0.7)), turf = tone(p, k, noise).mul(v.mul(1.75).add(fine ? 0.05 : 0.12));
  m.colorNode = mix(turf, soil, bare.max(side)).mul(ao); if (detail) m.normalNode = bumpMap(grit.mul(0.012).add(lump.mul(0.03)).add(pebble.mul(0.02)).mul(bare).add(v.mul(0.012).mul(bare.oneMinus()))); return m;
}
const mat = (x) => vec2(x, x * 1.13);

// атлас різнотрав'я: 0 маргаритки, 1 кульбаби, 2 колоски, 3 конюшина; другий ряд — розетки й опале листя, що лежать на землі
function herbTex() {
  const S = 256, c = document.createElement('canvas'); c.width = S * 4; c.height = S * 2; const g = c.getContext('2d'), R = rng(97), at = (i, j, fn) => { g.save(); g.beginPath(); g.rect(i * S, j * S, S, S); g.clip(); g.translate(i * S, j * S); fn(); g.restore(); }, rgb = (r, q, b, l = 1) => `rgb(${r * l | 0},${q * l | 0},${b * l | 0})`;
  const stem = (x, h, bend, w = 4, col = [92, 122, 48]) => { const X = x + bend; g.strokeStyle = rgb(...col, 0.8 + R() * 0.4); g.lineWidth = w; g.beginPath(); g.moveTo(x, S); g.quadraticCurveTo(x, S - h * 0.6, X, S - h); g.stroke(); return [X, S - h]; }, blade = (x, h, b, w = 9) => { g.fillStyle = rgb(88, 118, 42, 0.7 + R() * 0.5); g.beginPath(); g.moveTo(x - w / 2, S); g.quadraticCurveTo(x - w / 2 + b * 0.2, S - h * 0.6, x + b, S - h); g.quadraticCurveTo(x + w / 2 + b * 0.25, S - h * 0.55, x + w / 2, S); g.fill(); };
  const petals = (x, y, r, n, w, col, mid, rm) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * PI + R() * 0.15; g.save(); g.translate(x, y); g.scale(1, 0.72); g.rotate(a); g.fillStyle = rgb(...col, 0.86 + R() * 0.14); g.beginPath(); g.ellipse(r * 0.6, 0, r * 0.45, w, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = mid; g.beginPath(); g.ellipse(x, y, rm, rm * 0.75, 0, 0, 7); g.fill(); };
  at(0, 0, () => { for (let i = 0; i < 9; i++) blade(30 + R() * 196, 50 + R() * 50, (R() - 0.5) * 50); for (const [x, h] of [[60, 190], [118, 222], [172, 165], [210, 205], [92, 130]]) { const [a, b] = stem(x, h, (R() - 0.5) * 26); petals(a, b, 24, 15, 5, [244, 242, 232], '#d9a514', 8); } });
  at(1, 0, () => { for (let i = 0; i < 8; i++) { const x = 70 + R() * 116, b = (R() - 0.5) * 150; g.fillStyle = rgb(72, 104, 36, 0.8 + R() * 0.4); g.beginPath(); g.moveTo(128, S); for (let k = 1; k <= 6; k++) g.lineTo(128 + (x - 128 + b) * k / 6 + (k % 2 ? 9 : -2), S - 88 * Sin(k / 6 * 1.8)); for (let k = 6; k > 0; k--) g.lineTo(128 + (x - 128 + b) * k / 6 - (k % 2 ? 9 : -2), S - 76 * Sin(k / 6 * 1.8)); g.fill(); } for (const [x, h, ball] of [[92, 172], [150, 205], [184, 138], [120, 222, 1]]) { const [a, b] = stem(x, h, (R() - 0.5) * 20, 5, [128, 132, 66]); if (ball) { g.fillStyle = 'rgb(168,168,158)'; for (let i = 0; i < 150; i++) { const q = R() * 6.28, r = 21 * Math.sqrt(R()); g.beginPath(); g.arc(a + Cos(q) * r, b + Sin(q) * r, 2.4, 0, 7); g.fill(); } } else { petals(a, b, 24, 22, 3.6, [236, 186, 22], '#e0a010', 10); petals(a, b, 15, 14, 3, [246, 204, 40], '#d8960c', 5); } } });
  at(2, 0, () => { for (let i = 0; i < 11; i++) blade(40 + R() * 176, 90 + R() * 80, (R() - 0.5) * 80, 7); for (let i = 0; i < 8; i++) { const [a, b] = stem(40 + i * 24, 170 + R() * 72, (R() - 0.5) * 60, 3, [150, 138, 84]); for (let k = 0; k < 13; k++) { g.fillStyle = rgb(182, 160, 102, 0.75 + R() * 0.4); g.beginPath(); g.ellipse(a + (k % 2 ? 5 : -5) * (1 - k / 18), b + k * 4.4, 2.8, 5.6, k % 2 ? -0.5 : 0.5, 0, 7); g.fill(); } } });
  const trefoil = (x, y, r, q = 1) => { const a0 = R() * 6; for (let i = 0; i < 3; i++) { const a = a0 + i * 2.09; g.save(); g.translate(x, y); g.scale(1, q); g.rotate(a); const l = 0.72 + R() * 0.4; g.fillStyle = rgb(70, 112, 44, l); g.beginPath(); g.ellipse(r * 0.62, 0, r * 0.52, r * 0.46, 0, 0, 7); g.fill(); g.strokeStyle = rgb(150, 176, 120, l); g.lineWidth = r * 0.1; g.beginPath(); g.arc(r * 0.35, 0, r * 0.4, -0.7, 0.7); g.stroke(); g.restore(); } };
  at(3, 0, () => { for (let i = 0; i < 26; i++) { const [a, b] = stem(30 + R() * 196, 40 + R() * 84, (R() - 0.5) * 30, 3); trefoil(a, b, 17, 0.6); } for (const [x, h] of [[70, 168], [140, 188], [196, 150]]) { const [a, b] = stem(x, h, 8, 4); for (let i = 0; i < 46; i++) { const q = R() * 6.28, r = 19 * Math.sqrt(R()); g.fillStyle = rgb(232, 214 - r * 2, 216, 0.82 + R() * 0.18); g.beginPath(); g.ellipse(a + Cos(q) * r, b + Sin(q) * r, 2.6, 6, q + 1.57, 0, 7); g.fill(); } } });
  at(0, 1, () => { for (let i = 0; i < 44; i++) { const a = R() * 6.28, r = 100 * Math.sqrt(R()); trefoil(128 + Cos(a) * r, 128 + Sin(a) * r, 15 + R() * 8); } });
  at(1, 1, () => { for (let i = 0; i < 11; i++) { const a = i / 11 * 6.28 + R() * 0.4, L = 78 + R() * 42; g.save(); g.translate(128, 128); g.rotate(a); g.fillStyle = rgb(74, 108, 42, 0.75 + R() * 0.4); g.beginPath(); g.moveTo(6, 0); g.bezierCurveTo(L * 0.4, -30, L * 0.8, -24, L, 0); g.bezierCurveTo(L * 0.8, 24, L * 0.4, 30, 6, 0); g.fill(); g.strokeStyle = 'rgba(160,184,110,.7)'; g.lineWidth = 2; for (const k of [-9, 0, 9]) { g.beginPath(); g.moveTo(10, 0); g.quadraticCurveTo(L * 0.5, k * 1.5, L * 0.92, 0); g.stroke(); } g.restore(); } });
  for (const i of [2, 3]) at(i, 1, () => { for (let k = 0; k < 2; k++) { const L = 56 + R() * 16; g.save(); g.translate(80 + k * 92, i === 2 ? 84 + k * 86 : 170 - k * 84); g.rotate(R() * 6.28); const col = i === 2 ? [176, 118, 40] : [122, 78, 40]; g.fillStyle = rgb(...col, 0.8 + R() * 0.5); g.beginPath(); g.moveTo(-L, 0); for (let u = 0; u <= 10; u++) g.lineTo(-L + u * L / 5, -Sin(u / 10 * PI) * L * 0.5 - (u % 2) * 5); for (let u = 10; u >= 0; u--) g.lineTo(-L + u * L / 5, Sin(u / 10 * PI) * L * 0.5 + (u % 2) * 5); g.fill(); g.strokeStyle = rgb(...col, 0.5); g.lineWidth = 2.5; g.beginPath(); g.moveTo(-L - 10, 0); g.lineTo(L, 0); for (const u of [-0.5, -0.1, 0.3]) { g.moveTo(u * L, 0); g.lineTo((u + 0.3) * L, L * 0.32); g.moveTo(u * L, 0); g.lineTo((u + 0.3) * L, -L * 0.32); } g.stroke(); g.restore(); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const RND = new Map(), rand = (n) => { let a = RND.get(n); if (!a) { const R = rng(n * 7 + 5); a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = R(); RND.set(n, a); } return a; };
// пучок: blades травинок, у кожної місце кореня, напрям і нахил
function clump(blades, seg, spread, R) {
  const P = [], A = [], I = []; for (let i = 0; i < blades; i++) { const o = P.length / 3, r = spread * Math.sqrt(R()), a = R() * 6.28, yaw = R() * 6.28, l = 0.6 + R() * 0.55, lean = 0.15 + R() * 0.6, tint = R(); for (let s = 0; s <= seg; s++) { const k = s / seg; for (const e of s === seg ? [0] : [-1, 1]) { P.push(Cos(a) * r, k * l, Sin(a) * r); A.push(yaw, e * (1 - k * k * 0.75), lean, tint); } if (s < seg - 1) { const q = o + s * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } else if (s < seg) { const q = o + s * 2; I.push(q, q + 1, q + 2); } } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('blade', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); return g;
}
// місце пучка на світовій сітці: поле зсунуте вперед за поглядом, щоб не рости за спиною
function spot(R) {
  const s = attribute('seed', 'vec4'), f = cameraWorldMatrix.mul(vec4(0, 0, -1, 0)).xz, size = float(R * 1.6), c = cameraPosition.xz.add(f.mul(R * 0.6)), xz = fract(s.xy.sub(c.div(size))).sub(0.5).mul(size).add(c), far = length(vec3(xz.x, TOP, xz.y).sub(cameraPosition)), box = xz.sub(c).abs(), side = smoothstep(R * 0.8, R * 0.62, box.x.max(box.y));
  return { s, xz, far, keep: smoothstep(R, R * 0.45, far).mul(side), m: look(xz) };
}
const inView = (n) => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);

// листя й трава майже не дзеркалять: звичайний відблиск матеріалу робить їх пластиковими й білястими проти світла
export const matte = (m) => { const old = m.setupSpecular; m.setupSpecular = function (...a) { old.apply(this, a); const k = mix(float(0.22), float(0.7), U.wet); specularColor.assign(specularColor.mul(k)); specularF90.assign(k.mul(0.22)); if (specularColorBlended) specularColorBlended.assign(specularColor); }; return m; };

let kit = null;
export class Grass {
  constructor(group, lawns, noise, occ, Q) {
    this.lawns = lawns; this.all = /debug(?!.*lazy)/.test(location.search); if (!Q.shadow || !lawns.length) return; const hi = Q.shadow > 1024; this.R = hi ? 34 : 26; this.parts = [];
    const add = (g, m, n) => { g.setAttribute('seed', new THREE.InstancedBufferAttribute(rand(n), 4)); g.instanceCount = n; const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.receiveShadow = true; q.matrixAutoUpdate = false; group.add(q); this.parts.push(q); };
    // матеріали й пучки спільні для всіх матчів
    const R = rng(4242), near = hi ? 13 : 10, herb = hi ? 24 : 18; if (!kit) { const t = herbTex(); this.near0 = near; kit = [[clump(hi ? 9 : 7, 2, 0.2, R), this.blades(near, noise, occ, 0)], [clump(6, 1, 0.34, R), this.blades(this.R, noise, occ, 1)], [this.cross(), this.herbs(herb, t, noise, occ, 0)], [this.flat(), this.herbs(herb, t, noise, occ, 1)]]; }
    kit.forEach(([g, m], i) => add(g.clone(), m, [hi ? 15000 : 6800, hi ? 15000 : 7000, hi ? 2600 : 1200, hi ? 1900 : 900][i]));
  }
  cross() { const g = new THREE.InstancedBufferGeometry(), P = [], T = [], I = []; for (const a of [0, PI / 2]) { const o = P.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push((u - 0.5) * Cos(a), v, (u - 0.5) * Sin(a)); T.push(u, v); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); return g; }
  flat() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; }
  blades(R, noise, occ, far) {
    const { s, xz, far: dist, keep, m } = spot(R), b = attribute('blade', 'vec4'), p = positionGeometry, patch = texture(noise, xz.mul(0.12).add(0.71)).level(0).r, mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.72 });
    // далекі пучки виростають там, де закінчуються близькі
    const join = far ? smoothstep(this.near0 * 0.42, this.near0 * 0.85, dist) : float(1); if (!far) this.near0 = R;
    const dens = smoothstep(0.5, 0.72, m.r).mul(smoothstep(0.75, 0.3, m.g.add(patch.sub(0.5).mul(0.8)))), grow = smoothstep(0, 0.16, dens.mul(keep).mul(join).sub(s.w.mul(0.97))), tall = m.b.mul(smoothstep(0.25, 0.7, s.z)), h = mix(patch.mul(0.17).add(0.07), float(0.46), tall).mul(s.z.mul(0.6).add(0.7)).mul(grow);
    const k = p.y, yaw = b.x.add(s.z.mul(40)), dir = vec2(yaw.cos(), yaw.sin()), bend = k.mul(k).mul(b.z).mul(h).mul(1.15), w = b.y.mul(float(far ? 0.018 : 0.009).add(dist.mul(0.00085))).mul(grow.min(1)), r = vec2(p.x, p.z).mul(grow), x = xz.add(r).add(dir.mul(bend)).add(vec2(dir.y.negate(), dir.x).mul(w)), base = vec3(x.x, k.mul(h).mul(float(1).sub(b.z.mul(0.28))).add(TOP - 0.01), x.y);
    mat.positionNode = swayBy(base, k.mul(k).mul(h).mul(0.3)); const up = normalize(vec3(dir.x.mul(-0.3), 1, dir.y.mul(-0.3)).add(vec3(dir.y.negate(), 0, dir.x).mul(b.y.mul(0.35)))); mat.normalNode = inView(varying(up));
    const straw = smoothstep(0.86, 0.95, b.w.add(patch.sub(0.5).mul(0.35)).add(m.a.sub(0.5).mul(0.08))), c = mix(tone(xz, m, noise).mul(mix(vec3(0.78, 0.86, 0.8), vec3(1.25, 1.14, 1), fract(b.w.mul(7.3).add(s.z)))), vec3(0.27, 0.225, 0.11), straw.mul(0.75)), v = varying(c.mul(occ(xz))), K = varying(k), wet = mix(float(1), float(0.72), U.wet);
    mat.colorNode = v.mul(K.mul(1.25).add(far ? 0.5 : 0.36)).mul(wet); mat.roughnessNode = mix(float(0.74), float(0.34), U.wet.mul(K)); mat.emissiveNode = v.mul(U.sun).mul(K.mul(K)).mul(0.022); return matte(mat);
  }
  herbs(R, t, noise, occ, flat) {
    const { s, xz, keep, m } = spot(R), p = positionGeometry, mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75, alphaTest: 0.42 }), zone = texture(noise, xz.mul(0.045).add(0.13)).level(0).r, zone2 = texture(noise, xz.mul(0.06).add(0.57)).level(0).r, lush = smoothstep(0.5, 0.72, m.r).mul(smoothstep(0.5, 0.2, m.g));
    // квіти ростуть плямами: вид залежить від місця, а не від випадку
    const j = fract(s.z.mul(17)), kind = flat ? mix(mix(float(0), float(1), smoothstep(0.55, 0.56, j)), float(2).add(floor(fract(j.mul(31)).mul(2))), smoothstep(0.2, 0.25, m.g).max(smoothstep(0.84, 0.85, j))) : floor(fract(zone.mul(5.5).add(zone2.mul(3)).add(j.mul(0.22))).mul(4));
    const leaf = flat ? smoothstep(1.5, 1.6, kind) : float(0), here = flat ? mix(lush.mul(smoothstep(0.44, 0.56, zone2)), smoothstep(0.5, 0.72, m.r).mul(smoothstep(0.02, 0.5, m.g).mul(0.75).add(0.12)), leaf) : lush.mul(smoothstep(0.4, 0.6, zone2).mul(0.85).add(m.b.mul(0.5)).add(0.05)), g = smoothstep(0, 0.12, here.mul(keep).sub(s.w));
    const a = s.z.mul(50), c = a.cos(), n = a.sin(), sz = s.z.mul(0.45).add(0.75).mul(flat ? mix(float(0.5), float(0.3), leaf) : 0.34).mul(g), h = flat ? float(0) : sz.mul(mix(float(0.92), float(1.45), smoothstep(1.5, 1.6, kind).mul(smoothstep(2.6, 2.5, kind)))), base = vec3(xz.x.add(p.x.mul(c).sub(p.z.mul(n)).mul(sz)), p.y.mul(h).add(TOP + (flat ? 0.025 : -0.01)).add(flat ? p.x.add(0.5).mul(0.06).mul(s.w).add(s.w.mul(0.03)) : 0), xz.y.add(p.x.mul(n).add(p.z.mul(c)).mul(sz)));
    mat.positionNode = flat ? base : swayBy(base, p.y.mul(p.y).mul(h).mul(0.22)); mat.normalNode = inView(vec3(0, 1, 0)); const e = uv(), q = texture(t, vec2(e.x.mul(0.98).add(0.01).add(varying(kind).add(0.01).floor()).div(4), e.y.mul(0.98).add(0.01).add(flat ? 0 : 1).div(2))), v = varying(occ(xz).mul(s.w.mul(0.25).add(0.85)));
    mat.colorNode = q.rgb.mul(v).mul(flat ? 0.72 : e.y.mul(0.5).add(0.6)).mul(mix(float(1), float(0.75), U.wet)); mat.opacityNode = q.a; return matte(mat);
  }
  // далеко від газонів не малюємо зовсім
  update(eye) { if (!this.parts) return; let d = 1e9; for (const b of this.lawns) d = min(d, hypot(max(0, abs(eye.x - b.x) - b.w / 2), max(0, abs(eye.z - b.z) - b.d / 2), eye.y)); const R = [0, 0, 0, 0].map((_, i) => (i === 1 ? this.R : i ? this.R * 0.72 : this.R * 0.4)); this.parts.forEach((q, i) => { q.visible = this.all || d < R[i]; }); }
}

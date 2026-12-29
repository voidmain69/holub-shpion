import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { texture, uniform, positionWorld, positionLocal, normalWorld, attribute, vec2, vec3, vec4, time, sin, mix, smoothstep, exp, float } from 'three/tsl';
import { solidMat, box, merge, mat4, paint } from './geo.js';
import { rng } from '../../shared/world.js';

THREE.ColorManagement.enabled = false; // кольори вже в sRGB: без додаткового повноекранного проходу — важливо для слабких GPU
export const QUALITY = {
  low:  { name: 'Низька', aa: false, shadow: 0, far: 190, pr: [0.5, 1], fx: 0.5 },
  mid:  { name: 'Середня', aa: false, shadow: 1024, far: 250, pr: [0.6, 1.25], fx: 1 },
  high: { name: 'Висока', aa: true, shadow: 2048, far: 340, pr: [0.8, 2], fx: 1 },
};
const saved = localStorage.getItem('hs.quality'), weak = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4;
export const qualityId = QUALITY[saved] ? saved : weak ? 'low' : 'mid';
export const Q = QUALITY[qualityId];
export const models = {};
const SKY = 0xcfdde8;

// Настрій картинки. Усі числа підбираються на сторінці проби: npm run look
export const LOOK = { shade: 0.6, shadeH: 0.7, shadeBlue: 0.5, warm: 0, sun: 2.3, cool: 0, fill: 2.25, height: 56, haze: 0.56, dusk: 0.3 };
const mixHex = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
export function applyLook(v, L) {
  aoK.value = L.shade; aoH.value = Math.max(0.05, L.shadeH); aoTint.value.set(0.48 - 0.12 * L.shadeBlue, 0.48 - 0.08 * L.shadeBlue, 0.48 + 0.24 * L.shadeBlue);
  v.sun.color.copy(mixHex(0xffffff, 0xffb740, L.warm)); v.sun.intensity = L.sun; v.hemi.color.copy(mixHex(0xffffff, 0xa7c9ff, L.cool)); v.hemi.groundColor.copy(mixHex(0xaca8a4, 0xa6a0d6, L.cool)); v.hemi.intensity = L.fill;
  const tint = mixHex(0xffffff, 0xffd9b0, L.dusk); v.sky.material.color.copy(tint); v.scene.fog.color.set(SKY).multiply(tint); v.scene.background.copy(v.scene.fog.color); v.scene.fog.near = Q.far * 0.9 * (1 - L.haze);
  const e = L.height * Math.PI / 180; v.sun.position.set(0.83 * Math.cos(e), Math.sin(e), 0.56 * Math.cos(e)).multiplyScalar(300); if (Q.shadow) v.sun.shadow.needsUpdate = true;
}
const LEAF = { tree1: [0x8ec44b, 0xa9d863, 0x78ad3d], tree3: [0xff9b00, 0xdf9b45, 0xffb93a], tree4: [0x5f7c4e, 0x7d9c5f], bush: [0x009f59] };
// Матеріал міста: крони гойдаються (сила — в альфі кольору: 255 = нерухоме, 254 = гілки, що не дають затемнення), під стінами й предметами темніше
const aoTex = texture(new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType)), aoSpan = uniform(100), aoK = uniform(1), aoH = uniform(1), aoTint = uniform(new THREE.Vector3());
const cityMat = new THREE.MeshLambertNodeMaterial({ vertexColors: true, flatShading: true });
{
  const P = positionLocal, w = attribute('color', 'vec4').a.oneMinus(), gust = sin(time.mul(0.45).add(P.x.mul(0.02))).mul(0.35).add(0.75), a = time.mul(1.5).add(P.x.mul(0.16)).add(P.z.mul(0.11));
  cityMat.positionNode = P.add(vec3(sin(a).add(sin(a.mul(2.3)).mul(0.35)), sin(a.mul(1.7).add(P.y)).mul(0.22), sin(a.mul(0.8).add(1.3)).mul(0.6)).mul(w.mul(gust).mul(0.42)));
  const n = normalWorld, q = positionWorld, s = aoTex.sample(q.xz.add(n.xz.mul(0.9)).div(aoSpan.mul(2)).add(0.5)), up = smoothstep(0.35, 0.75, n.y);
  const top = mix(s.r, float(0.6), smoothstep(0.4, 2, s.g.sub(q.y))), wall = exp(q.y.sub(s.b).max(0).mul(-0.6).div(aoH)).mul(0.8), k = mix(wall, top.mul(1.5), up).mul(aoK).clamp(0, 1);
  cityMat.colorNode = vec4(mix(vec3(1), aoTint, k), 1);
}
// листя впізнаємо за кольором: у GLB крона й стовбур — одна модель
function leafy(name) {
  if (!LEAF[name]) return; const c = models[name].attributes.color, P = models[name].attributes.position, top = models[name].boundingBox.max.y; for (let i = 0; i < c.count; i++) { const r = c.getX(i) * 255, g = c.getY(i) * 255, b = c.getZ(i) * 255; if (g > r * 1.04 || (name === 'tree3' && r > 200)) c.array[i * 4 + 3] = 255 - 200 * Math.min(1, 0.35 + 0.65 * P.getY(i) / top) * (name === 'bush' ? 0.4 : 1); else if (name !== 'bush') c.array[i * 4 + 3] = 254; }
}

export async function createView(canvas) {
  const r = new THREE.WebGPURenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl') });
  r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping;
  r.shadowMap.enabled = !!Q.shadow; r.shadowMap.type = THREE.PCFShadowMap;
  const [gltf] = await Promise.all([new GLTFLoader().loadAsync('/models.glb'), r.init()]);
  gltf.scene.traverse((o) => { if (o.isMesh) { models[o.name] = plain(o.geometry); models[o.name].computeBoundingBox(); leafy(o.name); } });
  const scene = new THREE.Scene(); scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, Q.far * 0.36, Q.far);
  const cam = new THREE.PerspectiveCamera(70, 1, 0.12, Q.far + 260); scene.add(cam);
  const hemi = new THREE.HemisphereLight(0xd3e4ff, 0xa9a4bd, 2.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd48c, 2.45); sun.position.set(120, 170, 80); scene.add(sun, sun.target);
  if (Q.shadow) { sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.25; sun.shadow.autoUpdate = false; }
  const dome = sky(); scene.add(dome);
  const v = { r, scene, cam, sun, hemi, sky: dome, gpu: !!r.backend.isWebGPUBackend, pr: Math.min(devicePixelRatio, Q.pr[1]), city: null };
  const size = () => { r.setPixelRatio(v.pr); r.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  addEventListener('resize', size); size();
  // динамічна роздільність: тримаємо ~55+ FPS, знижуючи лише кількість пікселів
  let acc = 0, n = 0, calm = 0; v.fps = 60;
  v.adapt = (ms) => { acc += ms; if (++n < 45) return; const avg = acc / n; acc = n = 0; v.fps = Math.round(1000 / avg); if (document.hidden) return; if (avg > 19.5 && v.pr > Q.pr[0]) { v.pr = Math.max(Q.pr[0], v.pr * 0.88); calm = 0; size(); } else if (avg < 17.4 && ++calm > 8 && v.pr < Math.min(devicePixelRatio, Q.pr[1])) { v.pr = Math.min(devicePixelRatio, Q.pr[1], v.pr * 1.1); calm = 0; size(); } };
  v.setCity = (world) => { v.city?.dispose(); v.city = new City(v, world); applyLook(v, LOOK); return v.city; };
  return v;
}

function plain(g) { // GLB зберігає атрибути впереміш — розкладаємо їх в окремі масиви
  const p = g.attributes.position, c = g.attributes.color, n = p.count, P = new Float32Array(n * 3), C = new Uint8Array(n * 4), o = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { P.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3); C.set([c.getX(i) * 255, c.getY(i) * 255, c.getZ(i) * 255, 255].map(Math.round), i * 4); }
  o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); o.setIndex(g.index); return o;
}

function sky() {
  const g = new THREE.SphereGeometry(1, 20, 12), P = g.attributes.position, mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
  const geo = paint(g, 0, (p, i) => { const y = p.getY(i); return y < 0.02 ? [207, 221, 232] : y < 0.25 ? mix([207, 221, 232], [138, 190, 224], (y - 0.02) / 0.23) : mix([138, 190, 224], [74, 140, 196], Math.min(1, (y - 0.25) / 0.6)); });
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); m.scale.setScalar(Q.far + 200); m.renderOrder = -10; m.frustumCulled = false;
  const R = rng(4), puffs = []; for (let c = 0; c < 16; c++) { const a = R() * 6.28, d = 0.72, y = 0.16 + R() * 0.3; for (let i = 0; i < 4; i++) puffs.push({ g: paint(new THREE.IcosahedronGeometry(1, 1), 0xf6fafc), m: mat4(Math.sin(a + i * 0.05) * d, y + R() * 0.02, Math.cos(a + i * 0.05) * d, R() * 6, 0.05 + R() * 0.03, 0.018 + R() * 0.01, 0.04) }); }
  m.add(new THREE.Mesh(merge(puffs), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  m.onBeforeRender = (_r, _s, c) => { m.position.set(c.matrixWorld.elements[12], 0, c.matrixWorld.elements[14]); m.updateMatrixWorld(); }; return m;
}

const TR = new THREE.Triangle(), TP = new THREE.Vector3(), TQ = new THREE.Vector3();
class City {
  constructor(v, W) {
    this.v = v; this.W = W; this.group = new THREE.Group(); this.solid = []; v.scene.add(this.group);
    const chunks = Array.from({ length: W.n * W.n }, () => []);
    for (const o of W.objs) chunks[o.chunk].push({ g: models[o.m], m: mat4(o.x, o.y, o.z, o.ry, o.s) });
    for (const b of W.boxes) chunks[b.chunk].push({ g: box(b.w, b.h, b.d, b.color), m: mat4(b.x, b.y + b.h / 2, b.z) });
    for (const parts of chunks) { const m = new THREE.Mesh(merge(parts), cityMat); m.castShadow = m.receiveShadow = !!Q.shadow; m.matrixAutoUpdate = false; this.group.add(m); m.geometry.computeBoundingBox(); this.solid.push(m); }
    this.shade(); this.trees = W.objs.filter((o) => LEAF[o.m] && o.m !== 'bush'); this.leafT = 0;
    // земля й силуети міста за межами карти
    const far = [{ g: box(2400, 1, 2400, 0x8b9a72), m: mat4(0, -0.95, 0) }], R = rng(W.seed), H = W.half;
    for (let i = 0; i < 90; i++) { const a = R() * 6.283, d = H * 1.25 + 30 + R() * 120, w = 14 + R() * 16, h = 14 + R() * 34, x = Math.sin(a) * d, z = Math.cos(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) < H + 24) continue; far.push({ g: box(w, h, 14 + R() * 12, [0xa9b4bb, 0xb8a798, 0x9fb0a4, 0xc0a08c][i % 4]), m: mat4(x, h / 2 - 1, z, Math.floor(R() * 4) * 0.4) }); }
    this.group.add(new THREE.Mesh(merge(far), solidMat));
    // маркери непорожніх схованок
    this.marks = new THREE.InstancedMesh(paint(new THREE.OctahedronGeometry(0.28), 0xf4c542), new THREE.MeshBasicMaterial({ vertexColors: true }), Math.max(1, W.containers.length)); this.marks.frustumCulled = false; this.group.add(this.marks);
    this.zone = zoneWall(); this.group.add(this.zone);
    if (Q.shadow) { const s = v.sun.shadow, c = s.camera, e = H * 1.35; c.left = c.bottom = -e; c.right = c.top = e; c.near = 10; c.far = 700; c.updateProjectionMatrix(); s.needsUpdate = true; }
  }
  // мапа висот міста згори: скільки сусідів затуляють небо кожній точці. Рахується раз на карту, у кадрі це одне читання текстури
  shade() {
    const H = this.W.half + 6, N = Math.min(512, Math.ceil(H * 2 / 0.7)), c = H * 2 / N, h = new Float32Array(N * N);
    for (const m of this.solid) {
      const P = m.geometry.attributes.position.array, I = m.geometry.index.array, K = m.geometry.attributes.color.array;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3; if (K[I[t] * 4 + 3] < 255) continue; const ax = (P[a] + H) / c - 0.5, az = (P[a + 2] + H) / c - 0.5, bx = (P[b] + H) / c - 0.5, bz = (P[b + 2] + H) / c - 0.5, dx = (P[d] + H) / c - 0.5, dz = (P[d + 2] + H) / c - 0.5, D = (bz - dz) * (ax - dx) + (dx - bx) * (az - dz); if (Math.abs(D) < 1e-6) continue;
        const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx))), i1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, dx))), j0 = Math.max(0, Math.ceil(Math.min(az, bz, dz))), j1 = Math.min(N - 1, Math.floor(Math.max(az, bz, dz)));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const u = ((bz - dz) * (i - dx) + (dx - bx) * (j - dz)) / D, v = ((dz - az) * (i - dx) + (ax - dx) * (j - dz)) / D; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const y = P[a + 1] * u + P[b + 1] * v + P[d + 1] * (1 - u - v); if (y > h[j * N + i]) h[j * N + i] = y; }
      }
    }
    const E = Math.ceil(3.2 / c), ring = []; for (const [r, n] of [[0.9, 6], [1.9, 8], [3.1, 8]]) for (let q = 0; q < n; q++) ring.push(Math.round(Math.sin(q / n * 6.283 + r) * r / c) * N + Math.round(Math.cos(q / n * 6.283 + r) * r / c));
    const occ = new Float32Array(N * N), low = h.slice(), R = ring.length; for (let j = E; j < N - E; j++) for (let i = E, o = j * N + E; i < N - E; i++, o++) { const y = h[o]; let s = 0, lo = y; for (let k = 0; k < R; k++) { const q = h[o + ring[k]], d = q - y - 0.15; if (d > 0) s += d < 2 ? d * 0.5 : 1; if (q < lo) lo = q; } occ[o] = s / R; low[o] = lo; }
    // згладжуємо лише між клітинками однієї висоти, щоб тінь вулиці не лізла на дах
    const px = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat, one = half(1), near = [-N - 1, -N, -N + 1, -1, 0, 1, N - 1, N, N + 1];
    for (let j = 1; j < N - 1; j++) for (let i = 1, o = j * N + 1; i < N - 1; i++, o++) { const y = h[o]; let s = 0, n = 0; for (let k = 0; k < 9; k++) { const q = o + near[k], d = h[q] - y; if (d < 0.5 && d > -0.5) { s += occ[q]; n++; } } const p = o * 4; if (s) px[p] = half(s / n); if (y) px[p + 1] = half(y); if (low[o]) px[p + 2] = half(low[o]); px[p + 3] = one; }
    const t = this.ao = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; aoTex.value = t; aoSpan.value = H;
  }
  // зрідка з крони поруч злітає листок
  leaves(dt, eye, fx, phys) {
    if ((this.leafT -= dt) > 0 || !this.trees.length) return; this.leafT = 0.12; const o = this.trees[Math.random() * this.trees.length | 0]; if (Math.hypot(o.x - eye.x, o.z - eye.z) > 55) return;
    const a = Math.random() * 6.28, r = 1 + Math.random() * 1.6, x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r, y = o.y + (6 + Math.random() * 2.5) * (o.s ?? 1); fx.piece({ x, y, z, vx: 0.8, vy: 0, vz: 0.4, c: LEAF[o.m][Math.random() * LEAF[o.m].length | 0], s: 0.17, l: 7 + Math.random() * 3, g: 1.2, flat: true, fl: phys.floor(x, 3, z) });
  }
  // колір найближчого трикутника міста: уламки летять того кольору, що й стіна
  colorAt(x, y, z) {
    let best = 0.16, out = null; const e = 0.3; for (const m of this.solid) {
      const g = m.geometry, b = (g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox)); if (x < b.min.x - e || x > b.max.x + e || y < b.min.y - e || y > b.max.y + e || z < b.min.z - e || z > b.max.z + e) continue;
      const P = g.attributes.position.array, I = g.index.array, c = g.attributes.color.array; for (let i = 0; i < I.length; i += 3) {
        const p = I[i] * 3, q = I[i + 1] * 3, r = I[i + 2] * 3, X = P[p], X1 = P[q], X2 = P[r]; if ((X < x - e && X1 < x - e && X2 < x - e) || (X > x + e && X1 > x + e && X2 > x + e)) continue;
        const Z = P[p + 2], Z1 = P[q + 2], Z2 = P[r + 2]; if ((Z < z - e && Z1 < z - e && Z2 < z - e) || (Z > z + e && Z1 > z + e && Z2 > z + e)) continue; const Y = P[p + 1], Y1 = P[q + 1], Y2 = P[r + 1]; if ((Y < y - e && Y1 < y - e && Y2 < y - e) || (Y > y + e && Y1 > y + e && Y2 > y + e)) continue;
        TR.a.set(X, Y, Z); TR.b.set(X1, Y1, Z1); TR.c.set(X2, Y2, Z2); const d = TR.closestPointToPoint(TP.set(x, y, z), TQ).distanceToSquared(TP); if (d < best) { best = d; const k = I[i] * 4; out = [c[k], c[k + 1], c[k + 2]]; }
      }
    }
    return out ?? [150, 143, 132];
  }
  update(t, eye, empty, half) {
    const m = this.m4 ??= new THREE.Matrix4(); let n = 0;
    for (const c of this.W.containers) { if (Math.hypot(c.x - eye.x, c.z - eye.z) > 55 || empty?.has('' + c.id)) continue; const h = c.type === 'dumpster' ? 4.6 : c.type === 'nest' ? 1.7 : 3.2; m.makeRotationY(t * 1.6 + c.id); m.setPosition(c.x, c.y + h + Math.sin(t * 2.4 + c.id) * 0.12, c.z); this.marks.setMatrixAt(n++, m); }
    this.marks.count = n; this.marks.visible = n > 0; this.marks.instanceMatrix.needsUpdate = true;
    this.zone.visible = half > 0; if (half) { this.zone.scale.set(half, 46, half); const d = half - Math.max(Math.abs(eye.x), Math.abs(eye.z)); this.zone.material.opacity = d < 0 ? 0.9 : Math.max(0.16, 0.85 - d / 40); }
  }
  dispose() { this.ao?.dispose(); this.v.scene.remove(this.group); this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material !== solidMat && o.material !== cityMat) o.material.dispose(); } }); }
}
function zoneWall() { // чотири напівпрозорі стіни зі смугами, як будівельна сітка
  const P = [], C = [], I = [], N = 24; let k = 0;
  for (let s = 0; s < 4; s++) for (let i = 0; i < N; i++) { const a = -1 + 2 * i / N, b = a + 1 / N, f = (u) => [[u, 1], [1, -u], [-u, -1], [-1, u]][s]; for (const [u, y] of [[a, 0], [b, 0], [b, 1], [a, 1]]) { const [x, z] = f(u); P.push(x, y - 0.02, z); C.push(255, 150, 60, y ? 0 : 190); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); k += 4; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(C), 4, true)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false })); m.frustumCulled = false; m.renderOrder = 5; return m;
}

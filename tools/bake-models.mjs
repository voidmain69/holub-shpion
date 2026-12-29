// Запікає сирі GLTF/GLB (KayKit, Quaternius, Poly by Google…) в один models.glb:
// кольори текстур і матеріалів переносяться у вершини, тож уся гра малюється одним матеріалом.
//   node tools/bake-models.mjs <тека з KayKit gltf> <тека з poly.pizza glb>
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const [KK, PP] = process.argv.slice(2);
const S = 10; // масштаб міста: плитка KayKit 2×2 -> 20×20
const X = 0, Y = 1, Z = 2;
// fit: [вісь, розмір]; tris: цільова кількість трикутників; yaw: розворот, щоб модель дивилась у −Z; anchor: 'base'|'center'|'keep'
const L = [];
for (const c of 'ABCDEFGH') L.push({ n: 'building_' + c, f: `${KK}/building_${c}.gltf`, scale: S, anchor: 'keep', collide: true });
for (const n of ['base', 'road_straight', 'road_straight_crossing', 'road_junction', 'road_tsplit', 'road_corner']) L.push({ n, f: `${KK}/${n}.gltf`, scale: S, anchor: 'keep' });
for (const n of ['bench', 'box_A', 'box_B', 'bush', 'dumpster', 'firehydrant', 'streetlight', 'trafficlight_A', 'trash_A', 'trash_B', 'watertower'])
  L.push({ n, f: `${KK}/${n}.gltf`, scale: S, anchor: 'keep' });
for (const n of ['hatchback', 'police', 'sedan', 'stationwagon', 'taxi']) L.push({ n: 'car_' + n, f: `${KK}/car_${n}.gltf`, scale: S, anchor: 'base', tris: 700 });
const pp = (n, o) => L.push({ n, f: `${PP}/${o.src || n}.glb`, anchor: 'base', ...o });
pp('dove', { fit: [Y, 1.3], yaw: 180 });
pp('granny', { fit: [Y, 4.6], tris: 1200 }); pp('grandpa', { fit: [Y, 5], yaw: 180 });
pp('nest', { fit: [X, 2.6] }); pp('bags', { fit: [Y, 1.6], tris: 500 });
pp('skip', { fit: [Y, 4], tris: 900 }); pp('cargo', { fit: [Y, 5], tris: 700 });
pp('fountain', { fit: [Y, 6], tris: 1500 }); pp('tree1', { fit: [Y, 11] }); pp('tree4', { fit: [Y, 12], tris: 900 }); pp('tree3', { fit: [Y, 10], tris: 1200 });
pp('ac', { fit: [Y, 1.9], tris: 500 }); pp('vent', { fit: [Y, 1.7] }); pp('stall', { fit: [Y, 6], tris: 1000 });
pp('trashcan', { fit: [Y, 2.2], tris: 500 }); pp('pallet', { fit: [X, 2.6] }); pp('tires', { fit: [Y, 1.8], tris: 700 }); pp('barrel', { fit: [Y, 2], tris: 400 });
for (const [n, len] of [['pistol', 0.62], ['smg', 0.85], ['shotgun', 1.15], ['rifle', 1.15], ['sniper', 1.4]]) pp(n, { fit: [X, len], anchor: 'center', tris: 700, yaw: n === 'shotgun' ? -90 : 90 });
pp('silencer', { fit: ['max', 0.3], anchor: 'center' }); pp('scope', { fit: ['max', 0.36], anchor: 'center', tris: 400 }); pp('reflex', { fit: ['max', 0.14], anchor: 'center' });
pp('med', { fit: [X, 0.9] }); pp('bread', { fit: [Y, 0.8] }); pp('ammo', { fit: [Y, 0.8], tris: 500 }); pp('gear', { fit: [X, 0.8], tris: 500 });
pp('hardhat', { fit: ['max', 0.62], yaw: 90 }); pp('hat1', { fit: ['max', 0.62] }); pp('hat2', { fit: ['max', 0.66] }); pp('hat3', { fit: ['max', 0.5] });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const lin2s = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const out = new Document(); const buf = out.createBuffer(); const scene = out.createScene('models');
const meta = {};

async function read(o) {
  const doc = await io.read(o.f), tex = new Map(), P = [], C = [];
  for (const t of doc.getRoot().listTextures()) {
    const { data, info } = await sharp(t.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    tex.set(t, { data, w: info.width, h: info.height });
  }
  const roots = (doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0]).listChildren();
  const visit = (node) => {
    const m = node.getWorldMatrix(), mesh = node.getMesh();
    if (mesh) for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), col = p.getAttribute('COLOR_0'), idx = p.getIndices(), mat = p.getMaterial();
      const f = mat ? mat.getBaseColorFactor() : [1, 1, 1, 1], t = mat && mat.getBaseColorTexture() && tex.get(mat.getBaseColorTexture());
      const n = idx ? idx.getCount() : pos.getCount(), v = [], u = [], q = [];
      const at = (cu, cv) => { const x = Math.min(t.w - 1, Math.floor((cu - Math.floor(cu)) * t.w)), y = Math.min(t.h - 1, Math.floor((cv - Math.floor(cv)) * t.h)), k = (y * t.w + x) * 4; return [t.data[k] / 255, t.data[k + 1] / 255, t.data[k + 2] / 255]; };
      for (let i = 0; i < n; i += 3) {
        const uvs = []; if (t && uv) for (let j = 0; j < 3; j++) uvs.push(uv.getElement(idx ? idx.getScalar(i + j) : i + j, u).slice());
        for (let j = 0; j < 3; j++) {
          const a = idx ? idx.getScalar(i + j) : i + j; pos.getElement(a, v);
          P.push(m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]);
          let c = [lin2s(f[0]), lin2s(f[1]), lin2s(f[2])];
          if (t && uv) { // трохи всередину трикутника, щоб не чіпляти сусідній колір атласу
            const cx = (uvs[0][0] + uvs[1][0] + uvs[2][0]) / 3, cy = (uvs[0][1] + uvs[1][1] + uvs[2][1]) / 3;
            const s = at(uvs[j][0] * 0.85 + cx * 0.15, uvs[j][1] * 0.85 + cy * 0.15); c = c.map((w, k) => w * s[k]);
          } else if (col) { col.getElement(a, q); c = c.map((w, k) => w * q[k]); }
          C.push(...c.map((w) => Math.max(0, Math.min(255, Math.round(w * 255)))));
        }
      }
    }
    node.listChildren().forEach(visit);
  };
  roots.forEach(visit);
  return { P, C };
}
const bounds = (P) => { const a = [1e12, 1e12, 1e12], b = [-1e12, -1e12, -1e12]; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < a[k]) a[k] = P[i]; if (P[i] > b[k]) b[k] = P[i]; } return [a, b]; };

// Рівні точки даху, де голуб і гніздо стоять без перешкод: [x, y, z]
function roof(p, I) {
  const top = (x, z) => {
    let h = -1;
    for (let i = 0; i < I.length; i += 3) {
      const [A, B, D] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3];
      const d = (p[B + 2] - p[D + 2]) * (p[A] - p[D]) + (p[D] - p[B]) * (p[A + 2] - p[D + 2]); if (Math.abs(d) < 1e-9) continue;
      const u = ((p[B + 2] - p[D + 2]) * (x - p[D]) + (p[D] - p[B]) * (z - p[D + 2])) / d, v = ((p[D + 2] - p[A + 2]) * (x - p[D]) + (p[A] - p[D]) * (z - p[D + 2])) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) h = Math.max(h, u * p[A + 1] + v * p[B + 1] + (1 - u - v) * p[D + 1]);
    }
    return h;
  };
  const r = [];
  for (let x = -9; x <= 9; x += 1.5) for (let z = -9; z <= 9; z += 1.5) {
    const h = top(x, z); if (h < 8) continue;
    if ([[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [0.9, 0.9], [-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9]].every(([a, b]) => Math.abs(top(x + a, z + b) - h) < 0.05)) r.push([x, Math.round(h * 100) / 100, z]);
  }
  return r;
}

for (const o of L) {
  let { P, C } = await read(o), [a, b] = bounds(P), k = o.scale;
  if (o.fit) k = o.fit[1] / (o.fit[0] === 'max' ? Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : b[o.fit[0]] - a[o.fit[0]]);
  if (o.yaw) {
    const c = Math.round(Math.cos(o.yaw * Math.PI / 180)), s = Math.round(Math.sin(o.yaw * Math.PI / 180));
    for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; P[i] = x * c + z * s; P[i + 2] = -x * s + z * c; }
    [a, b] = bounds(P);
  }
  const off = o.anchor === 'keep' ? [0, 0, 0] : [(a[0] + b[0]) / 2, o.anchor === 'base' ? a[1] : (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  // зварювання вершин за позицією і кольором (нормалі не потрібні: flat shading у шейдері)
  const map = new Map(), VP = [], VC = [], I = [];
  for (let i = 0; i < P.length; i += 3) {
    const p = [0, 1, 2].map((j) => Math.round((P[i + j] - off[j]) * k * 2000) / 2000), key = p.join() + '|' + (C[i] >> 2) + ',' + (C[i + 1] >> 2) + ',' + (C[i + 2] >> 2);
    let v = map.get(key); if (v === undefined) { v = VP.length / 3; map.set(key, v); VP.push(...p); VC.push(C[i], C[i + 1], C[i + 2], 255); }
    I.push(v);
  }
  let idx = new Uint32Array(I.length); let n = 0;
  for (let i = 0; i < I.length; i += 3) if (I[i] !== I[i + 1] && I[i] !== I[i + 2] && I[i + 1] !== I[i + 2]) { idx[n++] = I[i]; idx[n++] = I[i + 1]; idx[n++] = I[i + 2]; }
  idx = idx.slice(0, n);
  const before = n / 3;
  if (o.tris && before > o.tris) idx = MeshoptSimplifier.simplify(idx, new Float32Array(VP), 3, o.tris * 3, 0.05)[0];
  const remap = new Map(), FP = [], FC = [], FI = [];
  for (const v of idx) { let r = remap.get(v); if (r === undefined) { r = FP.length / 3; remap.set(v, r); FP.push(VP[v * 3], VP[v * 3 + 1], VP[v * 3 + 2]); FC.push(VC[v * 4], VC[v * 4 + 1], VC[v * 4 + 2], 255); } FI.push(r); }
  [a, b] = bounds(FP);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  meta[o.n] = { min: a.map(r3), max: b.map(r3) };
  if (o.collide) { // окрема зварка лише за позицією — для фізики
    const m = new Map(), cp = [], ci = [];
    for (const v of FI) { const q = [FP[v * 3], FP[v * 3 + 1], FP[v * 3 + 2]].map((x) => Math.round(x * 100) / 100), s = q.join(); let r = m.get(s); if (r === undefined) { r = cp.length / 3; m.set(s, r); cp.push(...q); } ci.push(r); }
    const ok = []; for (let i = 0; i < ci.length; i += 3) if (ci[i] !== ci[i + 1] && ci[i] !== ci[i + 2] && ci[i + 1] !== ci[i + 2]) ok.push(ci[i], ci[i + 1], ci[i + 2]);
    meta[o.n].mesh = { p: cp, i: ok };
    meta[o.n].roof = roof(cp, ok);
  }
  const prim = out.createPrimitive()
    .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(new Float32Array(FP)).setBuffer(buf))
    .setAttribute('COLOR_0', out.createAccessor().setType('VEC4').setNormalized(true).setArray(new Uint8Array(FC)).setBuffer(buf))
    .setIndices(out.createAccessor().setType('SCALAR').setArray(FP.length / 3 < 65535 ? new Uint16Array(FI) : new Uint32Array(FI)).setBuffer(buf));
  scene.addChild(out.createNode(o.n).setMesh(out.createMesh(o.n).addPrimitive(prim)));
  if (/^(road|base)/.test(o.n)) console.log(o.n, 'рівні y:', [...new Set(FP.filter((_, i) => i % 3 === 1).map((v) => v.toFixed(2)))].join(' '));
  if (meta[o.n].roof) console.log(o.n, 'точок даху', meta[o.n].roof.length, [...new Set(meta[o.n].roof.map((r) => r[1]))].join());
  console.log(o.n.padEnd(24), 'tris', before, '->', FI.length / 3, 'verts', FP.length / 3, 'size', b.map((v, i) => (v - a[i]).toFixed(2)).join(' × '));
}
await new NodeIO().write('client/public/models.glb', out);
fs.writeFileSync('shared/models.json', JSON.stringify(meta));
for (const f of ['client/public/models.glb', 'shared/models.json']) console.log(path.basename(f), (fs.statSync(f).size / 1024 | 0) + ' KB');

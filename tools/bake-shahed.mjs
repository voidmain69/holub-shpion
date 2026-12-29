// Додає «шахед» (WfLib, OBJ) у готовий models.glb. Запускати після bake-models.mjs:
//   node tools/bake-shahed.mjs <тека з shahed_body.obj, shahed_prop.obj, shahedtxt.png>
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import fs from 'node:fs';

const dir = process.argv[2], OUT = 'client/public/models.glb', LEN = 6.6, TONE = 0.62; // темніший за оригінал, щоб виднівся на тлі неба
const { data, info } = await sharp(`${dir}/shahedtxt.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const pick = (u, v) => { const x = Math.min(info.width - 1, Math.max(0, Math.floor(u * info.width))), y = Math.min(info.height - 1, Math.max(0, Math.floor((1 - v) * info.height))), k = (y * info.width + x) * 4; return [0, 1, 2].map((i) => Math.round(data[k + i] * TONE)); };

function read(file, skip = /$^/) { // ніс моделі дивиться в +Y, у грі «вперед» — це −Z
  const V = [], T = [], P = [], C = [], I = [], map = new Map(); let on = true;
  for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const [c, ...a] = l.trim().split(/\s+/);
    if (c === 'o') on = !skip.test(a[0]); else if (c === 'v') V.push(a.map(Number)); else if (c === 'vt') T.push(a.map(Number));
    else if (c === 'f' && on) {
      const f = a.map((s) => s.split('/').map((n) => n - 1)), uv = [0, 1].map((k) => f.reduce((s, q) => s + T[q[1]][k], 0) / f.length), col = pick(...uv);
      const id = f.map(([i]) => { const key = i + '|' + col; let r = map.get(key); if (r === undefined) { r = P.length / 3; map.set(key, r); const [x, y, z] = V[i]; P.push(x, z, -y); C.push(...col, 255); } return r; });
      for (let i = 2; i < id.length; i++) I.push(id[0], id[i - 1], id[i]);
    }
  }
  return { P, C, I };
}
const body = read(`${dir}/shahed_body.obj`, /flag|booster/), prop = read(`${dir}/shahed_prop.obj`), z = body.P.filter((_, i) => i % 3 === 2), k = LEN / (Math.max(...z) - Math.min(...z));
const io = new NodeIO(), doc = await io.read(OUT), root = doc.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0], buf = root.listBuffers()[0];
for (const n of root.listNodes()) if (/^shahed/.test(n.getName())) { const m = n.getMesh(); for (const p of m.listPrimitives()) { p.listAttributes().forEach((a) => a.dispose()); p.getIndices().dispose(); p.dispose(); } m.dispose(); n.dispose(); }
for (const [name, m] of [['shahed', body], ['shahed_prop', prop]]) { // початок координат обох — вісь пропелера у хвості
  const p = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.P.map((v) => v * k))).setBuffer(buf))
    .setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setNormalized(true).setArray(new Uint8Array(m.C)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(m.I)).setBuffer(buf));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)));
  console.log(name, 'трикутників', m.I.length / 3, 'вершин', m.P.length / 3);
}
await io.write(OUT, doc); console.log(OUT, (fs.statSync(OUT).size / 1024 | 0) + ' KB, моделей', root.listNodes().length);

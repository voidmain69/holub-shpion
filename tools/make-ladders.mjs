// Шукає на передній стіні кожного будинку рівну смугу від землі до даху й пише туди пожежну драбину: node tools/make-ladders.mjs
import fs from 'node:fs'; import { initPhysics, Physics } from '../shared/physics.js'; import { HUMANS } from '../shared/humans.js';
const M = JSON.parse(fs.readFileSync(new URL('../shared/models.json', import.meta.url))); await initPhysics(); const out = {}, B = HUMANS[2].body, gap = B.r + 0.14, r3 = (v) => +v.toFixed(2);
for (const id of Object.keys(M).filter((k) => k.startsWith('building_'))) {
  const P = new Physics({ half: 20, slabs: [], boxes: [], objs: [{ m: id, x: 0, y: -1, z: 0, ry: 0, s: 1 }] }, M); let best = null; P.use(B);
  for (const ry of [0]) for (let x = -8.6; x <= 8.6; x += 0.2) {
    const wall = (y) => { let m = -99; for (const a of [-0.45, 0, 0.45]) m = Math.max(m, 13 - P.ray(x + a, y, 13, 0, 0, -1, 26)); return m; }; let out1 = -99, low = 99; const top0 = Math.max(...M[id].roof.map((q) => q[1])) - 1; // дах у координатах землі
    let edge = 0; for (let y = 0.2; y < top0 + 4; y += 0.15) { const w = wall(y); if (w > 3) { edge = y; out1 = Math.max(out1, w); low = Math.min(low, w); } }
    if (edge < top0 - 1) continue; const top = edge + 0.3; let ex = null; for (let d = 1.2; d < 4.5 && !ex; d += 0.2) { const z = out1 - d, f = P.floor(x, top + 2, z); if (f > top - 2.6 && f <= top && P.fits(x, f + 0.03, z) && P.fits(x, top + 0.1, z)) ex = { z, f }; }
    if (!ex || !P.fits(x, 0.05, out1 + gap)) continue; const score = (out1 - low) * 3 + (out1 - ex.z) + Math.abs(x) * -0.05 + (top - ex.f); if (!best || score < best.score) best = { score, x: r3(x), z: r3(out1), top: r3(top), ez: r3(ex.z), ey: r3(ex.f), spread: r3(out1 - low) };
  }
  console.log(id, best); if (best) { const { score, spread, ...q } = best; out[id] = q; } P.dispose();
}
fs.writeFileSync(new URL('../shared/ladders.json', import.meta.url), JSON.stringify(out));

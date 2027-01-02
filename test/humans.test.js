import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { initPhysics, Physics } from '../shared/physics.js'; import { makeWorld } from '../shared/world.js'; import { HUMANS, stepHuman, rayHuman, peopleFor } from '../shared/humans.js';
const M = JSON.parse(fs.readFileSync(new URL('../shared/models.json', import.meta.url))); await initPhysics();
test('драбини не змінюють самого міста й стоять біля кожного будинку', () => {
  for (const s of [1, 2, 3]) { const a = makeWorld(s, 8, M), b = makeWorld(s, 8, M, true); assert.deepEqual(a.objs, b.objs); assert.deepEqual(a.spawns, b.spawns); assert.deepEqual(a.containers, b.containers); assert.equal(a.ladders.length, 0); assert.equal(b.ladders.length, b.objs.filter((o) => o.m.startsWith('building')).length); }
});
test('кожен герой вилазить кожною драбиною на дах і спускається', () => {
  const W = makeWorld(5, 8, M, true), P = new Physics(W, M); let n = 0;
  for (const K of [HUMANS[0], HUMANS[2], HUMANS[4]]) for (const l of W.ladders) {
    const p = { x: l.x + l.nx * 0.6, y: 0.1, z: l.z + l.nz * 0.6, vx: 0, vy: 0, vz: 0, ground: true, airT: 0 }, yaw = Math.atan2(l.nx, l.nz), i = { mx: 0, mz: 1, yaw, pitch: 0, canRun: true }; let t = 0;
    for (; t < 12 && !(p.ground && p.y > l.ey - 0.5); t += 0.02) stepHuman(p, i, 0.02, P, K, W.ladders); assert.ok(p.ground && Math.abs(p.y - l.ey) < 0.8, `${K.id}: не виліз, y=${p.y.toFixed(1)} з ${l.ey}, x=${(p.x - l.x).toFixed(1)} z=${(p.z - l.z).toFixed(1)}`);
    p.x = l.ex; p.z = l.ez; for (let q = 0; q < 0.6; q += 0.02) stepHuman(p, { ...i, mz: 0 }, 0.02, P, K, W.ladders); const j = { ...i, yaw: yaw + Math.PI }; for (t = 0; t < 12 && p.y > 0.3; t += 0.02) stepHuman(p, j, 0.02, P, K, W.ladders); assert.ok(p.y < 0.3, K.id + ': не зліз'); n++;
  } assert.ok(n > 20); P.dispose();
});
test('людина ходить містом, не провалюється, фізика голуба після неї та сама', () => {
  const W = makeWorld(7, 4, M, true), P = new Physics(W, M), sp = W.spawns.filter((s) => s.y < 0); let far = 0;
  for (const K of HUMANS) for (let a = 0; a < 6; a++) { const s = sp[a % sp.length], p = { x: s.x, y: 0.1, z: s.z, vx: 0, vy: 0, vz: 0, ground: false }; for (let t = 0; t < 4; t += 0.02) stepHuman(p, { mx: 0, mz: 1, yaw: a * 1.047, pitch: 0, run: true, canRun: true, jump: t % 1 < 0.02 }, 0.02, P, K, W.ladders); assert.ok(p.y > -1.5, 'провалився'); far += Math.hypot(p.x - s.x, p.z - s.z); }
  assert.ok(far / 36 > 14, 'застрягають: ' + far / 36); assert.equal(P.bh, 1.28); P.dispose();
});
test('влучання: тулуб, голова, балони зі спини', () => {
  const K = HUMANS[3], at = { x: 0, y: 0, z: 0 }; assert.equal(rayHuman(0, 2, -10, 0, 0, 1, at, 0, K).tank, false); assert.equal(rayHuman(0, 2.2, 10, 0, 0, -1, at, 0, K).tank, true); assert.equal(rayHuman(0, 3.4, -10, 0, 0, 1, at, 0, K).head, true); assert.equal(rayHuman(3, 2, -10, 0, 0, 1, at, 0, K), null);
});
test('людей приблизно одна на трьох-чотирьох', () => assert.deepEqual([1, 2, 4, 5, 8, 11, 16].map(peopleFor), [0, 1, 1, 1, 2, 3, 4]));

import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { makeWorld } from '../shared/world.js'; import { Physics, initPhysics, stepBird, stepCover, findWall } from '../shared/physics.js';
import { gridFor, zoneFor, FEED, spreadOf, weaponStats, setMod, hasMod } from '../shared/config.js';
const M = JSON.parse(fs.readFileSync(new URL('../shared/models.json', import.meta.url))); await initPhysics();
const input = (o) => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, down: false, run: false, canFly: true, slow: false, ...o });

test('світ детермінований і росте з кількістю гравців', () => {
  assert.deepEqual(makeWorld(5, 8, M), makeWorld(5, 8, M));
  assert.deepEqual([2, 4, 5, 9, 10, 16].map(gridFor), [2, 2, 3, 3, 4, 4]);
  assert.ok(zoneFor(3, 170) < 75 && zoneFor(16, 170) >= 160);
});
for (const [seed, max] of [[1, 4], [2, 4], [77, 9], [9, 16]]) test(`світ seed=${seed} на ${max}: точки появи, годування і лут доступні`, () => {
  const W = makeWorld(seed, max, M), P = new Physics(W, M);
  assert.ok(W.feeds.length >= Math.ceil(W.n * W.n * 0.6), 'місць годування: ' + W.feeds.length);
  for (const s of W.spawns) assert.ok(P.fits(s.x, s.y + 0.05, s.z), 'поява в стіні ' + JSON.stringify(s));
  for (const f of W.feeds) { let ok = 0; for (let a = 0; a < 12; a++) if (P.fits(f.x + Math.cos(a / 2) * 3, 0.1, f.z + Math.sin(a / 2) * 3)) ok++; assert.ok(ok >= 9, `годування завалене ${ok}/12`); }
  for (const c of W.containers) { // поруч має бути місце, де голуб може стати
    let ok = c.type === 'nest' && P.fits(c.x, P.floor(c.x, c.y + 2.5, c.z) + 0.05, c.z) ? 2 : 0; for (let a = 0; a < 16; a++) { const x = c.x + Math.cos(a / 16 * 6.28) * 2.8, z = c.z + Math.sin(a / 16 * 6.28) * 2.8, y = P.floor(x, c.y + 2.5, z); if (Math.abs(y - c.y) < 3.6 && P.fits(x, y + 0.05, z)) ok++; }
    assert.ok(ok >= 2, `${c.type} недоступний: ${ok}`);
  }
  P.dispose();
});
test('рух: ходьба, зліт, політ без сил неможливий', () => {
  const W = makeWorld(3, 4, M), P = new Physics(W, M), s = W.spawns.find((q) => q.y < 0);
  const p = { x: s.x, y: s.y + 0.3, z: s.z, vx: 0, vy: 0, vz: 0, ground: false, flying: false, airT: 0 };
  for (let i = 0; i < 30; i++) stepBird(p, input({ canFly: false }), 1 / 60, P);
  assert.ok(p.ground, 'стоїть'); const y0 = p.y;
  for (let i = 0; i < 90; i++) stepBird(p, input({ jump: true }), 1 / 60, P);
  assert.ok(p.flying && p.y > y0 + 8, 'злетів ' + p.y);
  for (let i = 0; i < 400; i++) stepBird(p, input({ jump: true, canFly: false }), 1 / 60, P);
  assert.ok(!p.flying && p.y < y0 + 4, 'без сил опустився ' + p.y);
  P.dispose();
});
test('притискання до стіни і визирання з-за рогу', () => {
  const W = { half: 50, slabs: [{ x: 0, z: 0 }], objs: [], boxes: [{ x: 0, y: 0, z: 0, w: 6, h: 3, d: 6, solid: true }] }, P = new Physics(W, M);
  const p = { x: 2, y: 0.02, z: 3.8, vx: 0, vy: 0, vz: 0, ground: true, cover: null };
  p.cover = findWall(P, p); assert.ok(p.cover && p.cover.dz < -0.9, 'стіну знайдено');
  for (let i = 0; i < 60; i++) assert.ok(stepCover(p, { mx: 1, mz: 0, yaw: 0 }, 1 / 60, P));
  assert.ok(p.x < 3.4, 'не вийшов за кут: ' + p.x); assert.equal(p.cover.edge !== 0, true, 'кут видно');
  const hid = p.x; for (let i = 0; i < 40; i++) stepCover(p, { mx: 0, mz: 0, yaw: 0, aim: true }, 1 / 60, P);
  assert.ok(p.x > 3.1 && P.clear({ x: p.x, y: 1, z: p.z }, { x: p.x, y: 1, z: -10 }), 'визирнув: ' + p.x);
  for (let i = 0; i < 40; i++) stepCover(p, { mx: 0, mz: 0, yaw: 0 }, 1 / 60, P);
  assert.ok(Math.abs(p.x - hid) < 0.05, 'сховався назад'); P.dispose();
});
test('точність: у польоті набагато гірша, з-за рогу найкраща', () => {
  const s = weaponStats('rifle', 0), f = (o) => spreadOf(s, o);
  assert.ok(f({ air: true }) > f({}) * 5); assert.ok(f({ cover: true, aim: true }) < f({ aim: true }));
  const m = setMod(setMod(0, 'silencer'), 'comp'); assert.ok(hasMod(m, 'comp') && !hasMod(m, 'silencer'));
});
test('дахами ходиться вільно: рівне не тримає, бортик переступається, стіни не проходяться', () => {
  const W = makeWorld(7, 12, M), P = new Physics(W, M); let runs = 0, stuck = 0, climbed = 0;
  for (const o of W.objs) {
    const roof = M[o.m].roof; if (!roof?.length) continue; const cs = Math.cos(o.ry), sn = Math.sin(o.ry), [x, y, z] = roof[roof.length >> 1];
    for (let a = 0; a < 8; a++) {
      const yaw = a * Math.PI / 4 + 0.2, p = { x: o.x + x * cs + z * sn, y: o.y + y + 0.05, z: o.z - x * sn + z * cs, vx: 0, vy: 0, vz: 0, ground: true, flying: false, airT: 0 }, y0 = p.y; if (!P.fits(p.x, p.y, p.z)) continue; runs++; let slow = 0;
      for (let i = 0; i < 90 && p.y > y0 - 1; i++) {
        const px = p.x, pz = p.z; stepBird(p, input({ mz: 1, yaw, run: true }), 1 / 60, P); if (p.y > y0 + 0.3) climbed++;
        const open = [0.2, 0.4].every((d) => P.fits(p.x - Math.sin(yaw) * d, p.y + 0.02, p.z - Math.cos(yaw) * d)); if (i > 15 && open && Math.hypot(p.x - px, p.z - pz) * 60 < 3) slow++;
        assert.ok(P.fits(p.x, p.y + 0.02, p.z), 'застряг у стіні');
      }
      if (slow > 5) stuck++;
    }
  }
  assert.ok(runs > 80 && climbed > 0, `${runs} заходів, ${climbed}`); assert.ok(stuck === 0, `застрягань ${stuck} з ${runs}`); P.dispose();
});
